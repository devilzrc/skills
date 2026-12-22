// Each client discovers a separate command for each top-level skill directory.
const commands = [
  ['sp-resume', '续接任务', '选择要继续的任务，也可附编号或标题关键词。Resume a task.'],
  ['sp-view', '查看进度', '只读查看任务进度，不分配编号或改名。View a checkpoint.'],
  ['sp-list', '列出任务', '列出活跃、归档或回收资料，只读不续接。List tasks or history.'],
  ['sp-capture', '整理当前会话', '保存当前对话的决定、进度和待办。Capture this chat.'],
  ['sp-rename', '修改任务名称', '保留编号，更新进度并尝试同步当前 Codex 或 Antigravity 会话标题。Rename a task.'],
  ['sp-capture-all', '整理所有会话', '仅限新主会话首条消息，先预览再确认。Preview bulk capture.'],
  ['sp-renumber', '重新编号会话', '仅限本地 Codex，先预览编号与标题，确认后再改。Preview renumbering.', true],
];

export function* shortcutFiles() {
  for (const [name, title, description, codexOnly] of commands) {
    const folder = codexOnly ? '.codex/skills' : '.agents/skills';
    const parent = codexOnly ? '../../../.agents/skills' : '..';
    const guide = [
      '---',
      'name: ' + name,
      'description: ' + JSON.stringify(description),
      '---',
      '',
      '# ' + title,
      '',
      '仅在用户选中本命令或直接发送命令时执行。引用、询问用法、自动匹配或历史记录均不触发。',
      ...(name === 'sp-capture-all' ? ['Antigravity 沿用当前主会话的 --ag 标识，默认排除归档。预览时说明会给哪些标题加编号，确认后才同步。'] : []),
      ...(codexOnly ? ['仅限本地 Codex。其他客户端说明不支持并停止。'] : []),
      '先读取 [session-progress](' + parent + '/session-progress/SKILL.md)。保持当前工作目录，脚本路径按主 Skill 定位。',
      '按主 Skill 快捷命令表中的 `' + name + '` 执行“' + title + '”，保留用户补充的要求。缺少主 Skill 时停止，不自行建档。',
      '',
    ].join('\n');
    const ui = [
      'interface:',
      '  display_name: "' + name + ' · ' + title + '"',
      '  short_description: ' + JSON.stringify(description),
      '  default_prompt: "$' + name + '"',
      '',
    ].join('\n');
    const files = new Map([
      ['SKILL.md', Buffer.from(guide)],
      ['agents/openai.yaml', Buffer.from(ui)],
    ]);
    yield { name, folder, files };
  }
}
