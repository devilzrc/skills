# Session Progress

[仓库首页](../README.md) · [English](session-progress.en.md) · [快速开始](../skills/session-progress/README.md) · [Skill 源码](../skills/session-progress/SKILL.md)

Session Progress 在本地保留[关键记录和历史版本](#关键记录与历史版本)，包括决定及理由、约束、纠正、验证结果和待办。换会话时，回到**同一项目目录**，把下面的 `1` 换成你的任务号。

| 想做什么 | 在聊天里发 | 结果 |
| --- | --- | --- |
| 接着做 | `继续1，上次还有什么没验证？` | 先读最新进度，再回答。新会话得到续接号 |
| 只看进度 | `查看进度1` | 不写入、不改名、不占号 |
| 忘了编号 | Codex 选 `$sp-list`，Antigravity 选 `/sp-list` | 点选未归档、归档或回收，查看名称和进度状态 |
| 旧聊天没编号 | 回到**原聊天**发 `整理当前会话` | 补录这段讨论。已有编号时沿用 |

## 目录

- **开始使用**　[首次安装](#安装) · [安装后检查](#安装后检查) · [快捷命令](#快捷命令) · [编号规则](#按编号续接示例) · [功能对照](#当前支持的功能)
- **管理会话**　[改名](#改名并同步进度) · [续接时自动归档](#codex-续接时自动归档) · [归档与回收](#会话归档恢复和删除) · [批量补录](#整理所有会话) · [重新编号](#重新编号会话) · [进度与历史](#进度与历史)
- **维护**　[终端操作](#终端操作) · [共享编号](#多工作副本) · [升级](#从旧版本升级) · [存储和卸载](#存储和卸载) · [开发与验证](#开发与验证)

## 安装

首次安装选一种方式。已安装请按原范围[更新](#从旧版本升级)或[卸载](#卸载)。委托助手时明确要做哪一项，Codex 的[信任审核](#审核并信任-codex-hook)由你完成。

本地包请完整解压，从包含 `install.cmd`、`install.mjs` 和 `skills/` 的目录运行。单独复制 Skill 不会注册自动保存和快捷命令。

[Windows 双击](#windows-双击安装) · [AI 安装](#用-ai-提示词安装) · [macOS / Linux](#macos-和-linux-脚本安装) · [PowerShell](#windows-powershell-安装) · [Node.js](#使用-nodejs-安装) · [GitHub](#直接从-github-安装)

### 选择安装范围

| 菜单 | 范围 | 命令行参数 |
| --- | --- | --- |
| `1` 全局 | 当前用户的全部项目 | `--global` |
| `2` 项目 | 仅指定的项目目录 | `--project "D:\workspace\my-project"` |

选 `2` 时填写**实际工作目录**。例如包解压在 `D:\workspace\skills-main`，项目在 `D:\workspace\my-project`，填后者。输入其他选项会取消。一个项目只用一种安装范围。

### Windows 双击安装

双击 **`install.cmd`**，按上表选择，等窗口显示结果。也可把项目文件夹拖到 `install.cmd` 上，**拖入会立即安装到该项目，跳过菜单**。想先看改动，用 [PowerShell 预览](#windows-powershell-安装)。

### 用 AI 提示词安装

按需要复制[只安装 Session Progress 的提示词](../skills/session-progress/README.md#只安装-session-progress)或[安装全部 Skill 的提示词](../README.md#用-ai-安装全部-skill)。

助手应从仓库根目录运行 `node skills/session-progress/scripts/install.mjs`。安装全部 Skill 时运行 `node install.mjs`。两种方式都先显示菜单，等你选择全局安装或项目安装。离线或指定版本时，把链接换成对应的解压目录。

### macOS 和 Linux 脚本安装

```sh
sh skills/session-progress/scripts/run.sh install
```

### Windows PowerShell 安装

下列命令只预览。项目安装把 `--global` 换成上表的项目参数。核对目标目录和文件后，去掉 `--dry-run` 执行。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\skills\session-progress\scripts\run.ps1" install --global --dry-run
```

### 使用 Node.js 安装

运行 `node install.mjs` 打开菜单。要指定范围并预览，**只选一行**。

```powershell
node install.mjs --global --dry-run
node install.mjs --project "D:\workspace\my-project" --dry-run
```

### 直接从 GitHub 安装

需有 [npx](https://docs.npmjs.com/cli/v12/commands/npx/)。从项目根目录运行下例预览 GitHub `main` 上的项目安装。全局安装把 `--project .` 换成 `--global`。远程版本可能与本地包不同。

```sh
npx --prefer-online --package="github:devilzrc/skills#main" session-progress --project . --dry-run
```

### 自动查找 Node.js

本地包无需 `npm install`。双击入口和 `run.ps1`、`run.sh` 会查找系统或客户端自带的运行时，不下载软件、不改 PATH。**所有预览命令都要去掉 `--dry-run` 才写入。**

- Codex 基本功能需 Node.js 18.3+。Antigravity 原生会话功能需带 [`node:sqlite`](https://nodejs.org/api/sqlite.html) 的 Node.js 22.13+。
- 安装器会显示实际运行时。查找失败时可安装 [Node.js 24](https://nodejs.org/)，重开终端再试。

### 多工作副本

默认每个项目独立编号。要让 `D:\workspace` 下的 `project-a` 和 `project-b` 共用编号，首次全局安装时预览以下配置。

```powershell
node install.mjs --global --hub "D:\workspace" --child project-a --child project-b --dry-run
```

两个目录共用 `D:\workspace\.scratch\progress\`，**任务仍只能在原工作副本续接**。重新指定时列全直属子目录。单项目安装可在 `--project "D:\workspace\project-b"` 后加 `--hub "D:\workspace"`。已有项目配置优先。切换存储位置不会迁移旧资料。

Windows 的 `D:` 和 `d:` 视为同一盘符。更新后可继续使用旧盘符写法创建的绑定和批次。若同一聊天在两种写法下各有一份绑定，脚本会停止，请先备份并核对索引。遇到“会话不属于当前工作副本”时，核对客户端打开的目录与执行命令的项目根，注意嵌套仓库。已错过首轮的聊天可在原聊天中用 `sp-capture` 补录。

[返回目录](#目录)

## 安装后检查

### 审核并信任 Codex Hook

1. 在目标项目打开 Codex 桌面端的 **Review hooks** 或 **Settings → Hooks**。CLI 在聊天中输入 `/hooks`。
2. 只审核 Session Progress 条目。核对来源是选定范围的 `.codex/`，命令指向 `.agents/skills/session-progress/scripts/` 下的 `progress.mjs` 或 `run.ps1 progress`、`run.sh progress`。Windows 启动器的 `-ExecutionPolicy Bypass` 仅作用于该进程。
3. 核对下表后自行[确认信任](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)。看到快捷命令只代表 Skill 已加载。

| 事件 | Codex 参数 | Antigravity 参数 | 作用 |
| --- | --- | --- | --- |
| `SessionStart` | `compact-hook` | `ag-start` | 核实首轮。Codex 压缩后引导助手重读进度 |
| `UserPromptSubmit` | `prompt-hook` | — | 原聊天有待补存或待复核内容时，提醒助手处理 |
| `Stop` | `save-hook` | `ag-stop` | Codex 提示并标记可核实的漏存轮次，Antigravity 最多请求一次补查 |
| `SessionEnd` | `lifecycle-hook` | — | 唤起状态检查，关闭聊天不等于归档 |

### 试用

在目标项目新开主会话，发“先列出导出异常的排查步骤，等我确认再改代码”。记下编号，再开一条聊天发 `继续1，我允许改代码了吗？`。应能读回“等我确认”的约束。请用刚才的真实任务号。

- **Codex** 支持时在侧栏显示 `[1] 标题`。改名失败时先用 `$sp-view` 看本地进度，已有编号就不要重新建档。
- **Antigravity** 在首条正式回复第一行显示完整带号标题。脚本会尝试同步当前侧栏，回读一致才算成功。通过 [`/hooks`](https://antigravity.google/docs/hooks/) 核对 SessionStart 和 Stop。

### 安装后需要重启吗

[Codex](https://learn.chatgpt.com/docs/build-skills) 输入 `$sp-` 查找命令，缺失时重开客户端。[Antigravity](https://antigravity.google/docs/skills/) 输入 `/sp-`，CLI 可用 `/skills reload` 刷新。更新后用**新主会话**验证，旧聊天不会自动补录。

| 遇到的问题 | 先检查 |
| --- | --- |
| 没有编号 | 安装范围、项目可信状态、Hook 是否启用。首次安装选过 `--no-compact-hook` 会跳过两端 Hook |
| 续接时找不到任务 | 回到原项目目录，核对共享目录，再查归档。不要另建同名任务 |
| 有进度，标题没变 | 核对[客户端支持](#客户端支持)，再查[标题同步](#改名并同步进度) |
| 更新提示“同版本文件不一致” | 停止覆盖，核对更新包来源和版本，见[更新](#从旧版本升级) |

### 同一层加载了两份 Hook 配置

出现 `loading hooks from both` 时，核对同一层的 `hooks.json` 和 `config.toml`。[两处定义都可能加载](https://learn.chatgpt.com/docs/hooks)，先比对具体命令。安装器沿用已有 TOML 事件定义，只有 `[hooks.state]` 或没有定义时默认用 JSON。两处都有第三方定义或受管条目被改动时会停止。保留第三方配置，先预览再迁移，变更后复核信任。

[返回目录](#目录)

## 使用说明

### 快捷命令

以下内容都发在**聊天输入框**。不知道选哪项时，用 `$session-progress` 或 `/session-progress` 打开菜单。

| 目的 | Codex | Antigravity | 示例或限制 |
| --- | --- | --- | --- |
| 只看任务 | `$sp-view 1` | `/sp-view 1` | `查看进度1`。可查归档，不会恢复 |
| 只看列表 | `$sp-list` | `/sp-list` | 选择未归档、归档或回收，可按标题关键词筛选会话 |
| 续接 | `$sp-resume 1` | `/sp-resume 1` | `继续1` 或 `继续导出排查` |
| [补录当前聊天](#整理当前会话) | `$sp-capture` | `/sp-capture` | `整理当前会话`，在原聊天执行 |
| [修改名称](#改名并同步进度) | `$sp-rename` | `/sp-rename` | 可附新名称，保留编号 |
| [恢复回收资料](#会话归档恢复和删除) | `$sp-resume 回收` | `/sp-resume 回收` | 新聊天中按标题和时间选，另分新号 |
| [批量补录](#整理所有会话) | `$sp-capture-all` | `/sp-capture-all` | 在当前主会话选择未归档或归档，确认后补录 |
| [重新编号](#重新编号会话) | `$sp-renumber` | — | `重新编号会话`，先预览再确认 |

`sp-view` 和 `sp-resume` 可以不带编号。已绑定时优先当前任务，否则在本工作副本按标题查找。唯一匹配直接处理，有多个时选择实际任务号。**只想看有哪些任务时选 `sp-list`**，避免直接续接。

### 选择会话范围

选中命令后直接点选范围，无需在命令后输入参数。客户端不支持点选时，回复菜单序号即可。**未归档**和**归档**分开列出。正在执行的会话也可能未归档。

列表会显示当前客户端、当前工作副本中每条主会话的名称、是否有进度和已有编号。以会话 ID 和进度文件核对，无法确认时标为“待核实”。客户端列表不可用时，只能列出本地已建档任务。

`sp-list` 还可选**回收**，按标题和回收时间查看删除聊天后留下的进度。回收资料已有进度，批量补录没有这个选项。

### 按编号续接示例

`[1]` → `[1-1]` → `[1-2]` 是同一个任务的三条聊天，共用最新的 `progress.md`。

- 换聊天一直发 **`继续1`**。`继续2` 会查找另一个任务。要切换任务请另开会话。
- `继续1-1` 也读任务 1 的最新进度。要看当时的旧内容，查 [`history/`](#关键记录与历史版本)。
- 同一条已绑定聊天重复续接原任务，编号不变。缺少原生会话 ID 时，请保留完整编号，重复续接可能多领后缀。
- Codex 默认会[自动归档旧聊天](#codex-续接时自动归档)。仅这次保留旧聊天可说 `继续1，保留旧会话`。

### 哪些会话会自动保存

核实为启用后的新主会话时，首条消息即使是咨询或闲聊也会建档。已绑定的聊天每轮回复前保存。安装、更新、重启和压缩都不会把旧聊天变成新聊天。

**只查看进度**请用 `sp-view` 或 `sp-list`。普通任务中说“只读代码”仍可能记录进度。完全不想保存时请明确说“本次不留档”。身份无法核实、索引损坏或禁止写入时不强行建档。

[返回目录](#目录)

## 当前支持的功能

本版两端都支持[快捷命令](#快捷命令)、自动建档、逐轮保存、按编号或主题续接、归档与恢复。跨客户端续接要使用同一工作副本和进度目录。版本见 [package.json](../package.json)。

| 功能 | Codex | Antigravity |
| --- | :---: | :---: |
| 识别原生会话，自动关联本地进度 | ✅ | ✅ |
| 本地改名、保存关键记录和历史版本 | ✅ | ✅ |
| 增量回查公开消息、轮末漏存检查 | ✅ | ✅ |
| 共享编号，分开保存各工作副本 | ✅ | ✅ |
| 同步当前会话标题并回读验证 | ✅ | [有原生会话服务时](#改名并同步进度) |
| 批量补录并同步所选标题 | ✅ | [有原生会话服务时可同步](#整理所有会话) |
| 按需回查工具参数、输出、代码差异 | ✅ | ❌ |
| 压缩后自动引导助手重读进度 | ✅ | ❌ |
| 新会话续接后自动归档同一任务的旧聊天 | ✅ | ❌ |
| 确认全部聊天删除后自动回收 | ✅ | ❌ |
| 重新编号并同步会话标题 | ✅ | ❌ |

### 客户端支持

- **Codex 桌面端**有 `read_thread`、`set_thread_title` 时，助手可核实当前聊天、回查和改名，无需开放 `.codex` 写权限。改名工具缺失或回读不符时保留本地进度。
- **Codex CLI 等环境**不一定有这两个工具。脚本回查、标题同步、批量整理、重新编号和删除确认依赖可访问同一用户配置的 [App Server](https://learn.chatgpt.com/docs/app-server)。进度目录需可写。
- **Antigravity** 需要可信 [SessionStart](https://antigravity.google/docs/hooks/)、可读的本地索引和日志。App 2.38.0+、CLI 1.5.22+ 提供根会话 ID。脚本核对主会话，从标准日志、完整日志或会话目录区分 App、CLI、IDE。来源冲突时跳过。索引暂不可用时稍后重查，别改用无标识流程重复建档。
- **缺少原生 ID** 时可手动补录当前聊天或续接，沿用返回的完整编号。无法自动匹配历史或批量整理。

[返回目录](#目录)

## 会话管理

### 整理当前会话

在旧聊天发 `整理当前会话`。助手核对可读历史，保存决定、证据、待办及缺口。首次补录保留原标题并加编号，遇到疑似凭据先换成脱敏短标题。同名聊天不会合并。

### 改名并同步进度

在已建档的聊天用 `sp-rename` 指定新名称（单行，最多 80 字符）。它更新共享任务名并尝试同步当前侧栏，保留编号、资料目录和其他会话的标题。

- **Codex** 手改侧栏时保留编号，下次成功同步会写回进度。也可让 `$sp-rename` 立即采用侧栏名。
- **Antigravity** 手改侧栏不会自动写回。要让两端都采用新名称，用 `/sp-rename 新名称`。CLI 只改聊天名可在 [`/resume` 列表](https://antigravity.google/docs/cli/commands/resume/)中按 `F2`。

**Antigravity 何时用 `--sync-title`？** 仅用于单个聊天补同步。建档、首次补录、续接和改名时会直接调用 `ConversationService` 并回读。首次同步保留已有自定义标题。普通保存和查看不改侧栏。

`titlePending:true` 表示本地已保存、标题未确认。核对编号和名称后，在**原聊天**说“只同步当前会话标题”。助手沿用 Hook 标识执行 `--ag 来源:UUID capture current session --sync-title`，回读一致才返回 `titlePending:false`。重试可能覆盖后来手改的侧栏名。沙箱拦截时可能需单次授权，无需重做续接或提供令牌。

#### 可选的 Antigravity CLI 编号显示

全局安装且 PATH 中有 node 时，可将以下设置合并到 `~/.gemini/antigravity-cli/settings.json`。这是 Windows 示例。已有自定义 [statusLine](https://antigravity.google/docs/cli/statusline/) 时保留原设置，让原脚本转发相同的标准输入。

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"%USERPROFILE%\\.agents\\skills\\session-progress\\scripts\\progress.mjs\" ag-status",
    "stack_with_default": true
  }
}
```

macOS 和 Linux 用 `node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" ag-status`。也可用于[终端窗口标题](https://antigravity.google/docs/cli/title/)。只显示已绑定的 CLI 编号和标题，未绑定时留空，不改聊天名称。

### Codex 续接时自动归档

在安装了 Session Progress 的本地 Codex 中，新会话读完进度、完成必要复核并确认标题后，助手会**先归档符合条件的旧聊天，再处理同一条消息里的后续要求**。只有最新的续接会话能执行这一步，范围限于同一工作副本、同一任务。

例如，已有任务 `[1]`，接下来连续新开三条聊天。

| 在新聊天里发送 | 新编号 | 旧聊天怎么处理 |
| --- | --- | --- |
| `继续1` | `[1-1]` | 检查 `[1]` |
| `继续1，保留旧会话` | `[1-2]` | 本次跳过归档，已归档的聊天保持原状 |
| `继续1，检查导出失败的原因` | `[1-3]` | 先检查 `[1]`、`[1-1]`、`[1-2]`，再排查导出问题 |

**旧聊天还在侧栏？** 助手只归档身份可核实、最后一轮已保存的空闲聊天。正在运行、有[待补存内容](#codex-延迟补存)或状态不明的聊天会保留。已归档、已删除的聊天会跳过。下次在新会话续接时会重新检查。在当前会话重复发送 `继续1` 不会再次归档。

归档保留编号和进度，可在客户端恢复旧聊天。新会话仍会在回复前回查并保存本轮内容。若续接时尚未核实进度或标题，脚本会在首次有效保存或完成复核时再检查归档条件。归档失败不影响续接。安装、升级和只查看进度都不会触发归档。

桌面端由助手核实候选、调用 `set_thread_archived` 并回读确认。其他本地 Codex 在 `resume` 返回 `confirmResume:true` 时，由助手读完进度后执行 `confirm-resume --rev 最新rev`。脚本单次跳过归档用 `resume 1 --no-archive`。详见[归档操作步骤](../skills/session-progress/references/session-management.md#续接后自动归档)。

### 会话归档、恢复和删除

**归档保留编号，回收释放编号。** 同一任务的所有续接一起判断。

| 关联聊天 | 资料位置 | 如何找回 |
| --- | --- | --- |
| 至少一条未归档 | `active/` | `继续1` |
| 剩余聊天全部归档 | `archive/` | 在 `sp-list` 选“归档”，按号查看或续接 |
| Codex 确认全部删除 | `recycle/` | `sp-view 回收` 查看，另开聊天用 `sp-resume 回收` 恢复 |
| 无法确认且没有已知未归档聊天 | 保持原位 | 等待下次状态检查 |

回收资料按**标题和回收时间**选，旧号可能已给其他任务。恢复会分配新号，保留进度、证据和历史，无法还原已删除的聊天。工具不会自动清空回收目录。手动清理只删确认不需要的单个回收资料夹，保留 `.sessions/`。

状态检查只读元数据。Codex 需受信任的 Hook，且未归档与归档文件都消失、App Server 多次确认不存在才判删除。[关闭客户端](https://learn.chatgpt.com/docs/hooks#sessionend)只会触发检查。Antigravity 在确认保存或批量补录后按索引核对归档，缺记录不判删除。观察进程闲置约 30 分钟后退出。

### 整理所有会话

**在当前主会话直接选 `sp-capture-all`，已有聊天也可以。** 当前会话不参与补录，已有编号、标题和进度保持不变。两端均需可核实的主会话身份，Antigravity 沿用当前会话的可信 Hook 标识。

1. **选择范围**。点选“未归档”或“归档”，只预览所选范围。列表显示会话名、是否有进度、编号和能否补录。只有空闲、无进度且未绑定的主会话可以选中。归档状态不明时跳过。
2. **选定后确认**。按会话 ID 判断绑定，标题带号也可能未绑定。旧版无原生 ID 的任务需人工排除。预览不会补录，确认后才读所选历史，每批最多 5 条。跳过子会话、忙碌、待确认、状态不明或已发生变化的聊天。
3. **核对结果**。检查成功、跳过和失败数。Codex 临时取消归档改名需要另行同意。`title-pending` 表示已保存，勿重复建档。`archive-pending` 时停止并核对归档。批次完成后可在原会话重新预览。

**Antigravity** 预览时会说明哪些标题将加上 `[编号]`。确认后先保存进度，再逐条同步和回读，保留归档状态。只想记录进度可用 `/sp-capture-all 只补录，不改名`。服务不可用或回读不符时，在发起会话说“只重试未同步的标题”。

预览使用固定清单，每页 20 条。助手用 `--confirm` 记录确认范围。脚本在确认前拒绝读取历史、保存和重试标题。旧版预览缺少完整清单时，需逐项确认或重新预览。

中断后在原发起会话说“继续上次批量整理”，助手用 `--status` 查看已保存、跳过、失败及剩余数量，继续未完成项。批次记录位于 `.scratch/session-progress-batches/`，不含对话正文。新开会话需要重新确认。

Antigravity 脚本用 `--sync-titles` 启用批量同步，`--retry-title KEY` 只重试待同步项。见[批量操作步骤](../skills/session-progress/references/capture-all.md)。

### 重新编号会话

仅限本地 Codex。发 `重新编号会话` 先看映射，核对旧号、新号、标题、移出项和下一编号，再决定是否应用。**归档或列表缺项不能证明删除。**

- 只有确认某个号及以前的主会话和全部续接都已删除，才提供删除上限。例如确认 1 至 350 全部删除后，`[351]` 与 `[351-1]` 可一起改成 `[1]` 与 `[1-1]`。之后只用新号。
- 只改当前工作副本，保留其他副本占用的编号。只删除部分聊天的任务仍保留。无法核实身份或回读标题时停止。脚本不删除聊天、不发消息。
- 预览过期须重新确认。回退不完整时先核对 `.scratch/progress/.renumber/` 的备份和清单。命令参数见[换号步骤](../skills/session-progress/references/session-management.md#重新编号会话)。

[返回目录](#目录)

## 进度与历史

### 关键记录与历史版本

`progress.md` 保留现状、待办和仍有效的决定与限制。记录较多时，助手会检查哪些结论可以合并。替换或关闭须说明理由，旧正文和依据保存在 `history/`。

精简后，脚本逐键比对，助手核对语义并补回遗漏。`reviewPending:true` 表示仍需[复核](../skills/session-progress/references/checkpoints.md#精简后复核)。中断后在原会话或续接会话继续。正常复核无需操作，遇到历史缺失或冲突时才提示。

写入进度或批次时，脚本可回收本机已退出进程的锁。进程仍在运行或归属不明时保留锁，避免并发写入。

### 压缩后恢复

Codex 压缩后会引导助手在原工作目录重读进度并核对未处理消息。正常恢复时直接继续任务，历史缺失或保存失败时才提示。Antigravity 没有这项自动引导，可说“先重读进度，核对遗漏的决定”。

### Codex 延迟补存

Codex 在回复前照常保存。轮末 `Stop` 未确认保存或发现待复核记录时，通过 [`systemMessage`](https://learn.chatgpt.com/docs/hooks#common-output-fields) 提示，不追加请求。能核实本轮允许记录时，漏存只在原聊天的本地索引标记最新轮次 ID（`pendingTurn`），不复制聊天正文。

下次在**原聊天**发送普通消息时，[`UserPromptSubmit`](https://learn.chatgpt.com/docs/hooks#userpromptsubmit) 提醒助手回查并补存。退出重开仍有效。查看进度、不留档和批量操作跳过。只有保存成功且回查覆盖待补轮次，才清除标记。另开聊天用 `继续1` 续接不会代替原聊天补存。

升级后请审核新增的 `prompt-hook`。如果日志缺失、无法核实请求、索引被占用或 Hook 未启用，可能没有自动提醒。可在原聊天发送 `$sp-capture`。

Codex 比较[轮次 ID](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/thread_data.rs) 的 [UUIDv7 时间](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7)与保存时间，旧格式查询 App Server。能从本轮公开请求识别查看进度或不留档时跳过。日志不可用时仍可能提示。Antigravity 仅在已绑定主会话正常空闲结束时，针对漏存或待复核记录最多请求一次补查。两端的 `Stop` 都不写摘要。

### 增量回查会话历史

首次从最早可读记录开始。每条聊天单独记位置，切换方式可能重读。**缺页时只保存已核实内容，不推进位置。**

| 方式 | 回查内容 | 完整核对后的保存参数 |
| --- | --- | --- |
| Codex 桌面工具 `read_thread` | 用户和助手公开消息，下次重读最后一整轮，覆盖晚到内容 | `--app-turn 线程ID/轮次ID` |
| Codex App Server | 公开消息与工具索引，按需看参数、输出和差异 | `--through TOKEN` |
| Antigravity 原生标识 | 日志中的公开用户输入和助手回复 | `--through TOKEN` |

脚本单独回查一条聊天时，每页最多返回 32,000 个 UTF-16 代码单元，减少重复读取。一次查多条或看工具详情时，每条上限为 8,000。输出被截断时，给原 `--history` 或 `--read` 命令加 `--small-page`，从同一位置重读较短的一页。

两种保存参数不能混用。历史变动时先核对会话，再用 `--from-start` 重新回查脚本历史。未保留或截断的内容可能无法找回。历史会进入模型上下文，自动脱敏有局限，请勿存入密钥、原始对话和私密附件。

[返回目录](#目录)

## 终端操作

**安装命令在解压目录执行，进度命令在项目根执行。** 下例用全局安装。项目安装把 `$HOME/.agents/` 换成项目根下的 `.agents/`。

### 手动检查

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" list
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" read 1
```

原会话内用 `capture current session` 只读查绑定。普通终端可能没有原生 ID，不能据此认领聊天。需要脚本回查时按[增量回查步骤](../skills/session-progress/SKILL.md#增量回查)翻页。

### 终端里找不到 node

以下两条按平台选一条。把末尾的 `list` 换成需要的子命令。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME/.agents/skills/session-progress/scripts/run.ps1" progress list
```

```sh
sh "$HOME/.agents/skills/session-progress/scripts/run.sh" progress list
```

### 在终端保存已有摘要

优先用 `sp-capture`。手动保存时准备 UTF-8 的 `checkpoint.json`，格式见[关键记录示例](../skills/session-progress/references/checkpoints.md)。下面的 PowerShell 命令只查绑定。

```powershell
$sp = "$HOME/.agents/skills/session-progress/scripts/progress.mjs"
node $sp capture current session
```

| 查到的状态 | 在 `capture current session` 后追加 |
| --- | --- |
| 确实要首次补录，且 `session: null` | `--title "导出排查" --patch` |
| 已有编号，含刚执行过 `start` 或 `resume` | `--rev 最新版本号 --patch` |
| 无原生 ID，已核实本聊天完整编号 | 查询和更新都加 `--session 完整编号`，更新仍带最新 `--rev` |

**下例只用于原 Codex 会话首次补录。** 确认上一步返回 `session: null` 后，在同一终端执行。已有编号时按上表用最新 `--rev`，版本冲突先重读合并。

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
if ($env:CODEX_THREAD_ID -and $sp) {
    Get-Content -LiteralPath ./checkpoint.json -Raw -Encoding utf8 -ErrorAction Stop |
        node $sp capture current session --title "导出排查" --patch
} else {
    throw '请在原 Codex 会话中先执行上面的绑定查询'
}
```

Bash 可用 `--patch < checkpoint.json`。标题单独按[当前客户端](../skills/session-progress/SKILL.md#修改会话名称)同步。

### 免安装使用

从项目根用包内绝对路径执行 `list`、`read`、`resume` 或 `capture current session`。例如包解压在 `D:\workspace\skills-main`，从 `D:\workspace\my-project` 查看上一级共享目录中的任务 1。

```powershell
node "D:\workspace\skills-main\skills\session-progress\scripts\progress.mjs" read 1 --hub ..
```

后续命令沿用同一 `--hub`。使用默认存储时省略。免安装不会启用自动保存规则。

[返回目录](#目录)

## 从旧版本升级

从**新版解压目录**更新。Windows 双击 `update.cmd`，也可把原项目目录拖到它上面直接更新。共享上级统一安装的，只在上级更新一次。忘了装在哪儿，先按[安装记录的位置](#安装器改了什么)核对。

命令行先预览。找不到 node 时，用 [Windows](#windows-powershell-安装) 或 [macOS / Linux](#macos-和-linux-脚本安装) 启动脚本的 `install` 入口替换 `node install.mjs`，保留范围和其余参数。

```sh
node install.mjs --global --update --dry-run
```

项目安装把 `--global` 换成 `--project "D:\workspace\my-project"`。也可给 [GitHub 命令](#直接从-github-安装)加 `--update`。核对旧版、新版、范围和待修改文件后，去掉 `--dry-run` 执行。保留原进度、编号、共享设置、激活时间和 Hook 开关。命令变化后重新核对信任状态。

- **同版本内容不同、文件被改动或降级**。停止覆盖，核对安装目录和包来源。不要手改安装记录或摘要。已知的早期预览包通过文件指纹识别。
- **切换范围**。先备份完整进度、记下 `--hub` 和 `--child`，用原安装器卸载旧范围，再安装新范围并恢复共享设置。旧资料不会自动迁移。
- **外部管理器**。[skills CLI](https://github.com/vercel-labs/skills) 管理的副本用 `npx skills update session-progress`。启用过项目规则的，再从项目根用 `node .agents/skills/session-progress/scripts/install.mjs . --update` 刷新。
- **中途失败**。安装器尝试回退。先对照输出备份目录中的 `changes.json` 核实原件，再重试。旧版回收资料先等状态核对完成，再预览换号。

[返回目录](#目录)

## 存储和卸载

### 进度保存位置

默认在项目的 `.scratch/progress/`，共享时在指定上级。备份整个目录，**保留 `.sessions/` 编号索引**。任务文件在 `工作副本名/active/编号-原标题/progress.md`，同目录按需放 `history/`、`evidence/完整会话号/`、`reports/` 和 `scripts/`。归档和回收会移动整个任务目录。资料不自动跨机器同步，请勿提交到仓库。

### 安装器改了什么

`~` 表示用户主目录。项目安装列相对于项目根。

| 内容 | 全局安装 | 项目安装 |
| --- | --- | --- |
| 主 Skill 和通用快捷命令 | `~/.agents/skills/` | `.agents/skills/` |
| Codex 专用 `sp-renumber` | `~/.codex/skills/` | `.codex/skills/` |
| [Codex 规则](https://learn.chatgpt.com/docs/agent-configuration/agents-md) | `~/.codex/AGENTS.md`，优先非空的 `AGENTS.override.md` | `AGENTS.md` 及已有生效的 `AGENTS.override.md` |
| [Antigravity 规则](https://antigravity.google/docs/rules/) | `~/.gemini/config/AGENTS.md` | 共用项目 `AGENTS.md` |
| Codex Hook | `~/.codex/hooks.json` 或同目录 `config.toml` | `.codex/hooks.json` 或同目录 `config.toml` |
| Antigravity Hook | `~/.gemini/config/hooks.json` | `.agents/hooks.json` |
| 安装记录及备份 | `~/.agents/session-progress/install.json` 及同目录 `backups/` | `.agents/session-progress.json`、`.scratch/session-progress-installer/` |

### 卸载

按原范围先预览。仅卸载某个项目时，把 `--global` 换成 `--project "原项目根目录"`。确认后去掉 `--dry-run`。卸载移除受管入口、命令和 Hook，保留进度与备份。

```sh
node install.mjs --global --uninstall --dry-run
```

早期用过 `--enable` 的项目，可先用 `node install.mjs --disable "D:\workspace\my-project"` 清理旧入口。外部管理的项目先用 `node .agents/skills/session-progress/scripts/install.mjs . --uninstall` 停用入口，再交给原管理器移除。

## 开发与验证

仓库根运行 `node --test test/workflow.test.mjs`，见 [CI 配置](../.github/workflows/test.yml)。隔离测试不验证真实客户端或模型是否遵循提示。反馈时提供系统、Node.js 和客户端版本及脱敏步骤，勿上传整个进度目录。

[返回目录](#目录)
