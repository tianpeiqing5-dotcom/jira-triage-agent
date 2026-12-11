// llm.js — 可选的 Forge LLM 二次校验（默认不用）
//
// 用法：先取消 manifest.yml 里 `llm` 模块的注释，再把 index.js 的
// USE_FORGE_LLM 改为 true。注意两点：
//   1. Forge LLM 按 token credit 计费，2026-06-01 起无免费额度——启用前先看定价。
//   2. 模型名以 `list()` 返回的 active 模型为准，别硬编码已退役的模型名。
//      下面用动态 import + try/catch 包裹：LLM 不可用/报错/返回非法 JSON
//      时一律返回 null，调用方回落到规则分类结果。

const SYSTEM_PROMPT = `You triage Jira issues. Reply with JSON only, no other text:
{"category": "bug|feature|task|question|docs", "priority": "P0|P1|P2|P3", "reason": "one short sentence"}`;

/**
 * @returns {Promise<{category: string, priority: string, confidence: 'medium', reasons: string[]} | null>}
 *   null = LLM 不可用或结果不可信，调用方用规则结果。
 */
export async function classifyWithLlm({ summary, description }) {
  try {
    const { chat, list } = await import('@forge/llm');
    const { models } = await list();
    const active = (models || []).filter((m) => m.status === 'active').map((m) => m.model);
    const model = active.find((id) => id.includes('sonnet')) ?? active[0];
    if (!model) return null;

    const response = await chat({
      model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Summary: ${summary}\nDescription: ${(description || '').slice(0, 2000)}` },
      ],
    });
    const text = response?.choices?.[0]?.message?.content ?? response?.content ?? '';
    const jsonText = String(text).match(/\{[\s\S]*\}/)?.[0];
    if (!jsonText) return null;
    const parsed = JSON.parse(jsonText);
    if (!['bug', 'feature', 'task', 'question', 'docs'].includes(parsed.category)) return null;
    if (!['P0', 'P1', 'P2', 'P3'].includes(parsed.priority)) return null;
    return {
      category: parsed.category,
      priority: parsed.priority,
      confidence: 'medium',
      reasons: [parsed.reason || 'Forge LLM 二次校验'],
    };
  } catch (e) {
    console.error('Forge LLM classification failed, falling back to rules:', e?.message || e);
    return null;
  }
}
