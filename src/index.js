// index.js — 触发器入口 + 面板 resolver + “应用建议”写回
//
// 两条写回路径（都经过用户可见的操作，不静默改数据）：
//   1. 自动：onIssueCreated 在新 issue 下追加 Triage 评论 + 打标签
//      （只写评论和标签；priority 字段默认不动，见 AUTO_SET_PRIORITY）
//   2. 手动：issue 面板点“应用建议” -> resolver 'applySuggestion'
//      -> applySuggestion() 写标签/priority。

import api, { route, storage } from '@forge/api';
import { makeResolver } from '@forge/resolver';
import { classifyIssue, keywordsForSearch } from './triage';
import { classifyWithLlm } from './llm';

// 改为 true 才会自动写 priority 字段；默认 false（只建议、不自动改）。
const AUTO_SET_PRIORITY = false;
// 是否启用 Forge LLM 二次校验；启用前需取消 manifest.yml 里 llm 模块的注释，
// 并确认 token credit 计费。默认 false，纯规则路径。
const USE_FORGE_LLM = false;

const TRIAGE_STORAGE_KEY = (issueKey) => `triage:${issueKey}`;

function triageCommentBody(issueKey, result, similar, runbooks) {
  const lines = [
    `**Triage Assistant · 自动分流结果**（来源：${result.source}，置信度 ${result.confidence}）`,
    '',
    `- 类别：**${result.category}**`,
    `- 优先级建议：**${result.priority}**（仅建议，未自动修改字段）`,
    ...result.reasons.map((r) => `- ${r}`),
    '',
  ];
  if (similar.length > 0) {
    lines.push('**可能重复的 issue：**');
    for (const s of similar) {
      lines.push(`- [${s.key}](${s.url}) — ${s.summary}（相似度 ${s.score}）`);
    }
    lines.push('');
  } else {
    lines.push('未发现明显重复的 issue。', '');
  }
  if (runbooks.length > 0) {
    lines.push('**相关文档：**');
    for (const r of runbooks) lines.push(`- [${r.title}](${r.url})`);
    lines.push('');
  }
  lines.push('**建议的首条回复草稿：**', '', result.draftReply, '', '_可在 issue 面板里点“应用建议”写入标签和优先级。_');
  return lines.join('\n');
}

function draftReplyFor(issue, result) {
  return `你好，感谢反馈。我们已将该问题归类为 ${result.category}，初步优先级为 ${result.priority}。团队正在确认，请补充复现步骤和影响范围（如有），我们会尽快跟进。`;
}

async function findSimilarIssues(issueKey, summary, projectKey) {
  const keywords = keywordsForSearch(summary);
  if (keywords.length === 0) return [];
  const jql = `project = ${projectKey} AND key != ${issueKey} AND text ~ "${keywords.join(' ')}" ORDER BY created DESC`;
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, maxResults: 5, fields: ['summary'] }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.issues || []).slice(0, 3).map((i, idx) => ({
    key: i.key,
    summary: i.fields?.summary || '',
    url: `/browse/${i.key}`,
    score: (3 - idx) / 3, // 简单排序分：越靠前越像（v1 近似值，见 PLAN）
  }));
}

async function searchRunbooks(summary) {
  const keywords = keywordsForSearch(summary);
  if (keywords.length === 0) return [];
  const res = await api.asApp().requestConfluence(
    route`/wiki/rest/api/content/search?cql=text~"${keywords.join(' ')}"&limit=3`
  );
  if (!res.ok) return [];
  const data = await res.json();
  return (data.results || []).map((p) => ({
    title: p.title,
    url: p._links?.webui || '',
  }));
}

async function addLabelsAndComment(issueKey, result, body) {
  const labels = [`triage-${result.category}`];
  await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { labels } }),
  });
  await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: body }] }] } }),
  });
}

export async function onIssueCreated(event) {
  const issue = event.issue || {};
  const issueKey = issue.key;
  const projectKey = issue.fields?.project?.key || issueKey?.split('-')[0];
  const summary = issue.fields?.summary || '';
  const description = issue.fields?.description?.content
    ?.map((b) => b.content?.map((c) => c.text || '').join(''))
    .join('\n') || '';

  // 1) 规则分类（默认路径）
  const ruleResult = classifyIssue({
    summary,
    description,
    issueType: issue.fields?.issuetype?.name,
  });

  // 2) 可选：Forge LLM 二次校验（失败即回落规则结果，见 llm.js）
  let result = { ...ruleResult, source: 'rules' };
  if (USE_FORGE_LLM) {
    const llmResult = await classifyWithLlm({ summary, description });
    if (llmResult) result = { ...llmResult, source: 'forge-llm' };
  }

  // 3) 去重 + 文档上下文
  const [similar, runbooks] = await Promise.all([
    findSimilarIssues(issueKey, summary, projectKey),
    searchRunbooks(summary),
  ]);

  const fullResult = {
    ...result,
    issueKey,
    similar,
    runbooks,
    draftReply: draftReplyFor({ summary }, result),
    triagedAt: new Date().toISOString(),
  };

  // 4) 存结果（供 Rovo action 和面板读取），再写回 Jira
  await storage.set(TRIAGE_STORAGE_KEY(issueKey), fullResult);
  await addLabelsAndComment(issueKey, result, triageCommentBody(issueKey, fullResult, similar, runbooks));

  // 5) 可选：自动写 priority 字段（默认关）
  if (AUTO_SET_PRIORITY) {
    const priorityMap = { P0: 'Highest', P1: 'High', P2: 'Medium', P3: 'Low' };
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { priority: { name: priorityMap[result.priority] } } }),
    });
  }
}

// ---- 面板 resolver：读分流结果 / 应用建议 ----
// 注意：不要用 `new Resolver()`，Forge 打包后默认导入会变成 namespace 对象，
// 运行时报 "resolver_out_namespaceObject is not a constructor"，整个模块加载失败，
// 连触发器都跑不起来。改用 makeResolver。
export const resolverHandler = makeResolver({
  getTriage: async ({ payload }) => {
    return (await storage.get(TRIAGE_STORAGE_KEY(payload.issueKey))) || null;
  },
  applySuggestion: async ({ payload }) => {
    return applySuggestion(payload);
  },
});

/** 面板“应用建议”按钮调用：写标签 + priority（用户主动点的操作）。 */
export async function applySuggestion({ issueKey, category, priority }) {
  const labels = [`triage-${category}`, 'triage-applied'];
  await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: { labels, priority: { name: { P0: 'Highest', P1: 'High', P2: 'Medium', P3: 'Low' }[priority] || 'Medium' } },
    }),
  });
  return { ok: true, issueKey };
}
