# Session Progress

[仓库首页](../README.md) · [English](session-progress.en.md) · [Skill 源码](../skills/session-progress/SKILL.md)

任务进度、关键决定和待办保存在本地。**换会话继续做，发 `继续1`。只想查看，发 `查看进度1`。** 把 `1` 换成你的任务号。

## 目录

| 章节 | 直接跳转 |
| --- | --- |
| [安装](#安装) | [AI 提示词](#用-ai-提示词安装) · [Windows 双击 `install.cmd`](#windows-双击安装) · [macOS / Linux](#macos-和-linux-脚本安装) · [PowerShell](#windows-powershell-安装) · [Node.js](#使用-nodejs-安装) · [GitHub 命令](#直接从-github-安装) |
| 安装设置 | [安装范围](#选择安装范围) · [多工作副本](#多工作副本) · [Node.js 检测](#自动查找-nodejs) · [写入的文件](#安装器改了什么) |
| [安装后检查](#安装后检查) | [刷新命令](#安装后需要重启吗) · [信任 Hook](#审核并信任-codex-hook) · [Hook 来源冲突](#同一层加载了两份-hook-配置) |
| [使用说明](#使用说明) | [试用](#试用) · [快捷命令](#快捷命令) · [操作速查](#操作速查) · [按编号续接](#按编号续接示例) · [自动保存](#哪些会话会自动保存) |
| [功能对照](#当前支持的功能) | [客户端要求](#客户端支持) |
| [会话管理](#会话管理) | [整理当前会话](#整理当前会话) · [改名](#改名并同步进度) · [归档与回收](#会话归档恢复和删除) · [重新编号](#重新编号会话) |
| [批量整理](#整理所有会话) | [如何判断已编号](#如何判断是否已编号) · [Antigravity 预览](#antigravity-预览与确认) · [Codex 历史](#codex-历史详情) · [终端预览](#终端预览) |
| [进度与历史](#进度与历史) | [关键记录](#关键记录与历史版本) · [压缩后恢复](#压缩后恢复) · [增量回查](#增量回查会话历史) · [手动检查](#手动检查) |
| [终端操作](#终端操作) | [找不到 `node`](#终端里找不到-node) · [保存已有摘要](#在终端保存已有摘要) · [免安装使用](#免安装使用) |
| [更新](#从旧版本升级) | [Windows 双击 `update.cmd`](#windows-双击更新) · [命令行更新](#命令行更新) · [旧版迁移](#旧版迁移) · [备份和恢复](#备份和恢复) |
| [存储和卸载](#存储和卸载) | [进度保存位置](#进度保存位置) · [卸载](#卸载) |
| [开发与验证](#开发与验证) | [自动测试配置](../.github/workflows/test.yml) · [Skill 源码](../skills/session-progress/SKILL.md) |

## 安装

**首次安装任选一种方式。** 可以直接把提示词发给 AI，也可以下载完整仓库或安装包，解压后从包含 `install.cmd`、`install.mjs` 和 `skills/` 的目录运行本地安装脚本。已有安装请看[更新步骤](#从旧版本升级)。

### 用 AI 提示词安装

在能访问 GitHub 并执行本地命令的 Codex 或 Antigravity 中，选择下面一条提示词。**提示词决定安装哪些 Skill，安装器让你选择装到哪里。**

**只安装 `session-progress`**

```text
请使用自带的安装器，只安装 https://github.com/devilzrc/skills/tree/main/skills/session-progress
```

**安装仓库中的全部 Skill**

```text
请使用仓库自带的安装器，安装 https://github.com/devilzrc/skills 中的全部 Skill
```

安装器启动后，在[安装范围菜单](#选择安装范围)中选 `1` 为当前用户全局安装，或选 `2` 并填写目标项目的根目录。当前仓库只收录 `session-progress`，所以两条提示词安装的内容相同。

AI 应直接启动仓库根目录的 `install.mjs` 或单个 Skill 目录下的 `scripts/install.mjs`，不预选范围。如果菜单只显示在 AI 的终端里，AI 应转达选项并等待你选择。只复制 Skill 文件会缺少快捷命令、自动保存规则和 Hook。

如果无法访问 GitHub，可将链接换成解压后的仓库根目录或对应的 Skill 目录。安装完成后，在目标项目新开会话，输入 `$sp-`（Codex）或 `/sp-`（Antigravity）检查命令列表。Codex 用户还需自行[审核并信任 Hook](#审核并信任-codex-hook)。

### Windows 双击安装

1. 打开解压后的文件夹，双击根目录的 **`install.cmd`**。请保留同目录下的 `skills/` 文件夹，单独复制 `install.cmd` 无法安装。
2. 输入 `1` 为当前用户全局安装，或输入 `2` 并填写要使用 Skill 的项目根目录，例如 `D:\workspace\my-project`。输入其他内容会取消安装。
3. 等窗口显示安装结果，再按任意键关闭。接着[检查客户端是否已加载](#安装后检查)。

**只装到一个项目**时，也可以把目标项目文件夹直接拖到 `install.cmd` 上。拖入目录会直接执行项目安装，跳过选择菜单。想先查看将要修改的文件，可以用 [PowerShell 预览](#windows-powershell-安装)。

### macOS 和 Linux 脚本安装

在解压目录打开终端，运行以下命令后按提示[选择安装范围](#选择安装范围)。

```sh
sh skills/session-progress/scripts/run.sh install
```

要先预览全局安装，可以运行下面这条命令。确认后去掉 `--dry-run` 再执行。

```sh
sh skills/session-progress/scripts/run.sh install --global --dry-run
```

要预览项目安装，把 `--global` 换成 `--project "$HOME/workspace/my-project"`。

### Windows PowerShell 安装

在解压目录打开 PowerShell。下面的命令会自动查找运行时并预览全局安装，适合终端里找不到 `node` 的情况。确认后去掉 `--dry-run` 执行。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\skills\session-progress\scripts\run.ps1" install --global --dry-run
```

需要预览项目安装时，把 `--global` 换成 `--project "D:\workspace\my-project"`。如果需要配置[共享编号](#多工作副本)，也可以在 `install` 后传入对应选项。

### 使用 Node.js 安装

终端里已有可用的 `node` 时，运行 `node install.mjs` 可以打开安装菜单。也可直接指定范围，以下两组选一组。每组第一行仅预览，第二行执行安装。

**全局安装**

```sh
node install.mjs --global --dry-run
node install.mjs --global
```

**项目安装**

```powershell
node install.mjs --project "D:\workspace\my-project" --dry-run
node install.mjs --project "D:\workspace\my-project"
```

### 直接从 GitHub 安装

仓库发布后，可用 [npx](https://docs.npmjs.com/cli/v12/commands/npx/) 任选一条命令。第二条需在项目根目录执行。

```sh
npx --package="github:devilzrc/skills" session-progress --global
npx --package="github:devilzrc/skills" session-progress --project .
```

### 选择安装范围

同一项目只选一种范围。假设安装包解压到 `D:\workspace\skills-0.1.10`，实际开发目录是 `D:\workspace\my-project`，选 `2` 后就填写后者。

| 菜单选择 | 命令行参数 | 生效范围 |
| --- | --- | --- |
| `1` 全局安装 | `--global` | 当前用户的各项目，默认启用自动保存 |
| `2` 项目安装 | `--project "D:\workspace\my-project"` | 仅指定工作副本，默认启用自动保存 |

### 多工作副本

默认每个项目独立编号。假设两个项目分别位于 `D:\workspace\project-a` 和 `D:\workspace\project-b`，下面的命令让它们共用编号，各自保存进度。共享编号不改变自动保存规则。

```powershell
node install.mjs --global --hub "D:\workspace" --child project-a --child project-b
```

该设置适用于上述两个项目及其子目录。进度根为 `D:\workspace\.scratch\progress\`。重新指定时请列全子目录，普通全局更新会保留原设置。已有项目配置优先。要为单个项目指定共享目录，可运行 `node install.mjs --project "D:\workspace\project-b" --hub "D:\workspace"`。切换资料根不会迁移原文件。

### 自动查找 Node.js

本地安装无需预装 npm 或执行 `npm install`。 安装器会显示实际使用的 Node.js 版本和路径。启动脚本会先检查系统的 `node`，再按需查找 Codex 和 Antigravity 在本机提供的运行时。它不会下载软件或修改系统 PATH。客户端版本、安装位置和权限会影响能否找到内置运行时。

- 优先使用带 `node:sqlite` 的 Node.js 22.13 或更高版本。Windows 支持 Codex 的本地运行时目录和 Antigravity 的标准 `agy-node.cmd` 入口。macOS 和 Linux 检查常见系统路径、Codex 缓存和 Antigravity 的 `agy-node`。
- 如果只找到符合基础要求的 Node.js 18.3 或更高版本，安装仍可继续。Codex 和基本进度功能可用，Antigravity 的会话索引功能需要 SQLite 支持。
- 全部不可用时，启动脚本会在写入前停止。此时建议安装 [Node.js 24](https://nodejs.org/)，重新打开终端后再试。

### 安装器改了什么

`~` 指安装者的用户主目录，Windows 通常为 `C:\Users\用户名`。下表使用客户端的默认配置路径。项目安装列中的路径都相对于指定的项目根目录。

| 内容 | 全局安装 | 项目安装 |
| --- | --- | --- |
| 主 Skill 和 6 个通用命令 | `~/.agents/skills/` | `.agents/skills/` |
| Codex 专用命令 `sp-renumber` | `~/.codex/skills/` | `.codex/skills/` |
| Codex 规则 | `~/.codex/AGENTS.md` 或优先使用已生效的 `AGENTS.override.md` | `AGENTS.md` 及已有生效的 `AGENTS.override.md` |
| Antigravity 规则 | `~/.gemini/config/AGENTS.md` | 共用项目 `AGENTS.md` |
| Codex Hook | `~/.codex/hooks.json` 或 `~/.codex/config.toml` | `.codex/hooks.json` 或 `.codex/config.toml` |
| Antigravity 会话标识和首轮提醒 | `~/.gemini/config/hooks.json` | `.agents/hooks.json` |
| 安装记录和备份 | `~/.agents/session-progress/install.json` 和同目录的 `backups/` | `.agents/session-progress.json` 和 `.scratch/session-progress-installer/` |

安装器只维护自己的规则块和 Hook，保留已有内容。全局安装不会扫描项目、改项目规则或批量补录聊天。两种方式都在实际建档时写入项目的 `.scratch/progress/`。批量补录的预览标记位于 `.scratch/session-progress-batches/`。指定共享上级时，两处资料都放在上级目录。非 Git 项目请从固定项目根使用。

完整安装会写入规则和快捷命令。仅复制主 Skill 会缺少这些入口。首次安装时使用 `--no-compact-hook` 会跳过两端的 Hook，包括 Antigravity 提供会话标识的启动事件。

[返回目录](#目录)

## 安装后检查

在目标项目里打开客户端，检查快捷命令是否出现。Codex 用户还要[审核并信任 Hook](#审核并信任-codex-hook)。完成后用[试用示例](#试用)验证一次跨会话续接。

### 安装后需要重启吗

- **Codex** 会[自动检测 Skill 变化](https://learn.chatgpt.com/docs/build-skills)。输入 `$sp-` 检查列表。如果安装位置正确但命令仍未出现，请完全退出并重开客户端。在目标项目新开会话以加载新规则。
- **Antigravity CLI** 可用 [`/skills reload`](https://antigravity.google/docs/skills/) 刷新命令，用 [`/hooks`](https://antigravity.google/docs/hooks/) 检查已加载的 Hook。要获得启动时提供的标识，请新开主会话。

### 审核并信任 Codex Hook

1. 安装后打开目标项目。桌面端点输入框附近的 **Review hooks**，或进入 **Settings → Hooks**。终端用户在 Codex CLI 会话里输入 `/hooks`，不要在 PowerShell 里直接执行它。
2. 核对待审核项的来源。全局安装默认使用当前用户的 `.codex/` 目录，项目安装使用已受信任项目的 `.codex/` 目录。来源文件可能是 `hooks.json` 或 `config.toml`。只审核本次安装的 **Session Progress** 条目。
3. 展开命令，核对安装目录下的 `.agents/skills/session-progress/scripts/`。系统 Node.js 可用时通常直接运行 `node …/progress.mjs`。借用客户端运行时时，命令会改用 `run.ps1 progress` 或 `run.sh progress`，每次重新查找可用版本。Windows 用 PowerShell 启动，`-ExecutionPolicy Bypass` 仅作用于该进程。核对下表事件、脚本和参数后再选择信任。

| 事件 | 脚本参数 | 作用 |
| --- | --- | --- |
| `SessionStart` | `compact-hook` | 新会话首轮提醒，压缩后提示重读进度 |
| `PreCompact` | `save-hook` | 压缩前检查本轮保存情况 |
| `Stop` | `save-hook` | 轮末漏存时最多提示补查一次 |
| `SessionEnd` | `lifecycle-hook` | 唤起本地会话状态核查，关闭客户端不会直接让任务归档 |

审核后，确认这四项均已启用且不再提示待审核。在新会话发一条实际任务，确认出现编号，再用 `$sp-list` 核对。若找不到条目，检查安装范围、项目是否可信、是否使用了 `--no-compact-hook`，再重启客户端。看到快捷命令本身不能证明 Hook 已受信任。

[Codex 依据 Hook 定义记录信任](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)。定义变化后需重新审核。会话状态检查可能启动[临时观察进程](#会话归档恢复和删除)，它只检查本地会话文件的状态，不读取聊天正文。

### 同一层加载了两份 Hook 配置

如果 Codex 提示 `loading hooks from both`，说明同一用户或项目在 `hooks.json` 和 `config.toml` 中都定义了 Hook。[Codex 会加载两处定义](https://learn.chatgpt.com/docs/hooks)。同一个事件可以有多条不同命令，请核对命令后再判断有无重复。

- 安装器按用户或项目分别检查。已有 `[[hooks.SessionStart]]` 等 TOML 定义时，沿用同一份 `config.toml`。只有 `[hooks.state]` 信任记录或没有定义时，默认使用 `hooks.json`。
- 从旧版更新时，安装器根据安装记录核对自己的条目，迁移前先备份。它不会删除其他工具的 Hook，也不会代你信任新来源。如果两处都含第三方定义或受管条目已经改动，安装器会停止并说明原因。
- 先用[更新预览](#从旧版本升级)核对文件。更新后打开[审核页](#审核并信任-codex-hook)，检查迁移的四项是否需要重新信任。卸载只移除本工具的受管定义，保留用户的其他设置。

[返回目录](#目录)

## 使用说明

1. 在目标项目中打开客户端。输入 `$sp-`（Codex）或 `/sp-`（Antigravity）可以选择[快捷命令](#快捷命令)。
2. 在新主会话的**第一条消息里描述任务**。助手核实首轮后建档，编号显示在标题或回复中。已有聊天不会自动补录，回到原聊天选 [`sp-capture`](#整理当前会话) 即可。
3. 在**同一工作副本**新开会话，选择 `sp-resume` 或发 `继续1，上次还有什么没验证？`。助手先读任务 1 的最新进度和关键记录，再处理问题。忘记任务号时选 `sp-list`。

### 试用

第一次试用时可以发“梳理导出异常的排查步骤，等我确认再改代码”。记下编号，换会话续接，检查助手是否记得“等我确认”。[查看编号如何变化](#按编号续接示例)。

### 快捷命令

完整安装或[更新](#从旧版本升级)后，在聊天输入框里选中命令并发送。只想查看时，`sp-list` 和 `sp-view` 从选择到结束都不会分配编号、改名或保存进度。

- [Codex](https://learn.chatgpt.com/docs/build-skills) 输入 `$` 打开 Skill 列表，输入 `$sp-` 可以缩小范围。CLI 和 IDE 扩展也可用 `/skills`。
- [Antigravity App 和 CLI](https://antigravity.google/docs/skills/) 输入 `/`，在列表中找 `sp-` 开头的命令。CLI 可用 `/skills reload` 刷新。
- 不确定该选哪一项时，直接选择 `$session-progress` 或 `/session-progress`，让助手提供操作选项。**批量整理须在新会话第一条消息直接选 `sp-capture-all`。**

| 要做什么 | Codex | Antigravity |
| --- | --- | --- |
| 续接任务 | `$sp-resume` | `/sp-resume` |
| 只读查看进度 | `$sp-view` | `/sp-view` |
| 列出未归档任务，不续接 | `$sp-list` | `/sp-list` |
| 整理当前会话 | `$sp-capture` | `/sp-capture` |
| [修改名称并保留编号](#改名并同步进度) | `$sp-rename` | `/sp-rename`（仅本地进度） |
| [查看或恢复回收资料](#会话归档恢复和删除) | `$sp-list 回收`、`$sp-view 回收`、`$sp-resume 回收` | `/sp-list 回收`、`/sp-view 回收`、`/sp-resume 回收` |
| [批量整理，确认后补录](#整理所有会话) | `$sp-capture-all` | `/sp-capture-all` |
| [重新编号，确认后修改](#重新编号会话) | `$sp-renumber` | ❌ |

**无需记住任务号。** 新会话选 `sp-resume` 或 `sp-view`，只有一个未归档任务时直接处理，有多个时优先让你点选。客户端没有交互选项时，只需回复列表中的实际任务号。已关联的会话默认使用当前任务。也可在命令后加编号或标题关键词，例如 `$sp-resume 1`、`/sp-view 导出`。归档任务用已知编号。只想看列表时选 `sp-list`。

找不到命令时，请看[安装后需要重启吗](#安装后需要重启吗)。

### 操作速查

下表以本地 Codex 的 `[1] 导出排查` 为例。也可以直接用[终端脚本](#在终端保存已有摘要)。

| 功能 | 对助手说 | 会发生什么 |
| --- | --- | --- |
| [新建任务](#哪些会话会自动保存) | `帮我排查导出为什么只有 100 行` | 在新主会话首条消息里描述任务，核实后分配编号并创建进度文件。 |
| [按编号续接](#按编号续接示例) | `继续1` | 助手先读完任务 1 最近保存的进度和决定，再处理你的要求，结果仍写回任务 1。**每次新开会话都发 `继续1`**，新会话依次得到 `[1-1]`、`[1-2]`。 |
| 按主题查找 | `继续导出排查` 或 `继续` | 只查本工作副本中未归档的任务。带关键词时按标题查，只发 `继续` 时查全部。匹配一项就直接续接，多项等你选。归档任务请用编号。 |
| 只读查看 | `查看进度1` | 显示任务 1 最后保存的内容，不修改进度、不改名、不分配新编号。查看归档任务也不会将它恢复。 |
| [补录已有对话](#整理当前会话) | `整理当前会话` | 把这段对话的决定、证据和待办写入进度。首次整理未建档的会话时分配任务号，保留原标题文字。再次整理只更新原进度，沿用原编号。 |
| [修改名称](#改名并同步进度) | `把当前会话改名为导出分页修复` | 保留完整编号，更新共享进度标题。Codex 只同步当前会话的侧栏标题。 |
| [查阅回收资料](#会话归档恢复和删除) | `查看已回收的任务` | 按标题和回收时间选择。只读查看不占号，明确恢复时才分配新任务号。 |
| [批量补录](#整理所有会话) | `整理所有会话` | **必须在新会话的第一条消息里发。** 先预览当前工作副本中空闲且未建档的主会话。你确认后才逐条建档，每批最多 5 条。发起整理的会话不编号。 |
| [重新编号](#重新编号会话) | `重新编号会话` | 先列出本工作副本的旧号、新号和对应标题。你确认后才同步更新标题、索引、目录和证据链接。**换号后请用新号**，旧号可能已指向另一个任务。 |

### 按编号续接示例

`[1-2]` 表示任务 1 的第二次续接。任务 1 的所有会话共用一份 `progress.md`。续接不会占用下一个任务号，**`继续2` 会查找任务 2**。

1. **第一次换会话**，发 `继续1`，新会话得到 `[1-1]`。假设这次保存的进度是“已修复分页，待验证”。
2. **第二次换会话**，仍发 `继续1`，新会话得到 `[1-2]`，从“待验证”接着做。假设这次保存了“已验证导出 250 行”。
3. **第三次换会话**，发 `继续1` 就能读到“已验证导出 250 行”。即使发 `继续1-1`，也会读到这个最新结果，新会话同样得到 `[1-3]`。旧会话号用来查找任务，不会把进度回退到“待验证”。要查当时的记录，请看[历史版本](#关键记录与历史版本)。

**已绑定的同一会话里重复发 `继续1`，编号不变。** 想切换任务请另开会话。还没出现过 `[1-1]` 时，发 `继续1-1` 会提示找不到该编号。没有原生会话 ID 时，重复续接可能多领后缀，见[客户端支持](#客户端支持)。

若找不到编号或工作副本不符，先核对目录和[共享设置](#多工作副本)。不要另建同名任务。归档任务可按编号查看或续接。

### 哪些会话会自动保存

全局安装和项目安装采用相同规则。明确的快捷命令和续接请求优先。普通闲聊、只读查询和明确要求不留档的请求不建档。

| 会话状态 | 普通对话时的行为 |
| --- | --- |
| 启用规则前已存在，没有进度 | 不建档、不编号、不改名。需要补录时说 `整理当前会话` |
| 启用规则后新开，首轮提出实质任务 | 确认是新会话后创建首份进度 |
| 已绑定进度，包括补录过的旧会话 | 沿用原号，每轮最终回复前自动更新 |
| 无法核实是否新开，或绑定记录损坏 | 保持原状，不推测会话身份 |

助手会核对工作副本、启用时间和首轮状态。安装、更新、重启或压缩上下文都不会把旧会话变成新会话。已建档的会话每轮在最终回复前保存，追问没有新结论时保留原正文。明确要求只读或不留档时跳过写入和改名。意外中断后以最近一次成功保存为准。

[返回目录](#目录)

## 当前支持的功能

下表列出 **0.1.10** 已接入的功能。✅ 表示在满足下方条件时可用，❌ 表示本版尚未接入。

| 功能 | Codex | Antigravity |
| --- | :---: | :---: |
| [从菜单选择常用操作](#快捷命令) | ✅ | ✅ |
| 新建本地任务并分配编号 | ✅ | ✅ |
| [按编号续接任务](#按编号续接示例) | ✅ | ✅ |
| 按标题关键词查找并续接任务 | ✅ | ✅ |
| 只读查看进度 | ✅ | ✅ |
| [整理当前会话](#整理当前会话) | ✅ | ✅ |
| 已知完整会话号时，逐轮保存 | ✅ | ✅ |
| [保留关键决定、约束和历史版本](#关键记录与历史版本) | ✅ | ✅ |
| 在同一工作副本中跨客户端续接 | ✅ | ✅ |
| [多个工作副本共享编号、分别保存进度](#多工作副本) | ✅ | ✅ |
| 新建主会话时提醒助手处理首轮任务 | ✅ | ✅ |
| 根据客户端会话 ID 自动找到对应进度 | ✅ | ✅ |
| [通过客户端核实新会话首轮并自动建档](#哪些会话会自动保存) | ✅ | ✅ |
| [保留编号并修改共享任务名](#改名并同步进度) | ✅ | ✅ |
| [增量回查本地会话历史](#增量回查会话历史) | ✅ | ✅ |
| [批量整理空闲且未建档的会话](#整理所有会话) | ✅ | ✅ |
| [跟随聊天归档和恢复](#会话归档恢复和删除) | ✅ | ✅ |
| 按编号查看归档，按标题和时间查看回收资料 | ✅ | ✅ |
| 同步侧栏标题并核对改名结果 | ✅ | ❌ |
| 下次回查并保存时同步侧栏改名 | ✅ | ❌ |
| 从会话历史按需读取工具参数、输出和代码差异 | ✅ | ❌ |
| [压缩前检查本轮是否已保存](#压缩后恢复) | ✅ | ❌ |
| 压缩后自动提醒重读进度并回查新增内容 | ✅ | ❌ |
| 轮末发现漏存时提醒补查一次 | ✅ | ❌ |
| 全部关联聊天确认删除后回收 | ✅ | ❌ |
| [重新编号并同步会话标题](#重新编号会话) | ✅ | ❌ |

### 客户端支持

两端都要能运行本地脚本。跨客户端续接时，打开**同一工作副本**并使用**同一进度目录**。例如在 Codex 建立任务 1，换到 Antigravity 发 `/sp-resume 1`，可接手这份进度。两个客户端各自保留聊天记录。

- **Codex** 通过本地 [App Server](https://learn.chatgpt.com/docs/app-server) 核对会话、回查历史并同步标题。压缩提醒、轮末检查和会话状态联动依赖[已启用且受信任的 Hook](#审核并信任-codex-hook)。
- **Antigravity** 的自动绑定、历史回查和批量整理需要带 [`node:sqlite`](https://nodejs.org/api/sqlite.html) 的 Node.js 22.13+、新主会话的 [SessionStart Hook](https://antigravity.google/docs/hooks/) 标识，以及可读的本地索引和日志。App 和 CLI 各自查找本客户端的会话。侧栏标题需手动修改。
- **旧会话没有原生 ID** 时，可手动续接或整理当前会话。之后沿用返回的完整编号（如 `1-2`），不要在同一聊天里反复续接。此时无法自动匹配历史或批量整理。若已收到标识但索引暂不可读，请稍后重试，避免重复建档。

[返回目录](#目录)

## 会话管理

### 整理当前会话

回到原对话，选择 `sp-capture` 或发 **`整理当前会话`**。助手会核对[可读取的会话历史](#增量回查会话历史)、已有进度与当前讨论，将目标、裁定、证据、待办和下一步写入 `progress.md`，并标明已知的历史缺口。不会截屏或保存整段聊天原文。

首次补录前，进度脚本会检查标题中的常见凭据。如果原会话标题触发检查，可在首次同步时提供脱敏的 `--title`。没有安全标题时会停止建档。请在提交摘要前自行核对正文和附件。

例如，“导出排查”首次整理后变成 `[1] 导出排查`。在这条对话里再次整理仍用 `[1]`，在 `[1-1]` 里整理也会保留后缀。两者更新同一份进度。下次新开会话说 `继续1` 即可。

Codex 只给当前会话改名。Antigravity 在回复中显示完整编号。同名会话不会自动合并。若旧聊天看不到快捷命令，可让助手读取安装位置下的 `.agents/skills/session-progress/SKILL.md` 再整理。

### 改名并同步进度

在当前已建档的会话里选 `$sp-rename`，按提示输入新名称，也可直接发 `$sp-rename 导出分页修复`。只需填写名称，助手会保留原编号。比如当前是 `[1-2] 导出排查`，改名后会显示 `[1-2] 导出分页修复`。

- Codex 同时更新当前会话的侧栏标题、共享 `progress.md` 的一级标题和按主题查找使用的任务名。下一次 `继续1` 会沿用新名称。其他会话的侧栏标题、任务号、资料目录和证据路径保持原样。
- **直接在侧栏改名时**，建议只改 `[1-2]` 后面的文字。下次在该会话里正常对话并成功回查、保存时，助手会同步新名称。仅改侧栏不会立即写文件。已核实过编号的会话如果删掉了前缀，保存时会补回。要立即同步或首次改名时没有保留编号，选 `$sp-rename` 并选择同步侧栏标题。
- 标题正文**限一行，最多 80 个字符**。不要粘贴密钥或更换编号。编号不符时先核对当前会话。未建档时先执行 `sp-capture`。
- **Antigravity** 的 `/sp-rename 导出分页修复` 只改本地进度。要同步客户端显示，请按返回的完整标题手动改名。CLI 中可打开 [`/resume` 列表](https://antigravity.google/docs/cli/commands/resume/)，选中当前会话后按 `F2`。

### 会话归档、恢复和删除

任务和所有续接共用一个资料目录。在客户端归档或恢复聊天后，脚本根据**所有关联聊天**的状态决定是否移动目录。跨客户端任务也按这套规则处理。

| 关联聊天的状态 | 任务资料的位置 |
| --- | --- |
| 至少一条仍活跃，或有聊天从归档恢复 | `active/`，可按标题查找 |
| 已核实剩余聊天全部归档 | `archive/`，保留编号和全部资料 |
| 所有关联聊天均由 Codex 确认删除 | `recycle/`，保留进度、历史和证据，释放任务号、续接号和会话绑定 |
| 有聊天无法核实，且没有已知活跃聊天 | 保持原状，等待下次核对 |

例如，归档 `[1]` 后，若 `[1-1]` 仍活跃，任务 1 仍在活跃列表中。再归档 `[1-1]` 才归档任务。只删除其中一条不会把整个任务放入回收目录。

- **Codex** 的受信任 Hook 在开启、恢复、轮末或关闭时唤起本地检查。[SessionEnd](https://learn.chatgpt.com/docs/hooks#sessionend) 也会在普通退出时触发。只有此前核实过本机记录、活跃和归档文件都已消失、App Server 多次确认聊天不存在，才认定删除。
- **Antigravity** 在带原生标识的会话完成历史确认保存或批量补录后，可唤起同一个检查进程。它按本地索引同步归档和恢复。删除聊天或缺少索引记录都只能视为状态未知。**关联过 Antigravity 的任务不会仅因聊天消失而回收。**

状态检查只核对元数据，不读取聊天正文。进程闲置约 30 分钟后退出，下次触发时补查。关闭 Hook、权限不足或无法识别旧绑定时，自动联动可能延迟或不可用。

**归档保留编号，回收释放编号。** 例如，任务 1 已回收，任务 2 经你确认重新编号为 1。此后 `继续1` 打开的是原任务 2。回收资料不参与重新编号，也不会被新任务覆盖。

以下示例使用 Codex 的 `$` 前缀。在 Antigravity 可将它换为 `/`。

- **查看归档**用 `$sp-list 归档` 和 `$sp-view 1`，要续接归档任务仍可用 `继续1`。
- **查看回收资料**用 `$sp-list 回收` 或 `$sp-view 回收`，按标题和回收时间选择。同名记录分开保留。也可以直接打开 `recycle/` 下对应文件夹中的 `progress.md`。历史快照中的旧号只反映当时的状态。
- **恢复工作**时，在新会话选择 `$sp-resume 回收`，核对标题和回收时间后选择要恢复的记录。系统为它分配新任务号，保留进度、历史和证据。已经删除的聊天不会恢复。
- **手动清理**时，仅删除 `recycle/` 中不再需要的那一个任务文件夹。工具不会定时清理，不要删除共享的 `.sessions/` 索引。

### 整理所有会话

**在目标工作副本新开主会话，首条消息直接选择命令。** 已有会话只能[整理当前会话](#整理当前会话)。安装、更新和预览都不会给候选聊天自动建档。

| 首条消息 | 预览范围 | 保存后 |
| --- | --- | --- |
| `$sp-capture-all` | Codex，包含已归档会话 | 记录编号并尝试同步标题 |
| `/sp-capture-all` | 当前 Antigravity 客户端，仅未归档会话 | 记录本地编号，侧栏不变 |
| `/sp-capture-all 包含归档` | 当前 Antigravity 客户端，包括归档会话 | 已归档的资料保留在归档目录 |

1. **查看预览中的候选会话**，核对它们是否属于当前工作副本。候选会话须空闲且未绑定。子会话、批量整理发起会话、正在执行或等你确认的对话，以及状态不明的条目会跳过。
2. **选择全部或指定几条**，再确认范围。确认后才读取选中会话的可用历史，每批最多 5 条。助手按创建顺序分别保存摘要。预览外的条目不会自动加入，已变忙或校验失败的会话会跳过。
3. **检查补录、跳过和失败的数量**。需要补录刚空闲的聊天时，在另一条新主会话里重新发起。

> 发起会话专用于预览、确认和执行。脚本会阻止为它建档、续接或恢复回收资料。要继续其他任务，请另开会话。

#### 如何判断是否已编号

以进度索引中的客户端会话 ID 绑定为准。已绑定的聊天即使改过名、标题没有前缀或第一份摘要尚未写完，也会跳过。反过来，标题带 `[15]` 的未绑定聊天仍可能获得新号。旧版没有原生绑定的任务请在确认前人工排除，避免重复建档。

#### Antigravity 预览与确认

预览中的 **未归档数**（`active`）包含已绑定或忙碌的会话。**可补录数**（`counts.create`）只统计本次可选的条目。两者通常不同。例如有 12 个未归档会话，其中 3 个已绑定、2 个未绑定但忙碌，其余都符合条件，默认可补录 7 个，确认全部后分两批处理。

Antigravity 使用会话级归档标记。若索引无法识别、日志标记了正文截断或记录顺序异常，请核对客户端版本和原对话。确认后只回查用户文字和助手公开回复。日志可能存在[未检测到的缺口](#增量回查会话历史)。

#### Codex 历史详情

Codex 核对用户文字、助手回复、过程说明和工具索引。临时取消归档以补标题需要单独同意，操作后会尝试恢复。若提示 `title-pending`，进度已保存，后续批次会跳过它。若提示 `archive-pending`，请先核对归档状态。

如需核实证据，可在单条已确认的会话上用 `capture all sessions --read KEY --detail REF --part output` 等命令查看详情。被读取的内容会进入当前模型上下文。

#### 终端预览

以下命令由助手在发起会话的首轮执行，需要当前 Codex 会话 ID。普通终端无法核实发起条件时会停止。

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture all sessions
```

每页最多 20 项，首轮按 `nextOffset` 翻完预览。确认后仅可处理已预览的条目。`.scratch/session-progress-batches/` 只保存发起会话和预览条目的哈希标记。详见[批量整理流程](../skills/session-progress/references/capture-all.md)。

### 重新编号会话

在本地 Codex 中说 **`重新编号会话`**，即可预览新旧编号和会话名。

若任务 1 到 350 的主会话和所有续接都已删除，可以直接说“1 到 350 的会话都已删除，请重新编号会话”。确认预览后，`[351] 导出排查` 和 `[351-1] 导出排查` 会一起改成 `[1] 导出排查` 和 `[1-1] 导出排查`。下次说 `继续1`。旧号可能被别的任务重新使用。

- 只调整当前工作副本。回收资料没有任务号，不占位。仅部分聊天被删除的任务仍在使用，无法核对完整标题时保留原号。其他工作副本的编号继续保留。
- 依赖同一用户环境可执行的 [Codex App Server](https://learn.chatgpt.com/docs/app-server)。脚本按会话 ID 核对绑定，保留自定义标题正文，逐条改名并回读，再切换目录、索引、计数器和进度中的证据链接。不会发消息或删除客户端会话。
- 本地索引记录可用的 Codex 会话 ID。旧版通过活跃及归档列表核对绑定哈希，必要时可用 `--thread ID` 补充候选 ID。不会根据相似标题猜测。Antigravity 的[手动改名](https://antigravity.google/docs/cli/commands/resume/)不提供本工具所需的自动回读。受影响的保留会话无法核实时，本次不换号。
- 出错时脚本尝试撤回已改标题和文件。备份与变更清单在 `.scratch/progress/.renumber/`。中途强制终止、客户端断开或外部同时改名都可能需要核对清单，先检查实际标题和文件再重试。

也可以在项目根目录运行以下命令预览。

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" renumber sessions
```

仅当你确认 1 至 350 的所有会话都已删除时使用下例。确认第一条命令的预览后，用它返回的 token 替换第二条命令中的 `TOKEN`。数据或标题变化后需重新预览。

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" renumber sessions --deleted-through 350
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" renumber sessions --deleted-through 350 --apply TOKEN
```

[返回目录](#目录)

## 进度与历史

### 关键记录与历史版本

`progress.md` 不设字数、字节数或 Token 上限。保留影响后续判断的信息，去掉重复表述和无关过程。若一次读取的工具输出被截短，助手按文件分段读完。

例如，第一轮确认“只允许本地验证”和“每页上限 100”，第二轮只说“继续查分页”。两条约束都会保留。后来确认上限改成 200，当前记录显示 200，原值和变更依据留在历史版本中。

- **关键记录**保留目标、用户裁定与理由、范围限制、数值边界、待确认项、已排除方案、验证范围和证据。每条都有稳定的键。更新时未提及的条目自动保留，替换或关闭必须指定原键并说明理由。
- **当前进度**说明最近完成了什么、阻塞在哪里、下一步做什么。它可以精简，关键记录不受摘要长度影响。
- 正文发生变化时，上一版存入任务目录的 `history/`。续接或压缩上下文后先读当前文件，需要追溯时再打开历史版本。已有旧版快照第一次更新时以 `legacy` 保留旧正文，逐条核对后才能移除。

重要决定应在确认时就写入。只有保留在可读历史或其他证据中的事实才有机会补回。请勿把密钥或聊天原文写入进度，历史版本也会保留此前的内容。

### 压缩后恢复

上下文压缩后，助手可能看不到早期细节。已建档的会话应先重读 `progress.md` 中的决定、约束、未决事项和版本，再[回查尚未确认的记录](#增量回查会话历史)。不为旧会话自动补建进度。

- **Codex** 的[四项 Hook](#审核并信任-codex-hook)中，`PreCompact` 在手动或自动压缩前检查本轮是否保存。提醒不会阻止压缩。`SessionStart` 在压缩后提醒重读，`Stop` 最多请求一次补查，可能增加一次模型调用。`SessionEnd` 只唤起[状态检查](#会话归档恢复和删除)。
- **Antigravity** 暂无压缩前后或轮末提醒。若发现助手漏掉了约束，可说“先重读当前任务进度，再核对未处理的公开消息”。没有原生标识时需提供本次已确认的完整编号。

Codex 用[轮次 ID](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/thread_data.rs) 中的 [UUIDv7 时间](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7)和最近保存时间、会话号做比对。旧格式通过本地 App Server 查询。计划模式、已归档、未绑定或无法核实轮次时跳过漏存检查。Hook 不写摘要，也无法判断保存是否完整。关键决定应在确认时就记录。

### 增量回查会话历史

在本地 Codex 和带原生标识的 Antigravity 中，助手整理当前会话、压缩后恢复或逐轮保存时，先回查可用历史。首次从可读取的最早记录开始，之后从上次确认的位置接着读。即使 `[1]` 和 `[1-1]` 共用进度，两条会话也分别保存读取位置。

| 回查内容 | Codex | Antigravity |
| --- | --- | --- |
| 用户文字、补充和纠正 | 逐页读取，纯附件保留提示 | 逐页读取日志中的公开用户输入 |
| 助手消息 | 正式回复、过程说明、阶段性答复和公开计划 | 日志中的公开回复和过程说明 |
| 工具调用、输出、文件改动 | 默认只列索引，按需查看参数、输出或差异 | 不提供 |
| 模型内部思考 | 排除 | 排除 |

例如，助手保存第 80 条后，你在同一轮追加“保留原接口”。下次回查可从第 81 条继续。分页期间追加的消息和仍在执行的记录留到下一次。只有核对完成并成功保存后才推进位置，仅读取不会推进。

> **Antigravity 历史变化时**，脚本会核对上次确认位置及以前的公开消息。如果早期消息被补回、删除或改写，原位置会失效。请核对原会话，再让助手用 `--from-start` 从头回查并补入遗漏的决定。首次从旧版本升级也可能需要这样做。日志中始终缺失的内容无法自动恢复。

### 手动检查

以下命令在原 Codex 会话内执行。第一条查询进度，第二条读取历史。有下一页时，用返回的 `next` 值替换第三条中的 `NEXT`，重复到末页。

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session --history
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session --history --next NEXT
```

Antigravity 由助手在脚本路径和 `capture` 之间加上当前 SessionStart 给出的 `--ag` 标识，后续命令沿用。不要从标题、其他聊天或日志猜测 ID。

- 将各页 `excerpt` 按顺序拼接，按行读取 JSON 数组。仅 Codex 提供工具行，第 2 项是 REF。需要时在 `--history` 后加 `--detail REF --part input`、`--part output` 或 `--part diff`。详情翻页时保留 REF 和 part。
- 核对完所有正文页，在原有 `--patch` 或 `--unchanged` 保存命令后追加 `--through TOKEN`。TOKEN 来自末页的 through。详情页、未读完的分页和空结果都没有该值。没有凭据时仍可先保存确定的事实，历史位置会保留。重新读取期间发现同一批内容或进度发生变化时，需要重新核对。
- 旧位置缺失、变化或需要补查时先核对会话，再用 `--from-start` 从可用历史的开头重读。此次分页、详情和带凭据保存都要加该参数。历史不可用时标明缺口，保留原进度和已有位置。
- 脚本通过本地 [Codex App Server](https://learn.chatgpt.com/docs/app-server) 查询历史。支持按条读取时会请求延后获取适用的命令和 MCP 输出。旧版存储可能需要在本机读取完整轮次，再过滤给模型的内容。查询结果会进入模型上下文，脱敏只覆盖部分常见凭据。历史未保留或已截短的内容无法保证找回，分页核对也无法保证摘要没有遗漏。

[返回目录](#目录)

## 终端操作

在项目根目录执行进度命令。示例使用全局安装路径。项目安装时，请把 `$HOME/.agents/` 换成项目根目录下的 `.agents/`。

### 终端里找不到 node

以下命令会自动查找可用的 Node.js 并列出任务。执行其他操作时，把 `list` 换成所需的子命令和参数，例如 `read 1`。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME/.agents/skills/session-progress/scripts/run.ps1" progress list
```

```sh
sh "$HOME/.agents/skills/session-progress/scripts/run.sh" progress list
```

### 在终端保存已有摘要

一般直接选 `sp-capture`。以下示例用于**原 Codex 会话内首次手动保存**。先在项目根准备 UTF-8 的 `checkpoint.json`，例如 `{"summary":"下一步检查分页。","add":{"limit":"每页上限 100 行","scope":"仅允许本地验证"}}`。格式见[关键记录规则](../skills/session-progress/references/checkpoints.md)。

在 PowerShell 中，先查询绑定。只有返回 `{"session":null}` 且确实要补录当前聊天时才运行最后一行。

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$scriptPath = "$HOME/.agents/skills/session-progress/scripts/progress.mjs"
node $scriptPath capture current session
Get-Content -LiteralPath ./checkpoint.json -Raw -Encoding utf8 | node $scriptPath capture current session --title "导出排查" --patch --sync-title
```

在 Bash 中可以用输入重定向，最后一行适用相同条件。

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session --title "导出排查" --patch --sync-title < checkpoint.json
```

- **已有绑定**时，去掉 `--title` 和 `--sync-title`，改用 `--rev` 加最新版本号，`--patch` 只传本轮变化。普通 `--summary` 或 `--stdin` 更新仍保留已登记的关键记录。只想重试标题同步时，单独执行 `capture current session --sync-title`。
- **没有原生 ID** 时，省略 `--sync-title`。首次整理后记下返回的完整编号，后续查询、保存都带上 `--session 1-2` 等实际编号。普通终端无法自动认领已绑定的客户端会话。

### 免安装使用

在目标项目根目录使用解压包里脚本的绝对路径，即可执行 `list`、`read 1`、`resume 1` 和 `capture current session`。这些操作不会写入自动启动规则。

例如，安装包解压到 `D:\workspace\skills-0.1.10`，当前工作目录为 `D:\workspace\my-project`，任务 1 存放在上级共享目录。可以执行下面的命令续接。

```powershell
node "D:\workspace\skills-0.1.10\skills\session-progress\scripts\progress.mjs" resume 1 --hub ..
```

后续查询和保存沿用同一个 `--hub ..`。使用项目默认存储时，省略这个参数。

[返回目录](#目录)

## 从旧版本升级

### Windows 双击更新

解压新版后，双击根目录中的 **`update.cmd`**，选择与原安装一致的范围。项目安装也可以把原项目文件夹拖到 `update.cmd` 上。原来在上级目录统一安装的项目，只需在上级更新一次。升级会保留启用时间、工作副本、进度、历史、证据、编号和 Hook 关闭设置。若 Hook 命令发生变化，请[重新核对信任状态](#审核并信任-codex-hook)。

### 命令行更新

在新版解压目录运行。以下示例更新全局安装，项目安装请把 `--global` 换成 `--project "D:\workspace\my-project"`。没有系统 Node.js 时，可按 [PowerShell](#windows-powershell-安装) 或 [macOS 和 Linux](#macos-和-linux-脚本安装) 的预览示例加上 `--update`。

```sh
node install.mjs --global --update --dry-run
node install.mjs --global --update
```

仓库发布后也可通过 GitHub 更新。

```sh
npx --prefer-online --package="github:devilzrc/skills#main" session-progress --global --update --dry-run
npx --prefer-online --package="github:devilzrc/skills#main" session-progress --global --update
```

[skills CLI](https://github.com/vercel-labs/skills) 管理的项目副本用 `npx skills update session-progress`。若曾启用自动入口，再运行 `node .agents/skills/session-progress/scripts/install.mjs . --update` 刷新项目规则和 Hook。

### 旧版迁移

0.1.8 起，安装器会[自动查找 Node.js](#自动查找-nodejs)。从 0.1.7 起，`sp-capture-all` 移至两端共享的 `.agents/skills/`。要在 Antigravity [批量整理](#整理所有会话)，更新后新开主会话。旧版没有绑定客户端 ID 的进度仍需手动核对。

早期全局包升级后，自动建档从启用时开始，不自动补录旧聊天。旧手动归档入口会随更新移除。0.1.4 的回收资料在下次成功核对会话状态时解除旧编号，迁移完成后再预览重新编号。

- **项目安装切换到全局安装**时，先记下项目路径、原来的 `--hub` 和 `--child`，备份进度。使用旧包的 `node install.mjs "D:\workspace\my-project" --uninstall` 停用项目副本，再执行全局安装。已保存的任务不会迁移。原来用了共享目录时，按[多工作副本](#多工作副本)配置相同的上级，再续接任务。
- 更新时遇到同名冲突、本地修改、额外文件、无法核实的旧包或降级会停止。版本从 `0.1.0` 重新开始，已知的原始预览包通过文件指纹识别。不要用新包覆盖修改过的文件。

### 备份和恢复

安装器先准备新文件，再切换，失败时尝试回退。全局备份放在 `~/.agents/session-progress/backups/`，项目操作的备份放在项目的 `.scratch/session-progress-installer/`。安装器输出本次备份目录，里面的 `changes.json` 记录相对路径、原件和移除标记。中途强制退出时请先对照清单核实文件。

[返回目录](#目录)

## 存储和卸载

### 进度保存位置

```text
.scratch/progress/
├── .sessions/                         编号索引
└── my-project/
    ├── active/
    │   └── 1-导出排查/
    │       ├── progress.md             关键记录与当前进度
    │       ├── history/                内容变化前的快照与变更依据
    │       ├── evidence/1/             首次会话的样例和证据
    │       ├── evidence/1-1/           第一次续接的证据，按需创建
    │       └── reports/                详细报告，按需创建
    ├── archive/                已归档
    └── recycle/                按标题和回收时间保存，独立于任务编号
```

- 默认写入项目的 `.scratch/progress/`。多工作副本使用共同上级的同一目录。编号在该目录内递增，每个任务绑定本机实际工作路径。只在同一工作副本续接，不自动跨机器同步。
- `.sessions/` 保存编号索引，`工作副本/active/原任务号-标题/progress.md` 保存摘要。证据、报告和脚本按需放在同一任务文件夹，归档时一起移入 `archive/`。备份时保留整个 progress 目录。并发保存如果版本不同会提示重新读取再合并。
- 新建的进度和安装备份目录含本地 Git 忽略规则。不要提交进度、会话 ID、日志或私人附件。模型读取内容仍按所用客户端的数据策略处理。

### 卸载

卸载时选择原来的安装范围。如果终端找不到 `node`，用[启动脚本](#安装)替换下面的 `node install.mjs`，保留 `install` 和后面的参数。

全局卸载移除本工具的用户级规则、命令和 Hook，保留进度与备份。若使用过 0.1.3 的 `--enable`，可先用 `node install.mjs --disable "D:\workspace\my-project"` 清理旧的项目规则。

```sh
node install.mjs --global --uninstall --dry-run
node install.mjs --global --uninstall
```

项目安装可用 `node install.mjs "D:\workspace\my-project" --uninstall`。

通过 skills CLI 安装的版本在目标项目根目录先停用入口，再交给原管理器移除。

```sh
node .agents/skills/session-progress/scripts/install.mjs . --uninstall
npx skills remove session-progress -a codex
```

[返回目录](#目录)

## 开发与验证

在仓库根目录执行 `node --test test/workflow.test.mjs`。测试在系统临时目录创建独立项目，覆盖安装、续接、并发保存、隔离和卸载。GitHub Actions 配置见 [test.yml](../.github/workflows/test.yml)。这些测试不登录客户端，无法验证某个模型是否一定选择工具或成功修改侧栏标题。

反馈问题时请提供操作系统、Node.js 版本、客户端版本和脱敏的复现步骤。避免上传整个进度目录或私人日志。

[Codex 本地 Skill](https://learn.chatgpt.com/docs/build-skills)和 [Antigravity Skill](https://antigravity.google/docs/skills/) 都支持项目级 `.agents/skills/`。自动入口使用 [Codex 的 AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md) 和 [Antigravity 的常驻项目规则](https://antigravity.google/docs/rules/)。

[返回目录](#目录)
