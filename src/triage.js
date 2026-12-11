// triage.js — 确定性规则分类器（MVP 默认路径，零成本、可离线测）
//
// 设计：关键词加权 + 字段信号，不调任何 LLM。输出类别、优先级建议、
// 置信度。置信度低时调用方应在评论里明说“不确定，建议人工确认”。
// Forge LLM 二次校验见 llm.js（可选，失败即回落到本模块的结果）。

const CATEGORY_RULES = [
  {
    category: 'bug',
    keywords: [
      ['crash', 5], ['崩溃', 5], ['闪退', 5], ['报错', 4], ['error', 4],
      ['500', 4], ['404', 3], ['失败', 3], ['fail', 3], ['异常', 3],
      ['无法', 3], ['cannot', 3], ['broken', 4], ['bug', 4],
    ],
  },
  {
    category: 'feature',
    keywords: [
      ['希望', 4], ['建议增加', 4], ['能否支持', 4], ['新增', 3],
      ['feature', 4], ['request', 3], ['enhancement', 4], ['add support', 4],
    ],
  },
  {
    category: 'question',
    keywords: [
      ['怎么', 4], ['如何', 4], ['为什么', 4], ['请问', 4],
      ['how to', 4], ['why', 3], ['what is', 3], ['?', 1], ['？', 1],
    ],
  },
  {
    category: 'docs',
    keywords: [
      ['文档', 5], ['说明', 3], ['教程', 4], ['documentation', 5],
      ['doc', 3], ['guide', 3], ['写错', 4],
    ],
  },
];

// 拉高优先级的信号词（命中即上调一档，见 suggestPriority）
const URGENCY_SIGNALS = [
  ['数据丢失', 2], ['data loss', 2], ['支付', 2], ['payment', 2],
  ['登录', 1], ['login', 1], ['生产', 1], ['production', 1],
  ['crash', 1], ['崩溃', 1], ['安全', 2], ['security', 2],
  ['泄露', 2], ['leak', 2],
];

const PRIORITY_ORDER = ['P3', 'P2', 'P1', 'P0']; // P0 最高

function scoreText(text, keywords) {
  const haystack = (text || '').toLowerCase();
  let score = 0;
  for (const [kw, weight] of keywords) {
    if (haystack.includes(kw.toLowerCase())) score += weight;
  }
  return score;
}

/**
 * 分类一条 issue。
 * @param {{ summary: string, description?: string, issueType?: string }} issue
 * @returns {{ category: string, priority: string, confidence: 'high'|'medium'|'low', reasons: string[], scores: Record<string, number> }}
 */
export function classifyIssue(issue) {
  const text = `${issue.summary || ''}\n${issue.description || ''}`;
  const scores = {};
  for (const rule of CATEGORY_RULES) {
    scores[rule.category] = scoreText(text, rule.keywords);
  }
  // issue type 也是信号：Bug 类型直接给 bug 加分
  if ((issue.issueType || '').toLowerCase().includes('bug')) scores.bug += 3;

  let category = 'task'; // 默认：以上都没命中时归为 task
  let best = 0;
  for (const [cat, score] of Object.entries(scores)) {
    if (score > best) { best = score; category = cat; }
  }
  const second = [...Object.values(scores)].sort((a, b) => b - a)[1] || 0;
  const confidence = best >= 8 ? 'high' : best >= 4 ? 'medium' : 'low';

  const priority = suggestPriority(text, category);
  const reasons = buildReasons(category, priority, best, second, text);
  return { category, priority, confidence, reasons, scores };
}

function suggestPriority(text, category) {
  let level = 1; // 默认 P2（索引 1 -> 'P2'）
  if (category === 'bug') level = 2; // bug 默认 P1
  if (category === 'question' || category === 'docs') level = 0; // 问答/文档默认 P3
  const urgency = scoreText(text, URGENCY_SIGNALS);
  if (urgency >= 2) level = Math.min(level + 1, 3);
  else if (urgency === 1) level = Math.min(level + 1, 3);
  return PRIORITY_ORDER[level];
}

function buildReasons(category, priority, best, second, text) {
  const reasons = [`类别判定为 ${category}（关键词得分 ${best}，次高 ${second}）`];
  reasons.push(`优先级建议 ${priority}`);
  if (best < 4) reasons.push('信号较弱，建议人工确认分类');
  return reasons;
}

/** 供 JQL 去重用的关键词：取摘要里长度 ≥ 3 的词，去停用词，上限 5 个。 */
export function keywordsForSearch(summary) {
  const stopwords = new Set(['the', 'and', 'for', 'with', 'how', 'why', 'what', '的', '了', '在', '和', '是']);
  return (summary || '')
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fa5]+/u)
    .filter((w) => w.length >= 2 && !stopwords.has(w))
    .slice(0, 5);
}
