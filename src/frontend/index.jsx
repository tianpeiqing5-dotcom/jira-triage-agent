// src/frontend/index.jsx — Jira issue 面板（UI Kit，render: native）
// 展示分流结果 + 相似 issue + 建议草稿；两个按钮：应用建议 / 重新分类。
// 注意：只有能编辑该 issue 的用户能看到面板按钮（平台行为）。

import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Text, Button, SectionMessage, useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  // useProductContext() 在首次渲染时可能返回 undefined，直接解构会抛
  // "Cannot destructure property 'platformContext' from null or undefined"，
  // 整个面板白屏。先判空再取 issueKey。
  const productContext = useProductContext();
  // 调试已确认（2.4.0 面板原样输出）：issueKey 在 extension.issue.key，
  // 即 productContext.extension.issue.key === "TRIAG-4"，
  // 不是 extension.issueKey，也不是 platformContext.issueKey。
  const issueKey =
    productContext?.extension?.issue?.key ||
    productContext?.extension?.issueKey ||
    productContext?.platformContext?.issueKey ||
    productContext?.issueKey;
  const [triage, setTriage] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!issueKey) return;
    invoke('getTriage', { issueKey })
      .then(setTriage)
      .catch((err) => setMessage(`读取分流结果失败：${err?.message || err}`));
  }, [issueKey]);

  const apply = async () => {
    if (!triage) return;
    await invoke('applySuggestion', {
      issueKey,
      category: triage.category,
      priority: triage.priority,
    });
    setMessage('已应用建议：标签与优先级已写入。');
  };

  if (!triage) return <Text>该 issue 还没有分流结果（刚创建时触发器正在处理）。</Text>;

  return (
    <>
      <Text>类别：{triage.category} ｜ 优先级建议：{triage.priority} ｜ 置信度：{triage.confidence}</Text>
      {(triage.similar || []).length > 0 && (
        <Text>可能重复：{(triage.similar || []).map((s) => s.key).join('、')}</Text>
      )}
      {triage.draftReply && <Text>回复草稿：{triage.draftReply}</Text>}
      {message && <SectionMessage appearance="confirmation">{message}</SectionMessage>}
      <Button onClick={apply}>应用建议</Button>
    </>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
