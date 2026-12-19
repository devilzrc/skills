# Session Progress

[All skills](../README.en.md) · [简体中文](session-progress.md) · [Skill source](../skills/session-progress/SKILL.md)

Session Progress saves decisions, open work and next steps locally. **Say `resume 1` to keep working or `Show progress for 1` to read only.** Replace `1` with your task number.

## Contents

| Section | Jump to |
| --- | --- |
| [Install](#installation) | [AI prompts](#install-with-an-ai-prompt) · [Windows `install.cmd`](#double-click-on-windows) · [macOS / Linux](#macos-and-linux-shell-installation) · [PowerShell](#windows-powershell-installation) · [Node.js](#install-with-nodejs) · [GitHub via npx](#install-directly-from-github) |
| Setup options | [Scope](#choose-an-installation-scope) · [Multiple checkouts](#multiple-checkouts) · [Node.js discovery](#automatic-nodejs-discovery) · [Files changed](#what-the-installer-changes) |
| [After installation](#after-installation) | [Refresh commands](#do-i-need-to-restart) · [Trust hooks](#review-and-trust-codex-hooks) · [Hook conflicts](#two-hook-sources-in-one-layer) |
| [Getting started](#getting-started) | [Try it](#try-it) · [Shortcuts](#shortcuts) · [Quick reference](#quick-reference) · [Resume by number](#example-of-resuming-by-number) · [Automatic saves](#which-chats-are-tracked) |
| [Feature comparison](#supported-features) | [Client requirements](#client-requirements) |
| [Manage chats](#managing-chats) | [Capture a chat](#capture-current-session) · [Rename](#rename-a-chat-and-sync-progress) · [Archive and recycle](#archiving-restoring-and-deleting-chats) · [Renumber](#renumber-sessions) |
| [Bulk capture](#capture-all-sessions) | [Existing IDs](#how-numbers-are-recognized) · [Antigravity preview](#antigravity-preview-and-confirmation) · [Codex history](#codex-history-details) · [Terminal preview](#terminal-preview) |
| [Checkpoints and history](#checkpoints-and-history) | [Key facts](#key-facts-and-history) · [After compaction](#recovery-after-compaction) · [Incremental review](#incremental-history-review) · [Inspect a session](#inspect-a-session) |
| [Terminal commands](#terminal-commands) | [Missing `node`](#when-node-is-missing-from-the-terminal) · [Save a summary](#save-a-prepared-summary-from-the-terminal) · [Run without installing](#run-without-installing) |
| [Update](#upgrading-from-an-earlier-version) | [Windows `update.cmd`](#double-click-to-update-on-windows) · [Terminal update](#update-from-the-terminal) · [Migration](#migrating-older-versions) · [Backups](#backups-and-recovery) |
| [Data and removal](#local-data-and-removal) | [Storage location](#where-checkpoints-live) · [Uninstall](#uninstall) |
| [Development](#development) | [CI workflow](../.github/workflows/test.yml) · [Skill source](../skills/session-progress/SKILL.md) |

## Installation

**Choose one installation method.** Ask an AI agent to install the skill, or download and extract the full repository or package. Run local setup scripts from the folder containing `install.cmd`, `install.mjs` and `skills/`. For an existing installation, see [upgrading](#upgrading-from-an-earlier-version).

### Install with an AI prompt

Choose one prompt in Codex or Antigravity with GitHub access and permission to run local commands. **The prompt selects the skills. The installer asks where to install them.**

**Install only `session-progress`**

```text
Use the skill’s installer to install only https://github.com/devilzrc/skills/tree/main/skills/session-progress
```

**Install every skill in the repository**

```text
Use the repository’s installer to install all skills from https://github.com/devilzrc/skills
```

Both options open the installer’s [scope menu](#choose-an-installation-scope). Enter `1` to install for your user account, or enter `2` and supply the target project root. The repository currently contains only `session-progress`, so both prompts install the same content.

The agent should run `install.mjs` at the repository root or `scripts/install.mjs` inside the skill folder without scope arguments. If only the agent can see the menu, it should relay the options and wait for your choice. Copying skill files alone omits shortcuts, automatic save rules and hooks.

If GitHub is unavailable, replace the URL with the path to the extracted repository or the individual skill folder. After installation, start a new chat in the target project. Type `$sp-` in Codex or `/sp-` in Antigravity to check the shortcut list. In Codex, [review and trust the hooks](#review-and-trust-codex-hooks) yourself.

### Double-click on Windows

1. Open the extracted folder and double-click **`install.cmd`** in the root. Keep the `skills/` directory alongside it. The script cannot run on its own.
2. Enter `1` to install for your user account, or enter `2` and supply the root of the project you work on, such as `D:\workspace\my-project`. Any other choice cancels setup.
3. Wait for the result, then press any key to close the window. [Check that your client loaded the skill](#after-installation).

For **one project**, you can also drag its folder onto `install.cmd`. This starts project installation immediately and skips the menu. To inspect changes first, use the [PowerShell preview](#windows-powershell-installation).

### macOS and Linux shell installation

Open a terminal in the extracted directory, run the following command and [choose the installation scope](#choose-an-installation-scope) when prompted.

```sh
sh skills/session-progress/scripts/run.sh install
```

To preview a global installation first, use the command below. Remove `--dry-run` to apply it.

```sh
sh skills/session-progress/scripts/run.sh install --global --dry-run
```

To preview a project installation, replace `--global` with `--project "$HOME/workspace/my-project"`.

### Windows PowerShell installation

Open PowerShell in the extracted directory. This command finds a runtime and previews global installation even when `node` is missing from your terminal. Remove `--dry-run` to apply it.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\skills\session-progress\scripts\run.ps1" install --global --dry-run
```

For a project preview, replace `--global` with `--project "D:\workspace\my-project"`. You can also pass [shared numbering options](#multiple-checkouts) after `install`.

### Install with Node.js

If `node` is available in your terminal, run `node install.mjs` to open the menu or choose one of the two pairs below. The first line previews the changes and the second installs the skill.

**Global installation**

```sh
node install.mjs --global --dry-run
node install.mjs --global
```

**Project installation**

```powershell
node install.mjs --project "D:\workspace\my-project" --dry-run
node install.mjs --project "D:\workspace\my-project"
```

### Install directly from GitHub

After publication, [npx](https://docs.npmjs.com/cli/v12/commands/npx/) can run the installer. Pick one command. Run the second from the project root.

```sh
npx --package="github:devilzrc/skills" session-progress --global
npx --package="github:devilzrc/skills" session-progress --project .
```

### Choose an installation scope

Use one scope per checkout. For a project installation, specify the folder where you work. For example, if you extracted the package to `D:\workspace\skills-0.1.10` and work in `D:\workspace\my-project`, enter `2` followed by `D:\workspace\my-project`.

| Menu choice | Command-line option | Scope |
| --- | --- | --- |
| `1` Global | `--global` | All projects for the current user, with automatic saves enabled |
| `2` Project | `--project "D:\workspace\my-project"` | Only the selected checkout, with automatic saves enabled |

### Multiple checkouts

Each project has its own numbers by default. For example, use this command to share numbering between `D:\workspace\project-a` and `D:\workspace\project-b`. Each keeps its own checkpoints and automatic tracking rules.

```powershell
node install.mjs --global --hub "D:\workspace" --child project-a --child project-b
```

These two checkouts share `D:\workspace\.scratch\progress\` with separate task folders. Specify the full list when changing it. A regular global update preserves the setting. Existing project settings take precedence. To share a parent for one project installation, use `node install.mjs --project "D:\workspace\project-b" --hub "D:\workspace"`. Changing the storage root does not move existing records.

### Automatic Node.js discovery

The extracted package requires no npm installation or `npm install` step. The installer prints the selected Node.js version and path. The launcher checks the system `node` first, then looks for local Codex and Antigravity runtimes if needed. It leaves the system PATH unchanged and downloads nothing. Availability depends on client versions, paths and permissions.

- The launcher prefers Node.js 22.13 or later with `node:sqlite`. Windows supports Codex runtime folders and Antigravity’s standard `agy-node.cmd` entry. macOS and Linux check common system paths, the Codex cache and Antigravity’s `agy-node`.
- If only a basic runtime is available, Node.js 18.3 or later still supports Codex and basic checkpoints. Antigravity session indexing requires SQLite support.
- If no compatible runtime is available, the launcher stops before writing files. Install [Node.js 24](https://nodejs.org/), reopen your terminal and retry.

### What the installer changes

`~` means the installing user's home directory. These paths assume the default client settings. Project paths are relative to the selected checkout.

| Contents | Global | Project |
| --- | --- | --- |
| Main skill and six shared commands | `~/.agents/skills/` | `.agents/skills/` |
| Codex-only `sp-renumber` | `~/.codex/skills/` | `.codex/skills/` |
| Codex instructions | `~/.codex/AGENTS.md`, or the active `AGENTS.override.md` | `AGENTS.md` and any active `AGENTS.override.md` |
| Antigravity instructions | `~/.gemini/config/AGENTS.md` | Shared project `AGENTS.md` |
| Codex hooks | `~/.codex/hooks.json` or `~/.codex/config.toml` | `.codex/hooks.json` or `.codex/config.toml` |
| Antigravity chat ID and first-turn reminder | `~/.gemini/config/hooks.json` | `.agents/hooks.json` |
| Records and backups | `~/.agents/session-progress/install.json` and its sibling `backups/` | `.agents/session-progress.json` and `.scratch/session-progress-installer/` |

Setup preserves other rules and hooks. Global setup does not scan projects or import chats. Both modes store task data in `.scratch/progress/` when first used. Bulk preview markers go in `.scratch/session-progress-batches/`. Shared checkouts place both folders under the selected parent. Start in the project root for non-Git workspaces.

A full installation includes instructions and shortcuts. Copying the main skill alone omits both. On initial installation, `--no-compact-hook` skips hooks for both clients, including the Antigravity startup hook that supplies chat IDs.

[Back to contents](#contents)

## After installation

Open the client in the target project and check for shortcuts. In Codex, also [review and trust the hooks](#review-and-trust-codex-hooks). Then [try a handoff](#try-it) in a new chat.

### Do I need to restart?

- **Codex** [detects skill changes automatically](https://learn.chatgpt.com/docs/build-skills). Type `$sp-` to check the list. If the installation path is correct but the commands are still missing, fully quit and reopen Codex. Start a fresh chat in the project to load new instructions.
- **Antigravity CLI** can refresh commands with [`/skills reload`](https://antigravity.google/docs/skills/) and list loaded hooks with [`/hooks`](https://antigravity.google/docs/hooks/). Start a new main chat to receive the startup ID.

### Review and trust Codex hooks

1. Open the target project. In the desktop app, select **Review hooks** near the composer or open **Settings → Hooks**. In a Codex CLI session, enter `/hooks`. Use the Codex prompt for this command.
2. Check the source for each pending entry. Global hooks use the user’s `.codex/` directory by default. Project hooks use `.codex/` in the trusted checkout. Look for `hooks.json` or `config.toml`. Review only the **Session Progress** entries you installed.
3. Check the command against `.agents/skills/session-progress/scripts/` under the installation root. Hooks normally use `node …/progress.mjs` with a system runtime. When using a client runtime, they call `run.ps1 progress` or `run.sh progress` to find an available version each time. On Windows, `-ExecutionPolicy Bypass` applies only to that PowerShell process. Verify the events, paths and arguments below before trusting them.

| Event | Script argument | Purpose |
| --- | --- | --- |
| `SessionStart` | `compact-hook` | Prompt for first-turn setup or recovery after compaction |
| `PreCompact` | `save-hook` | Check the last save before compaction |
| `Stop` | `save-hook` | Request at most one extra check for a missed save |
| `SessionEnd` | `lifecycle-hook` | Start a local state check. Closing the client alone does not archive tasks. |

After review, check that all four entries are enabled and no longer pending review. Start a real task in a new chat, then check the number with `$sp-list`. If hooks are missing, check installation scope, project trust and whether you passed `--no-compact-hook`. Restart the client if necessary. The shortcut menu alone does not confirm hook trust.

[Codex remembers trust for each hook definition](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks). Review changed definitions again. Lifecycle checks can start a [temporary local observer](#archiving-restoring-and-deleting-chats) that checks file state without reading message text.

### Two hook sources in one layer

A `loading hooks from both` warning means the same user or project has hook definitions in both `hooks.json` and `config.toml`. [Codex loads both sources](https://learn.chatgpt.com/docs/hooks). Check the commands before treating two entries for the same event as duplicates.

- Setup checks each layer separately. If it finds TOML definitions such as `[[hooks.SessionStart]]`, it uses that `config.toml`. With only `[hooks.state]` trust records or no existing definitions, it defaults to `hooks.json`.
- On update, setup verifies the hooks it owns and backs up the originals before moving them. It leaves other tools’ hooks and Codex trust decisions alone. If both sources contain third-party definitions or a managed entry has changed, setup stops and explains why.
- [Preview the update](#upgrading-from-an-earlier-version), then [review the four hooks](#review-and-trust-codex-hooks) if Codex asks you to trust the new source. Uninstall removes the managed definitions while preserving other settings.

[Back to contents](#contents)

## Getting started

1. Open the client in your project. Type `$sp-` in Codex or `/sp-` in Antigravity to choose a [shortcut](#shortcuts).
2. **Describe the task** in the first message of a new main chat. Once the agent verifies the first turn, it creates a checkpoint and shows the number in the title or reply. For an older chat, open it and choose [`sp-capture`](#capture-current-session).
3. Start another chat in **the same checkout**. Choose `sp-resume` or say `Resume 1 and tell me what we still need to verify`. The agent reads the latest checkpoint and decisions before answering. Use `sp-list` if you forget the number.

### Try it

Ask the agent to “Outline how to investigate the export failure. Wait for my approval before editing code.” Note the number, resume in a new chat and check that the approval requirement carried over. See [how the numbers change](#example-of-resuming-by-number).

### Shortcuts

After a full installation or [update](#upgrading-from-an-earlier-version), select a command in the composer and send it. The `sp-list` and `sp-view` shortcuts keep the entire interaction read-only, including follow-up choices.

- In [Codex](https://learn.chatgpt.com/docs/build-skills), type `$` to open the skill picker or `$sp-` to narrow the list. The CLI and IDE extension also offer `/skills`.
- In the [Antigravity App and CLI](https://antigravity.google/docs/skills/), type `/` and look for commands starting with `sp-`. Run `/skills reload` in the CLI to refresh the list.
- Select `$session-progress` or `/session-progress` by itself to see available actions. **For bulk capture, select `sp-capture-all` directly in the first message of a new chat.**

| Action | Codex | Antigravity |
| --- | --- | --- |
| Resume a task | `$sp-resume` | `/sp-resume` |
| View progress without changing it | `$sp-view` | `/sp-view` |
| List active tasks without resuming | `$sp-list` | `/sp-list` |
| Capture this chat | `$sp-capture` | `/sp-capture` |
| [Rename the task](#rename-a-chat-and-sync-progress) | `$sp-rename` | `/sp-rename` (local only) |
| [Inspect or restore recycled work](#archiving-restoring-and-deleting-chats) | `$sp-list recycle`, `$sp-view recycle`, `$sp-resume recycle` | `/sp-list recycle`, `/sp-view recycle`, `/sp-resume recycle` |
| [Preview bulk capture and confirm separately](#capture-all-sessions) | `$sp-capture-all` | `/sp-capture-all` |
| [Preview renumbering and confirm separately](#renumber-sessions) | `$sp-renumber` | ❌ |

**You can skip the number.** In a new chat, select `sp-resume` or `sp-view`. A single active task is used immediately. With several tasks, pick one from the offered choices. If the client lacks interactive choices, reply with just the task number. A linked chat defaults to its current task. You can also append an ID or a title keyword, for example `$sp-resume 1` or `/sp-view export`. Use the ID for archived tasks. Pick `sp-list` to see the list without resuming.

If you cannot find a command, see [Do I need to restart?](#do-i-need-to-restart).

### Quick reference

The examples use task `[1] Export investigation` in local Codex. You can also use [standalone scripts](#save-a-prepared-summary-from-the-terminal).

| Feature | What to say | What happens |
| --- | --- | --- |
| [Start a task](#which-chats-are-tracked) | `Find out why the export stops at 100 rows` | Describe the task in the first message of a new main chat. Once verified, the agent assigns a task number and creates a checkpoint. |
| [Resume by number](#example-of-resuming-by-number) | `resume 1` | The agent reads task 1’s latest saved progress and decisions before acting, then saves new results to task 1. **Say `resume 1` in each new chat.** The chats get `[1-1]`, then `[1-2]`. |
| Find a task by topic | `Resume the export investigation` or `resume` | The first request searches titles by keyword. The second considers all active tasks in this checkout. A single match resumes immediately. With several matches, you choose one. Use the task number for archived work. |
| Check progress | `Show progress for 1` | Read the latest checkpoint without changing it, renaming this chat or allocating a new ID. An archived task stays archived. |
| [Capture an existing chat](#capture-current-session) | `capture current session` | Save decisions, evidence and open work from this chat only. An untracked chat gets a task number and keeps its original title text. A tracked chat updates the same checkpoint and keeps its full ID. |
| [Rename a task](#rename-a-chat-and-sync-progress) | `Rename this chat to Export pagination fix` | Keep the full ID and update the shared title. Only the current Codex chat gets a new sidebar title. |
| [Browse recycled work](#archiving-restoring-and-deleting-chats) | `Show recycled tasks` | Choose by title and recycling time. Viewing does not allocate a number. Explicit recovery starts a new task. |
| [Capture in bulk](#capture-all-sessions) | `capture all sessions` | **Send this as the first message in a new chat.** Preview idle main chats in this checkout that have no linked task. Only confirmed chats get checkpoints, in batches of up to five. The initiating chat gets no ID. |
| [Renumber chats](#renumber-sessions) | `renumber sessions` | Review the affected titles and ID changes in this checkout. After you confirm, the agent updates titles, the index, folders and evidence links. **Use the new numbers afterwards.** An old number may now refer to a different task. |

### Example of resuming by number

`[1-2]` is the second continuation of task 1. All chats for task 1 share the same `progress.md`. Resuming a task leaves the next task number free. **`resume 2` looks up task 2.**

1. In the **first new chat**, say `resume 1`. The chat gets `[1-1]`. Suppose the agent saves “Pagination fixed, verification pending.”
2. In the **second new chat**, say `resume 1` again. This chat gets `[1-2]` and picks up at verification. Suppose the saved result is now “Verified a 250-row export.”
3. In the **third new chat**, say `resume 1` to pick up the verified result. Even if you use `resume 1-1`, this chat gets `[1-3]` and reads the same 250-row result. An earlier chat ID locates the task without rewinding progress. To see the earlier checkpoint, consult [history](#key-facts-and-history).

**Repeating `resume 1` in the same linked chat keeps its ID.** Open a new chat to switch tasks. If `[1-1]` has never been assigned, `resume 1-1` reports a missing ID. Repeating a resume without a native chat ID can allocate another suffix. See [client requirements](#client-requirements).

If the task is missing or belongs to another checkout, check the directory and [shared storage settings](#multiple-checkouts) before creating anything. You can view or resume archived tasks by number.

### Which chats are tracked

Both installation modes apply these rules. Explicit commands, read-only requests and requests not to keep records take precedence. Casual chat does not create a checkpoint.

| Chat | Ordinary turns |
| --- | --- |
| Started before activation, no checkpoint | No new file, number or title change. Say `capture current session` to opt in. |
| Started after activation with a task on its first turn | Create a checkpoint once the new chat is verified. |
| Already bound, including imported chats | Reuse its number and update the checkpoint before each final reply. |
| Unverified or damaged binding | Leave the chat alone. |

The agent checks the checkout, activation time and first turn. Installation, updates, restarts and compaction leave older chats untracked. In tracked chats the agent saves before each final reply. Follow-ups with no new conclusions preserve the existing text. Explicit read-only or no-record requests skip writes and renames. After an interruption, use the last successful checkpoint.

[Back to contents](#contents)

## Supported features

This table covers **0.1.10**. ✅ means the feature is available under the conditions below. ❌ means this version has no integration for it.

| Feature | Codex | Antigravity |
| --- | :---: | :---: |
| [Select common actions from the skill menu](#shortcuts) | ✅ | ✅ |
| Create a local task and assign a number | ✅ | ✅ |
| [Resume a task by number](#example-of-resuming-by-number) | ✅ | ✅ |
| Find and resume a task by title | ✅ | ✅ |
| View progress without changing it | ✅ | ✅ |
| [Capture the current chat](#capture-current-session) | ✅ | ✅ |
| Save each turn when the agent knows the full session number | ✅ | ✅ |
| [Keep decisions, constraints and checkpoint history](#key-facts-and-history) | ✅ | ✅ |
| Resume across clients in the same checkout | ✅ | ✅ |
| [Share numbering across checkouts while keeping progress separate](#multiple-checkouts) | ✅ | ✅ |
| First-turn reminder for new main chats | ✅ | ✅ |
| Find the checkpoint automatically using the native chat ID | ✅ | ✅ |
| [Automatically verify the first turn of a new chat and create a checkpoint](#which-chats-are-tracked) | ✅ | ✅ |
| [Rename the shared task and keep its number](#rename-a-chat-and-sync-progress) | ✅ | ✅ |
| [Review new messages since the last checkpoint](#incremental-history-review) | ✅ | ✅ |
| [Capture idle, untracked chats in bulk](#capture-all-sessions) | ✅ | ✅ |
| [Follow chat archiving and restoration](#archiving-restoring-and-deleting-chats) | ✅ | ✅ |
| Read archived tasks by number and recycled records by title and date | ✅ | ✅ |
| Sync the sidebar title and verify the rename | ✅ | ❌ |
| Sync the sidebar title with the checkpoint on the next reviewed save | ✅ | ❌ |
| Retrieve tool inputs, outputs and file diffs from chat history on demand | ✅ | ❌ |
| [Check for a save before compaction](#recovery-after-compaction) | ✅ | ❌ |
| Prompt the agent to reload progress and review new messages after compaction | ✅ | ❌ |
| Request one follow-up check if a turn ends without a save | ✅ | ❌ |
| Recycle a task after confirmed deletion of all linked chats | ✅ | ❌ |
| [Renumber sessions and update chat titles](#renumber-sessions) | ✅ | ❌ |

### Client requirements

Both clients must be able to run local scripts. To switch clients, use **the same checkout and progress directory**. For example, start task 1 in Codex and use `/sp-resume 1` in Antigravity. They share the checkpoint. Each client keeps its own chat history.

- **Codex** uses its local [App Server](https://learn.chatgpt.com/docs/app-server) to verify chats, review history and sync titles. Compaction reminders, end-of-turn checks and automatic tracking of chat status require [enabled, trusted hooks](#review-and-trust-codex-hooks).
- **Antigravity** needs Node.js 22.13+ with [`node:sqlite`](https://nodejs.org/api/sqlite.html), an ID from the new main chat’s [SessionStart hook](https://antigravity.google/docs/hooks/), and a readable local index and logs for native binding, history review and bulk capture. The App and CLI each look up their own chats. Rename sidebar titles manually.
- **Older chats without a native ID** support manual resume and capture of the current chat. Keep using the full session number returned, such as `1-2`. Repeated resumes can allocate extra suffixes. Automatic history lookup and bulk capture are unavailable. If you have an ID but the index is temporarily unavailable, retry later to avoid duplicate tasks.

[Back to contents](#contents)

## Managing chats

### Capture current session

Open the original chat and choose `sp-capture` or say **`capture current session`**. The agent reviews [available history](#incremental-history-review), the existing checkpoint and current discussion. It writes goals, decisions, evidence, open items and next steps to `progress.md` and flags known gaps. Capture saves a summary without screenshots or a verbatim transcript.

Before the first save, the script checks the title for common credentials. If the original chat title triggers this check, supply a sanitized `--title` for the first sync. Capture stops if no safe title is available. Review summaries and attachments for private information before saving.

For example, “Export investigation” becomes `[1] Export investigation`. Repeating the request in that chat keeps `[1]`. Capturing in `[1-1]` keeps the suffix and updates the same checkpoint. Say `resume 1` in your next conversation.

Codex renames only the current chat. Antigravity shows the full number in the reply. Matching titles never merge tasks. If an older chat lacks shortcuts, ask the agent to read `.agents/skills/session-progress/SKILL.md` under the installation root before capturing.

### Rename a chat and sync progress

In a tracked chat, select `$sp-rename` and supply a name, or send `$sp-rename Export pagination fix`. Enter just the name. For example, `[1-2] Export investigation` becomes `[1-2] Export pagination fix`.

- Codex updates the current chat title, the heading in the shared `progress.md` and the task name used in searches. The next `resume 1` uses the new name. Other chat titles, IDs, task directories and evidence paths stay unchanged.
- When renaming in the sidebar, keep the `[1-2]` prefix. The name syncs on the next successful history review and save in that chat. A sidebar edit alone does not write files immediately. If the prefix was previously verified, the agent can restore it after removal. For an immediate sync, or if the first edit removed the prefix, choose `$sp-rename` and select the option to use the current sidebar title.
- Use one line of up to 80 characters. Keep secrets out of titles. If a prefix does not match, verify the chat first. Capture an untracked chat with `sp-capture` before renaming.
- In Antigravity, `/sp-rename Export pagination fix` updates the local task only. Apply the full returned title to the chat manually. In the CLI, select the conversation in the [`/resume` picker](https://antigravity.google/docs/cli/commands/resume/) and press `F2`.

### Archiving, restoring and deleting chats

A task and its continuations share one folder. After you archive or restore a chat in a client, the script checks **all linked chats** before moving the folder. The same rules apply to tasks shared across clients.

| Linked chats | Task location |
| --- | --- |
| At least one is active, including a restored chat | `active/`, searchable by title |
| All remaining chats are archived | `archive/`, with all files and IDs intact |
| Codex confirms deletion of every linked chat | `recycle/`, with its task number and continuation IDs freed and its chat bindings removed |
| A chat is unverified and none is known to be active | Leave the folder in place until the next check |

For example, if `[1-1]` is still active, archiving `[1]` alone keeps task 1 active. Archiving both moves the shared folder. Deleting only one of the two does not recycle the task.

- **Codex** starts a local check through trusted hooks at startup, resume, turn completion or exit. [SessionEnd](https://learn.chatgpt.com/docs/hooks#sessionend) also fires on ordinary shutdown. Confirming deletion requires a previously verified local record, absence from both active and archived storage, and repeated confirmation from the local App Server.
- **Antigravity** can start the same check after a save that acknowledges history or a bulk capture with a native ID. The local index supplies archive and restore status. Deleting a chat or losing its index entry leaves the status unknown. **A task linked to Antigravity stays out of recycling if the chat disappears.**

The observer checks metadata without reading chat text. It exits after about 30 idle minutes and catches up on the next trigger. Disabled hooks, insufficient permissions or unverified older bindings may delay or prevent updates.

**Archived tasks keep their numbers. Recycled records have no task number.** If task 1 is recycled and task 2 is renumbered to 1, `resume 1` now opens the former task 2. Recycled records never participate in renumbering.

The examples below use the Codex `$` prefix. In Antigravity, replace it with `/`.

- For **archived tasks**, use `$sp-list archive` and `$sp-view 1` to inspect an archived task. Use `resume 1` to continue that task.
- For **recycled work**, use `$sp-list recycle` or `$sp-view recycle` and pick the title and recycling time. Equal titles are kept separately. You can also open `progress.md` in the matching folder under `recycle/`. Old numbers in historical snapshots are for reference only.
- To **restore** work, open a new chat, use `$sp-resume recycle`, select the record and verify its title and time. The agent restores the checkpoint and evidence under a newly assigned task number. This cannot restore deleted chat messages.
- **Clean up manually** by deleting only the unwanted folder under `recycle/`. The skill does not purge records on a timer. Leave the shared `.sessions/` index intact.

### Capture all sessions

**Open the target checkout. Start a new main chat and select the command in its first message.** In an existing chat use [capture current session](#capture-current-session). Installing, updating and previewing do not enroll candidates.

| First message | Preview scope | After saving |
| --- | --- | --- |
| `$sp-capture-all` | Codex, including archived chats | Record the ID and try to sync the title |
| `/sp-capture-all` | Current Antigravity client, unarchived chats only | Record a local ID and leave the sidebar unchanged |
| `/sp-capture-all include archived` | Current Antigravity client, including archives | Keep archived records in the archive folder |

1. **Check that the preview covers the intended checkout.** Only idle, untracked main chats qualify. Child chats, previous batch initiators, busy chats, chats awaiting confirmation and chats of uncertain status are excluded.
2. **Select all or choose individual entries**, then confirm the scope. After confirmation the agent reviews the selected histories and saves separate summaries in creation order, up to five per batch. It skips chats outside the preview and chats that become busy or fail verification.
3. **Review the counts** for saved, skipped and failed entries. To include chats that became idle later, start again in a new main chat.

> Use the initiating chat only for the preview, confirmation and execution. The script prevents it from creating a task, resuming one or restoring recycled work. Open a new chat to continue other work.

#### How numbers are recognized

The index maps native chat IDs to session numbers. A bound chat is skipped even if its name changed, the prefix disappeared or the first checkpoint is still empty. An unbound chat with `[15]` in its title can still get a new number. Manually exclude chats saved by older versions without native bindings to avoid duplicate tasks.

#### Antigravity preview and confirmation

The **unarchived count** (`active`) includes tracked and busy chats. The **eligible count** (`counts.create`) covers only the entries you can choose. For example, of 12 unarchived chats, 3 may be tracked and 2 more busy. If the other 7 qualify, confirming all processes them in two batches.

Antigravity uses the conversation-level archive flag. Check the client version and original chat if the index is unavailable, text is marked as truncated or records are out of order. After confirmation the agent reviews only user text and public replies. Some [gaps in the log](#incremental-history-review) can go undetected.

#### Codex history details

Codex reviews user messages, assistant replies, progress updates and tool references. Temporarily unarchiving a chat to repair a title requires separate approval. The script then tries to restore the archive. A `title-pending` result means the checkpoint was saved and later batches will skip it. If you see `archive-pending`, check the archive status before proceeding.

For details in a single approved chat, use a command such as `capture all sessions --read KEY --detail REF --part output`. Retrieved content enters the current model context.

#### Terminal preview

The agent runs this helper during the first turn of the initiating Codex chat. It requires the current thread ID and stops when the caller cannot be verified.

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture all sessions
```

Use `nextOffset` to review all pages of up to 20 entries during the first turn. Only previewed entries can be confirmed. The `.scratch/session-progress-batches/` folder stores hashes of the initiating chat and preview entries. See the [bulk capture procedure](../skills/session-progress/references/capture-all.md).

### Renumber sessions

Say **`renumber sessions`** in local Codex to preview the old and new session IDs and chat titles.

If every chat for tasks 1 through 350 has already been deleted, say so explicitly. Once you approve the preview, `[351] Export investigation` and `[351-1] Export investigation` become `[1] Export investigation` and `[1-1] Export investigation`. Use `resume 1` next time. Old numbers can be reused.

- Only the current checkout changes. Recycled records occupy no task numbers. Tasks with some deleted chats keep their numbers when the full set of titles cannot be verified. Numbers in other checkouts remain reserved.
- Renumbering requires the [Codex App Server](https://learn.chatgpt.com/docs/app-server) executable with access to the same local profile. It verifies thread IDs, preserves the title text, renames and reads back each chat, then switches folders, indexes, counters and evidence links in the checkpoint. It sends no messages and deletes no chats.
- The local index stores available Codex thread IDs. Older bindings are matched by hash using active and archived lists. Supply a candidate with `--thread ID` when necessary. The script never guesses by title. [Manual renaming in Antigravity](https://antigravity.google/docs/cli/commands/resume/) does not provide automated verification here. If a retained chat affected by a move cannot be verified, the numbers stay unchanged.
- On failure the script attempts to reverse changes. The plan and backups are under `.scratch/progress/.renumber/`. After a forced shutdown, disconnection or conflicting rename, reconcile titles and files against that plan before retrying.

You can also preview the changes from the project root.

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" renumber sessions
```

Only use the example below if all chats for tasks 1 through 350 are already deleted. Review the first command's preview and replace `TOKEN` with the token it returned. A changed title or checkpoint invalidates the preview.

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" renumber sessions --deleted-through 350
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" renumber sessions --deleted-through 350 --apply TOKEN
```

[Back to contents](#contents)

## Checkpoints and history

### Key facts and history

There is no fixed word, byte or token limit for `progress.md`. Keep the details that affect future decisions and remove repetition. If a tool clips the output, the agent reads the file in parts.

Suppose the first turn establishes a local-only testing constraint and a page size of 100. A later update that only says “Check pagination next” keeps both constraints. When the page size changes to 200, the active record shows 200 and the previous version retains the original value and the reason for changing it.

- **Key facts** cover goals, decisions and their rationale, scope, numeric boundaries, open questions, rejected options and verification evidence. Each has a stable key. Omitted keys remain active. Replacing or resolving a key requires a reason.
- **Current progress** covers the latest result, blockers and next action. Shortening it leaves the key facts intact.
- Content changes save the prior checkpoint in the task's `history/` folder. After context compaction or a handoff, the agent reads the current file and consults history only as needed. An older unstructured checkpoint is retained as `legacy` until reconciled.

Save critical decisions as soon as they are confirmed. Information that was never recorded and is no longer available cannot be recovered. Keep credentials and raw transcripts out of checkpoints and their history.

### Recovery after compaction

Compaction can put earlier details outside the model’s current context. In a tracked chat the agent should reread the decisions, constraints, open work and revision in `progress.md`, then [review outstanding records](#incremental-history-review). Untracked chats stay untracked.

- **Codex** uses [four hooks](#review-and-trust-codex-hooks). `PreCompact` checks for a save before manual or automatic compaction. Compaction proceeds even if a warning appears. `SessionStart` prompts the agent to reload after compaction. `Stop` can request one follow-up check, which may use an extra model call. `SessionEnd` only triggers a [status check](#archiving-restoring-and-deleting-chats).
- **Antigravity** has no compaction or end-of-turn reminders in this version. If a constraint is missing, ask the agent to reload the checkpoint and review pending public messages. Without a native ID, provide the full session number already confirmed for this chat.

Codex compares the [UUIDv7 timestamp](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7) in the [turn ID](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/thread_data.rs) with the last save time and session number. Older formats use the local App Server. Checks for missed saves skip plan mode, archived or untracked chats and unverifiable turns. Hooks cannot write summaries or assess their completeness. Record key decisions promptly.

### Incremental history review

Local Codex and Antigravity chats with a native ID review new history when capturing the current session, recovering after compaction and saving each turn. Review starts at the earliest available entry and later resumes from the last confirmed position. Each chat keeps its own position even when `[1]` and `[1-1]` share a checkpoint.

| Record | Codex | Antigravity |
| --- | --- | --- |
| User requests, corrections and follow-ups | All available text in order, with a placeholder for attachment-only inputs | Public user inputs from the local log |
| Assistant messages | Replies, progress updates, partial answers and public plans | Public replies and updates in the log |
| Tool calls, results and file changes | References by default, inputs, outputs or diffs on demand | Unavailable |
| Internal reasoning | Excluded | Excluded |

Suppose you added a constraint in item 81 just after saving item 80. Even if both belong to the same turn, recovery can resume at 81. Items appended during review and unfinished tool calls are left for the next review. The script verifies the revision and reviewed range, saves the checkpoint, then updates the position in the session index. Reading by itself never advances the position.

> **When Antigravity history changes**, the script checks public messages through the last confirmed position. If an earlier message appears late, disappears or changes, the saved position becomes invalid. Verify the chat and have the agent use `--from-start` to review available history and merge missing decisions. The first review after upgrading may also require this step. Messages missing from all available logs cannot be recovered automatically.

### Inspect a session

Use the original local Codex session. The first command reads the checkpoint. The second requests history. Run the third only if the response has a next page, replacing NEXT with the returned value.

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session --history
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session --history --next NEXT
```

In Antigravity, the agent inserts the `--ag` identifier supplied by this chat’s SessionStart hook between the script path and `capture` on every command. Never infer it from a title, another chat or a log.

- Concatenate the `excerpt` strings in order, then read one JSON array per line. In Codex only, the second field of a tool row is its REF. Add `--detail REF --part input` to the history command to inspect a call. Use `output` for results and `diff` for file changes. Keep REF and the part when paging details.
- After checking every page, append `--through TOKEN` to the usual `--patch` or `--unchanged` command. Use the through value on the final history page. Details, partial pages and empty results carry no confirmation token. Saving without a token preserves the previous position. Review again if the checkpoint or reviewed range has changed.
- If the previous item is missing, changed or needs rechecking, verify the chat before using `--from-start` to reread available history. Include the same flag during pagination, detail reads and confirmation. Report gaps and keep the existing position if history is unavailable.
- The local [Codex App Server](https://learn.chatgpt.com/docs/app-server) can defer eligible command and MCP outputs on supported stores. Older stores may require loading complete turns locally before filtering what reaches the model. Reviewed text enters model context. Redaction covers common credential patterns only. Unavailable or truncated history may leave gaps, and reviewing every page cannot ensure a perfect summary.

[Back to contents](#contents)

## Terminal commands

Run progress commands from the project root. The examples use a global installation. For a project installation replace `$HOME/.agents/` with `.agents/` under the project root.

### When node is missing from the terminal

These commands find Node.js and list your tasks. For other operations, replace `list` with the subcommand and its arguments, such as `read 1`.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME/.agents/skills/session-progress/scripts/run.ps1" progress list
```

```sh
sh "$HOME/.agents/skills/session-progress/scripts/run.sh" progress list
```

### Save a prepared summary from the terminal

For routine use choose `sp-capture`. The commands below cover **the first manual save in the original Codex chat**. Prepare a UTF-8 `checkpoint.json` at the project root, such as `{"summary":"Check pagination next.","add":{"limit":"Page size 100","scope":"Local testing only"}}`. See the [checkpoint format](../skills/session-progress/references/checkpoints.md).

In PowerShell, check the binding first. Run the last line only if the query returns `{"session":null}` and you intend to capture this chat.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$scriptPath = "$HOME/.agents/skills/session-progress/scripts/progress.mjs"
node $scriptPath capture current session
Get-Content -LiteralPath ./checkpoint.json -Raw -Encoding utf8 | node $scriptPath capture current session --title "Export investigation" --patch --sync-title
```

In Bash, use input redirection. The same condition applies to the last line.

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" capture current session --title "Export investigation" --patch --sync-title < checkpoint.json
```

- **For an existing binding**, replace `--title` and `--sync-title` with `--rev` and the current revision. Pass only changes with `--patch`. Plain `--summary` or `--stdin` updates retain existing facts. To retry only the title sync, run `capture current session --sync-title` separately.
- **Without a native ID**, omit `--sync-title`. Keep the full session number returned on first capture. On later reads and updates pass that number, for example `--session 1-2`. An ordinary terminal cannot claim a client’s existing binding.

### Run without installing

From the target project root, use the absolute path of the extracted script for `list`, `read 1`, `resume 1` and `capture current session`. These commands leave startup rules untouched.

Suppose you extracted the package to `D:\workspace\skills-0.1.10` and opened a terminal in `D:\workspace\my-project`. To resume task 1 from a store shared under the parent directory, run the following command.

```powershell
node "D:\workspace\skills-0.1.10\skills\session-progress\scripts\progress.mjs" resume 1 --hub ..
```

Keep the same `--hub ..` on later reads and saves. Omit that option for the default project store.

[Back to contents](#contents)

## Upgrading from an earlier version

### Double-click to update on Windows

Extract the new package and double-click **`update.cmd`** in its root. Choose the original installation scope. For a project installation you can also drag the original project folder onto `update.cmd`. For a shared parent installation, update it once at the parent. Updates retain the activation time, checkout, checkpoints, history, evidence, IDs and hook preferences. [Review the hooks again](#review-and-trust-codex-hooks) if commands change.

### Update from the terminal

Run the commands from the new package. The example updates a global installation. For a project, replace `--global` with `--project "D:\workspace\my-project"`. If `node` is unavailable, add `--update` to the [PowerShell](#windows-powershell-installation) or [macOS and Linux](#macos-and-linux-shell-installation) preview command.

```sh
node install.mjs --global --update --dry-run
node install.mjs --global --update
```

After publication you can also update from GitHub.

```sh
npx --prefer-online --package="github:devilzrc/skills#main" session-progress --global --update --dry-run
npx --prefer-online --package="github:devilzrc/skills#main" session-progress --global --update
```

Use `npx skills update session-progress` for a project copy managed by the [skills CLI](https://github.com/vercel-labs/skills). If you enabled project rules, follow with `node .agents/skills/session-progress/scripts/install.mjs . --update` to refresh them.

### Migrating older versions

Version 0.1.8 adds [automatic Node.js discovery](#automatic-nodejs-discovery). Version 0.1.7 moved `sp-capture-all` to `.agents/skills/` for both clients. Start a new main chat after the update to [capture in bulk](#capture-all-sessions) in Antigravity. Check older records without native chat IDs manually.

Automatic tracking starts at activation without importing older chats. Updating removes the old manual archive shortcut. The next verified state check frees the old numbers of records recycled in 0.1.4. Wait for that check before previewing a renumbering.

- **To switch an older project installation to global**, record the original project path, `--hub` and `--child` options, then back up progress. Use the old installer to run `node install.mjs "D:\workspace\my-project" --uninstall`. Install globally and restore any previous [shared parent](#multiple-checkouts) before resuming. Progress stays in place.
- Name conflicts, local edits, extra files, unrecognized versions and downgrades stop replacement. Version numbering restarted at `0.1.0`. Known original previews are recognized by their file digests.

### Backups and recovery

Setup stages changes and tries to roll back on failure. User installation backups live in `~/.agents/session-progress/backups/`. Project changes are backed up under `.scratch/session-progress-installer/` in that project. If interrupted, check `changes.json` in the printed backup folder for relative paths, originals and removal flags before retrying.

[Back to contents](#contents)

## Local data and removal

### Where checkpoints live

```text
.scratch/progress/
├── .sessions/                         Number and binding index
└── my-project/
    ├── active/
    │   └── 1-Export investigation/
    │       ├── progress.md             Key facts and current state
    │       ├── history/                Earlier versions and reasons for changes
    │       ├── evidence/1/             Evidence for the original chat
    │       ├── evidence/1-1/           Evidence for the first continuation
    │       └── reports/                Optional reports
    ├── archive/                        Archived tasks
    └── recycle/                        Records identified by title and recycling time
```

The default store is `.scratch/progress/` in the project or shared parent. Each task gets `progress.md`, its previous versions in `history/` and optional evidence, scripts and reports. The `.sessions/` index maps associated session numbers to that folder. Stale saves fail instead of overwriting someone else's checkpoint. Keep the index with the folders when backing up. Progress is tied to the local checkout path and does not sync across machines.

Client data policies apply to anything the model reads. Keep progress, thread IDs, logs, secrets and personal data out of source control and issue reports. New progress and backup directories include Git ignore rules.

### Uninstall

Use the original installation scope. If `node` is unavailable, replace `node install.mjs` with the [launcher command](#installation) up to and including `install`.

Removing a user installation retires its managed rules, shortcuts and hooks, leaving checkpoints and backups intact. If you used the old 0.1.3 `--enable` option, first run `node install.mjs --disable "D:\workspace\my-project"` to clean up those project rules.

```sh
node install.mjs --global --uninstall --dry-run
node install.mjs --global --uninstall
```

For a standalone project copy, run `node install.mjs "D:\workspace\my-project" --uninstall`.

For a skills CLI installation, first disable the startup rule, then let the CLI remove its files from the project.

```sh
node .agents/skills/session-progress/scripts/install.mjs . --uninstall
npx skills remove session-progress -a codex
```

[Back to contents](#contents)

## Development

Run `node --test test/workflow.test.mjs` in the repository root. Tests use disposable projects and do not contact model providers. [The CI workflow](../.github/workflows/test.yml) exercises the installer and task storage across operating systems. It cannot verify model decisions or client-specific title updates.

For discovery details, see [Codex skills](https://learn.chatgpt.com/docs/build-skills), [Codex project instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md), [Antigravity skills](https://antigravity.google/docs/skills/) and [Antigravity rules](https://antigravity.google/docs/rules/).

When reporting a problem, provide the operating system, Node.js and client versions and sanitized steps to reproduce it. Keep private logs and progress folders local.

[Back to contents](#contents)
