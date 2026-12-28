# 归档、回收与重新编号

从[主流程](../SKILL.md#首次接手)进入。沿用[当前工作目录和客户端标识](../SKILL.md#运行环境)。查看全程只读。只在下述续接流程自动归档，不删除聊天或清理进度。

## 续接后自动归档

仅限已安装的本地 Codex。新建 `[8-3]` 后先读完最新进度，完成必要复核并确认新标题，随即检查同一工作副本的 `[8]`、`[8-1]`、`[8-2]`。跳过正在运行、存在漏存、已归档、已删除或无法核实的聊天。只归档聊天，保留编号、进度和证据。安装升级、重复续接原绑定、回收恢复、查看、补录和 Antigravity 均不触发。

**桌面端**只处理本次标题回读、正常保存或 `--finish-review` 刚返回的 `archiveCandidates`。每项包含 `session` 和 `threadId`。在处理续接消息里的后续要求前立即执行，不从历史消息重放。用户要求保留、工具不可用或确认失败时跳过，继续当前任务。

1. 用 `list_threads(mode:"history", source:"codex", hostId:"local", archived:false)`，按 `nextCursor` 翻页，只取候选中确实在未归档列表的 ID。当前聊天须保持未归档。
2. 逐条操作前，用 `read_thread` 核对当前会话和该目标。目标只取最新一轮元数据，传 `turnLimit:1, itemLimit:1, maxOutputCharsPerItem:0, includeTurns:true, includeOutputs:false`。两者均按[桌面端元数据规则](../SKILL.md#codex-桌面端)去掉正文。仅在列表验证且没有相反标记时，给目标的 `thread` 填 `archived:false`。
3. 执行 `--codex-app archive-check --rev 与候选一同返回的rev`。标准输入为当前会话的 `{thread,page,turns}`，另加顶层 `target` 字段，值为目标的 `{thread,turns}`。仅当返回的 `archiveTarget` 与候选的编号、原生 ID 完全一致时，立即用 `set_thread_archived(source:"codex", hostId:"local", threadId:目标ID, archived:true)` 归档。必须显式指定目标 ID。返回 null、身份或状态改变时跳过。
4. 用 `list_threads` 的同一历史范围改传 `archived:true`，按 ID 回读确认。回读失败或调用异常时说明未确认的编号，不重放写入，不影响其他候选和新会话。不要重做保存、移动资料或直接改客户端数据库。

**其他本地 Codex** 收到 `confirmResume:true`，读完进度并完成必要复核后，在新会话执行 `confirm-resume --rev 最新rev`，脚本通过 App Server 检查并归档。`autoArchive.archived` 是已确认的编号，`skipped` 为跳过项，`unverified` 为未确认项。下次新续接会重新检查旧会话。

归档确认不写摘要或推进历史位置。交接时尚未取得候选的续接，在首次带回查位置的有效保存或完成复核时仍可触发。已处理的续接不重复执行。遇到 `archiveWarning` 或未确认项时简要说明，继续正常回查和保存。

## 归档与回收

| 状态 | 如何查找 | 明确要求恢复时 |
| --- | --- | --- |
| 归档，保留编号 | 在 `sp-list` 选“归档”，`read 编号` 查看已有进度 | 在新会话按原号 `resume 编号` |
| 回收，已释放编号 | `list --recycle` 列出，按标题和回收时间让用户选择，再用返回的 key 执行 `read --recycle KEY` | 在新会话用 `resume --recycle KEY`，按新任务号同步标题 |

- 旧号可能已指向别的任务。回收资料只用本次列表返回的 key，不让用户手输 key，不用旧号或列表序号定位。选择不明确时先核对。恢复保留进度、历史和证据，不能还原原聊天。
- 任何关联聊天未归档时，任务保持未归档。剩余聊天全部归档才归档整个任务。会话列表按每条聊天自身的归档状态显示。只有 Codex 确认所有关联聊天均已删除才回收。状态不明时保留原资料，Antigravity 缺少索引记录不能证明删除。

## 重新编号会话

仅本地 Codex 收到明确的“重新编号会话”、`renumber sessions` 或 `sp-renumber` 时执行。单说“重新编号”、询问用法或举例都不触发预览。

1. 用 `renumber sessions` 预览当前工作副本。仅当用户明确确认某个任务号及以前的主会话和全部续接均已删除，才附 `--deleted-through 实际上限`。归档、列表缺项均不能证明删除。
2. 展示旧号、新号、标题、移出记录和下一编号。旧绑定可用重复的 `--thread ID` 提交客户端候选 ID 核对哈希。身份、工作副本或标题回读无法核实时停止，不单改索引。
3. 等用户确认本次映射，再给原预览命令追加 `--apply 本次令牌`。过期则重新预览并确认。核对 verified 和 backup，报告核实数量、备份位置和新号。回退不完整时先核对备份与实际标题。
4. 当前会话改用映射后的完整 session，重读绑定和 rev 后再保存。
