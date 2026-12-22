# 整理所有会话

在本地 Codex 或有可信 `--ag` 标识的 Antigravity 主会话中，明确要求“整理所有会话”、`capture all sessions` 或 `sp-capture-all` 即可发起，已有对话和已有进度均可。[运行入口](../SKILL.md#运行环境)沿用原工作目录。不能核实主会话身份或工作副本时停止。排除发起方，不为它建档、续接、改名或写入本次补录内容，保留原有绑定，回到普通任务时继续保存原进度。

1. **预览**。先按[范围菜单](shortcuts.md#选择范围)给出“未归档”和“归档”两个选项。用户点选后执行 `capture all sessions --unarchived` 或 `capture all sessions --archive`，[Antigravity](#antigravity) 按下文加参数。按 nextOffset 用 `--offset N` 翻完。逐项列出会话名、是否有进度、编号及能否补录。仅 `action:create` 的空闲未绑定主会话可选。已有进度、绑定待核实和无法确认空闲的会话只供查看。归档状态未知的跳过并单列数量。
2. **确认**。展示可补录数 `counts.create`、跳过数和改名范围。无候选即结束。请用户排除已手工建档的任务。确认后执行 `capture all sessions --confirm KEY`，重复 `--confirm` 一次传全所选项。仅在用户确认全部可补录项时用 `--confirm all`。旧版预览缺少完整清单时，只能逐项确认已展示的 key。脚本拒绝未确认的读取、保存及标题重试。范围锁定后不追加候选。
3. **读取**。每批最多 5 条，`capture all sessions --read KEY` 可重复传 `--read`。有 next 时用 `--read 返回的next` 续读。输出截断时用原 key 或原游标单独重读该条，加 `--small-page`。逐页核对用户要求、纠正和助手公开消息。历史仅供核对。末页 next 为 null 才取得 ticket。缺页或内容变化时停止该项。
4. **保存**。用 UTF-8 标准输入把含 ticket、summary 与[关键记录 add](checkpoints.md) 的 JSON 数组交给 `capture all sessions --apply --stdin`。缺标题或超过 80 字时给简短 title。只存脱敏摘要。跳过变忙、已绑定或冲突的会话。
5. **汇总**。每批后查 `capture all sessions --status`。按 saved、total、skipped、failed、remaining 简报进度，沿用 next 继续。titlePending 已计入 saved，不能重复补录。不能启动旧聊天、重新编号或向其他聊天发消息。

## 中断后继续

在原发起会话执行 `capture all sessions --status`，按需用 `--offset N` 查逐项结果。`phase:preview` 只代表已预览，缺少用户确认不得继续。`phase:confirmed` 沿用已锁定的范围和改名选项，逐批读取 next 中的 key。旧批次若返回 `scope:legacy`，只续办原已选项。仅在仍掌握前页全部内容时使用 cursor，丢失上下文则从该条的 key 重读，已保存项不重做。原会话不可用时可换主会话重新预览和确认。

## Antigravity

全程沿用发起方的 `--ag 来源:UUID`，只读同一客户端的公开对话。选择归档时只处理已归档项，保留归档状态。

- 预览时默认追加 `--sync-titles`，翻页沿用参数。说明将给所选标题加 `[编号]`，一并确认。用户要求只补录时去掉 `--sync-titles`。`localOnly:true` 的预览不能追加改名。
- 同意同步时，确认、读取和保存都加 `--sync-titles`。仅同意补录就省略。脚本先保存，再逐条核对项目、主会话、空闲状态和原名，写入标题并回读。只有返回 `saved` 且含 `title` 才算已核实。
- 服务恢复或沙箱获准后，在本批次用 `capture all sessions --retry-title KEY` 只重试待同步项，每次最多 5 个 `--retry-title`。会话、进度或编号冲突时停止该项，不替换发起方标识、不重放保存。

## Codex

- 工具行只有索引，按需对单条已确认会话用 `capture all sessions --read KEY --detail REF --part input`，结果用 `output`，文件改动用 `diff`。详情翻页用详情的 next 替换 KEY，保留 REF 和 part。详情页无 ticket。
- 只有用户另行同意临时取消归档改名再恢复，保存时才加 `--sync-archived`。遇 archive-pending 立即停止并报告会话号。
