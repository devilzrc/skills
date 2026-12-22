# 整理所有会话

仅限本地 Codex 或有可信 `--ag` 标识的 Antigravity，在新主会话第一条请求中明确要求“整理所有会话”、`capture all sessions` 或 `sp-capture-all`。[运行入口](../SKILL.md#运行环境)沿用原工作目录。发起方只处理本次批次，不建档、不续接、不改名。已有聊天提示另开新会话，不能核实首轮或 ID 时停止。

1. **预览**。首轮执行 `capture all sessions`，[Antigravity](#antigravity) 按下文加参数。首次扫描固定候选，按 nextOffset 用 `--offset N` 翻完。只列当前工作副本中空闲、未绑定的主会话。
2. **确认**。展示候选、归档情况、跳过数和改名范围。无候选即结束。请用户排除已手工建档的任务。用户确认后执行 `capture all sessions --confirm KEY`，重复 `--confirm` 一次传全所选项。仅在用户确认全部时用 `--confirm all`。旧版预览缺少完整清单时，只能逐项确认已展示的 key。脚本拒绝未确认的读取、保存及标题重试。范围锁定后不追加候选。
3. **读取**。每批最多 5 条，`capture all sessions --read KEY` 可重复传 `--read`。有 next 时用 `--read 返回的next` 续读。输出截断时用原 key 或原游标单独重读该条，加 `--small-page`。逐页核对用户要求、纠正和助手公开消息。历史仅供核对。末页 next 为 null 才取得 ticket。缺页或内容变化时停止该项。
4. **保存**。用 UTF-8 标准输入把含 ticket、summary 与[关键记录 add](checkpoints.md) 的 JSON 数组交给 `capture all sessions --apply --stdin`。缺标题或超过 80 字时给简短 title。只存脱敏摘要。跳过变忙、已绑定或冲突的会话。
5. **汇总**。每批后查 `capture all sessions --status`。按 saved、total、skipped、failed、remaining 简报进度，沿用 next 继续。titlePending 已计入 saved，不能重复补录。不能启动旧聊天、重新编号或向其他聊天发消息。

## 中断后继续

在原发起会话执行 `capture all sessions --status`，按需用 `--offset N` 查逐项结果。`phase:preview` 只代表已预览，缺少用户确认不得继续。`phase:confirmed` 沿用返回的归档和改名选项，逐批读取 next 中的 key。仅在仍掌握前页全部内容时使用 cursor，丢失上下文则从该条的 key 重读，已保存项不重做。原会话不可用时另开主会话预览并重新确认，已绑定项自动排除。

## Antigravity

全程沿用发起方的 `--ag 来源:UUID`，只读同一客户端的公开对话。默认排除归档。首条明确包含归档时，以下各步都加 `--include-archived`，保留归档状态。

- 默认用 `capture all sessions --sync-titles` 预览，翻页沿用参数。展示可补录数 `counts.create`，说明将给所选标题加 `[编号]`，一并确认。用户要求只补录时去掉 `--sync-titles`。`localOnly:true` 的预览不能追加改名。
- 同意同步时，确认、读取和保存都加 `--sync-titles`。仅同意补录就省略。脚本先保存，再逐条核对项目、主会话、空闲状态和原名，写入标题并回读。只有返回 `saved` 且含 `title` 才算已核实。
- 服务恢复或沙箱获准后，在本批次用 `capture all sessions --retry-title KEY` 只重试待同步项，每次最多 5 个 `--retry-title`。会话、进度或编号冲突时停止该项，不替换发起方标识、不重放保存。

## Codex

- 默认含归档。工具行只有索引，按需对单条已确认会话用 `capture all sessions --read KEY --detail REF --part input`，结果用 `output`，文件改动用 `diff`。详情翻页用详情的 next 替换 KEY，保留 REF 和 part。详情页无 ticket。
- 只有用户另行同意临时取消归档改名再恢复，保存时才加 `--sync-archived`。遇 archive-pending 立即停止并报告会话号。
