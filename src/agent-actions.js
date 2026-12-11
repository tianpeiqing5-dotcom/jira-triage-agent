// agent-actions.js — Rovo agent 可调用的 3 个 GET action（全部只读）
//
// 约束：由 automation 触发的 agent 不会调用 CREATE/UPDATE/DELETE/TRIGGER
// action，所以这里只有 GET。写回走 trigger（index.js）或面板 resolver。

import api, { route, storage } from '@forge/api';
import { keywordsForSearch } from './triage';

/** get-issue-triage：读已存的分流结果；若无，返回提示让 agent 建议用户等触发器跑完。 */
export async function getIssueTriage(payload) {
  const issueKey = payload.issueKey;
  const stored = await storage.get(`triage:${issueKey}`);
  if (!stored) {
    return { issueKey, triaged: false, message: '该 issue 还没有分流结果（可能刚创建，触发器正在处理），请稍后再问。' };
  }
  return { issueKey, triaged: true, ...stored };
}

/** find-similar-issues：JQL 搜同项目相似 issue（只读）。 */
export async function findSimilarIssues(payload) {
  const issueKey = payload.issueKey;
  const issueRes = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,project`);
  if (!issueRes.ok) return { issueKey, error: '找不到该 issue，或你没有权限查看。' };
  const issue = await issueRes.json();
  const keywords = keywordsForSearch(issue.fields?.summary || '');
  if (keywords.length === 0) return { issueKey, similar: [] };
  const jql = `project = ${issue.fields.project.key} AND key != ${issueKey} AND text ~ "${keywords.join(' ')}" ORDER BY created DESC`;
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, maxResults: 5, fields: ['summary', 'status'] }),
  });
  if (!res.ok) return { issueKey, error: '搜索相似 issue 失败。' };
  const data = await res.json();
  return {
    issueKey,
    similar: (data.issues || []).map((i) => ({ key: i.key, summary: i.fields?.summary, status: i.fields?.status?.name })),
  };
}

/** search-runbook：Confluence 搜相关文档（只读）。 */
export async function searchRunbook(payload) {
  const res = await api.asUser().requestConfluence(
    route`/wiki/rest/api/content/search?cql=text~"${payload.query}"&limit=5`
  );
  if (!res.ok) return { query: payload.query, error: '搜索 Confluence 失败。' };
  const data = await res.json();
  return {
    query: payload.query,
    pages: (data.results || []).map((p) => ({ title: p.title, url: p._links?.webui || '' })),
  };
}
