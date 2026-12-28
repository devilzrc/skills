# Session Progress

[All skills](../README.en.md) · [简体中文](session-progress.md) · [Quick start](../skills/session-progress/README.en.md) · [Skill source](../skills/session-progress/SKILL.md)

Session Progress keeps [key facts and their history](#key-facts-and-history) locally, including decisions, reasons, constraints, corrections, verification results and next steps. Open a chat in **the same project folder** and replace `1` with your task number.

| Goal | Send in chat | Result |
| --- | --- | --- |
| Continue working | `Resume 1. What still needs testing?` | The agent reads the latest checkpoint before answering. A new chat gets a suffix |
| Just read | `Show progress for 1` | No writes, rename or new number |
| Find a number | `$sp-list` in Codex or `/sp-list` in Antigravity | Choose Unarchived, Archived or Recycled to see names and progress |
| Add an older chat | Say `capture current session` in the **original chat** | Saves that discussion and reuses any existing number |

## Contents

- **Get started**　[Install](#installation) · [Check setup](#after-installation) · [Shortcuts](#shortcuts) · [Numbers](#example-of-resuming-by-number) · [Compare clients](#supported-features)
- **Manage chats**　[Rename](#rename-a-chat-and-sync-progress) · [Archive on resume](#automatic-archiving-on-resume-in-codex) · [Archive and recover](#archiving-restoring-and-deleting-chats) · [Bulk capture](#capture-all-sessions) · [Renumber](#renumber-sessions) · [History](#checkpoints-and-history)
- **Maintenance**　[Terminal](#terminal-commands) · [Shared numbering](#multiple-checkouts) · [Upgrade](#upgrading-from-an-earlier-version) · [Storage and removal](#local-data-and-removal) · [Development](#development)

## Installation

Choose one method for first setup. To [upgrade](#upgrading-from-an-earlier-version) or [uninstall](#uninstall), keep the original scope. Tell the agent which operation you want. You [review and trust hooks](#review-and-trust-codex-hooks) in Codex.

Extract the full local package and run setup from the folder containing `install.cmd`, `install.mjs` and `skills/`. Copying a skill alone skips automatic saving and shortcuts.

[Windows](#double-click-on-windows) · [AI prompt](#install-with-an-ai-prompt) · [macOS / Linux](#macos-and-linux-shell-installation) · [PowerShell](#windows-powershell-installation) · [Node.js](#install-with-nodejs) · [GitHub](#install-directly-from-github)

### Choose an installation scope

| Menu | Applies to | Command-line option |
| --- | --- | --- |
| `1` Global | All projects under your account | `--global` |
| `2` Project | One project folder | `--project "D:\workspace\my-project"` |

For `2`, enter the **folder where you work**. If you unpacked the installer in `D:\workspace\skills-main` and work in `D:\workspace\my-project`, enter the latter. Other menu choices cancel setup. Use one scope per project.

### Double-click on Windows

Double-click **`install.cmd`**, choose a scope and wait for the result. **Dragging a project folder onto `install.cmd` installs into that project immediately**, skipping the menu. Use the [PowerShell preview](#windows-powershell-installation) to inspect changes first.

### Install with an AI prompt

Copy the prompt for [Session Progress only](../skills/session-progress/README.en.md#install-session-progress-only) or [all skills in the repository](../README.en.md#install-all-skills-with-ai).

From the repository root, the agent should run `node skills/session-progress/scripts/install.mjs` for Session Progress alone or `node install.mjs` for all skills. In either case, the agent should show the menu and wait for you to choose a global or project installation. To work offline or install a specific version, replace the link with the extracted package path.

### macOS and Linux shell installation

```sh
sh skills/session-progress/scripts/run.sh install
```

### Windows PowerShell installation

This previews a global installation. For one project, replace `--global` with the project option above. Check the target and files before removing `--dry-run`.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\skills\session-progress\scripts\run.ps1" install --global --dry-run
```

### Install with Node.js

Use `node install.mjs` for the menu. To preview a specific scope, **pick one line**.

```powershell
node install.mjs --global --dry-run
node install.mjs --project "D:\workspace\my-project" --dry-run
```

### Install directly from GitHub

With [npx](https://docs.npmjs.com/cli/v12/commands/npx/), run this from the project root to preview the version on GitHub `main`. For a global install, replace `--project .` with `--global`. The remote version may differ from your local package.

```sh
npx --prefer-online --package="github:devilzrc/skills#main" session-progress --project . --dry-run
```

### Automatic Node.js discovery

Local installation needs no `npm install`. The Windows launchers, `run.ps1` and `run.sh` look for system or client-provided Node.js without downloading software or changing PATH. **Remove `--dry-run` from a preview command to apply it.**

- Basic Codex support requires Node.js 18.3+. Native Antigravity features require Node.js 22.13+ with [`node:sqlite`](https://nodejs.org/api/sqlite.html).
- The installer shows the runtime it found. If none works, install [Node.js 24](https://nodejs.org/) and reopen the terminal.

### Multiple checkouts

By default each project has its own sequence. To share numbers between `project-a` and `project-b` under `D:\workspace`, preview this configuration at initial global setup.

```powershell
node install.mjs --global --hub "D:\workspace" --child project-a --child project-b --dry-run
```

Both use `D:\workspace\.scratch\progress\`, but **each task resumes only in its original checkout**. When changing the selection, list all direct children to include. A project install can append `--hub "D:\workspace"` to `--project "D:\workspace\project-b"`. Existing project settings take precedence. Changing storage leaves existing files in place.

Windows treats `D:` and `d:` as the same drive. Existing bindings and batches work with either spelling after the update. If both spellings have separate bindings for one chat, the script stops so you can back up and inspect the index. For a checkout mismatch, compare the folder opened in the client with the project root where you ran the command. Check for nested repositories. If the first turn has passed, use `sp-capture` in the original chat.

[Back to contents](#contents)

## After installation

### Review and trust Codex hooks

1. In the target project, open **Review hooks** or **Settings → Hooks** in Codex Desktop. In the CLI, enter `/hooks` in chat.
2. Review only Session Progress entries. Check the selected scope’s `.codex/` directory and commands under `.agents/skills/session-progress/scripts/`. Expect `progress.mjs`, `run.ps1 progress` or `run.sh progress`. On Windows, `-ExecutionPolicy Bypass` applies to that process only.
3. Check the events below before [granting trust](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks). Visible shortcuts only confirm that skills loaded.

| Event | Codex argument | Antigravity argument | Purpose |
| --- | --- | --- | --- |
| `SessionStart` | `compact-hook` | `ag-start` | Check the first turn. In Codex, prompt the agent to reread progress after compaction |
| `UserPromptSubmit` | `prompt-hook` | — | Remind the agent about a missed save or pending review in the original chat |
| `Stop` | `save-hook` | `ag-stop` | Codex warns and marks eligible missed saves. Antigravity can request one follow-up. |
| `SessionEnd` | `lifecycle-hook` | — | Check chat status. Closing a chat alone does not archive it |

### Try it

Start a new main chat in the target project. Say “Plan how to debug the export issue. Wait for my approval before editing code.” Note the task number. In another new chat, ask `Resume 1. Have I authorized edits?` using the actual number. The agent should recall that approval is pending.

- **Codex** shows `[1] Title` in the sidebar when supported. If renaming fails, check `$sp-view` before trying to enroll again.
- **Antigravity** shows the numbered title on the first line of the reply. The script tries to sync the current chat and verifies the result by reading it back. Check SessionStart and Stop in [`/hooks`](https://antigravity.google/docs/hooks/).

### Do I need to restart?

In [Codex](https://learn.chatgpt.com/docs/build-skills), type `$sp-` and reopen the client if shortcuts are missing. In [Antigravity](https://antigravity.google/docs/skills/), type `/sp-`. The CLI supports `/skills reload`. Check updates in a **new main chat**. Setup leaves older chats untracked.

| Symptom | First check |
| --- | --- |
| No number | Check scope, project trust and enabled hooks. `--no-compact-hook` skips hooks for both clients |
| Task missing on resume | Check the original folder, shared storage and archives before creating anything |
| Checkpoint exists but title is unchanged | Check [client support](#client-requirements) and [title sync](#rename-a-chat-and-sync-progress) |
| Update reports different files at the same version | Stop and check the package source and version under [Upgrade](#upgrading-from-an-earlier-version) |

### Two hook sources in one layer

If you see `loading hooks from both`, compare commands in `hooks.json` and `config.toml` in that layer. [Both can load](https://learn.chatgpt.com/docs/hooks). Setup follows existing TOML event definitions and defaults to JSON for trust records alone or no definitions. It stops if both files contain third-party hooks or managed entries changed. Keep other tools’ hooks, preview migration and review trust afterward.

[Back to contents](#contents)

## Getting started

### Shortcuts

Use the **chat input**. For the menu, select `$session-progress` or `/session-progress`.

| Goal | Codex | Antigravity | Example or condition |
| --- | --- | --- | --- |
| Read a checkpoint | `$sp-view 1` | `/sp-view 1` | `Show progress for 1` also works on archives without restoring them |
| List chats | `$sp-list` | `/sp-list` | Choose Unarchived, Archived or Recycled. Optionally filter chats by title |
| Resume | `$sp-resume 1` | `/sp-resume 1` | `Resume 1` or `Resume the export investigation` |
| [Capture this chat](#capture-current-session) | `$sp-capture` | `/sp-capture` | Say `capture current session` in the original chat |
| [Rename](#rename-a-chat-and-sync-progress) | `$sp-rename` | `/sp-rename` | Append a name. The number stays |
| [Recover recycled work](#archiving-restoring-and-deleting-chats) | `$sp-resume recycle` | `/sp-resume recycle` | In a new chat select by title and date. Recovery assigns a new ID |
| [Bulk capture](#capture-all-sessions) | `$sp-capture-all` | `/sp-capture-all` | In the current main chat, choose Unarchived or Archived and confirm the selection |
| [Renumber](#renumber-sessions) | `$sp-renumber` | — | `Renumber sessions` previews the changes before confirmation |

You can omit the number with `sp-view` and `sp-resume`. They prefer the current binding, otherwise they search unarchived tasks in the checkout. A single match proceeds immediately. With multiple matches, select the actual task number. **Use `sp-list` just to browse.**

### Choose which chats to show

Select the command, then pick a scope. No extra arguments are needed. If the client has no clickable options, reply with the menu number. **Unarchived** and **Archived** are separate lists. An unarchived chat may still be running.

The list shows each main chat in this client and checkout, its title, whether it has a checkpoint and its number if available. The agent checks the chat ID and local file, marking uncertain matches for review. Without access to the client list, only locally tracked tasks can be shown.

Only `sp-list` offers **Recycled**. These checkpoints already exist. Find them by title and recycling date after the original chats have been deleted.

### Example of resuming by number

`[1]` → `[1-1]` → `[1-2]` are three chats for task 1. They share the latest `progress.md`.

- In each new chat, keep saying **`Resume 1`**. `Resume 2` looks for a different task. To switch tasks, open another chat.
- `Resume 1-1` also reads the latest checkpoint for task 1. For an older version, check [`history/`](#key-facts-and-history).
- Resuming the same task in a bound chat keeps its number. Without a native chat ID, keep the full session number. Repeated resumes can allocate extra suffixes.
- Codex [archives older chats](#automatic-archiving-on-resume-in-codex) by default. Say `Resume 1 and keep older chats open` to skip archiving this time.

### Which chats are tracked

A verified new main chat gets a checkpoint even for a question or casual chat. Tracked chats save before each final reply. Installation, updates, restarts and compaction leave older chats untracked.

**To view progress only**, use `sp-view` or `sp-list`. Asking for a read-only code review may still save a checkpoint. Say “Do not keep a record of this chat” to opt out. Unverified identities, damaged bindings or a ban on writes prevent enrollment.

[Back to contents](#contents)

## Supported features

Both clients support [shortcuts](#shortcuts), automatic enrollment, per-turn saves, resume by number or title, archiving and recovery. For cross-client handoffs, use the same checkout and storage. See [package.json](../package.json) for the version.

| Feature | Codex | Antigravity |
| --- | :---: | :---: |
| Match native chat IDs to local tasks | ✅ | ✅ |
| Rename local tasks and retain decisions and previous versions | ✅ | ✅ |
| Review new public messages and check for missed saves | ✅ | ✅ |
| Share numbers across checkouts with separate task data | ✅ | ✅ |
| Sync and verify the current chat title | ✅ | [With the native conversation service](#rename-a-chat-and-sync-progress) |
| Capture in bulk and sync selected titles | ✅ | [Title sync needs the native conversation service](#capture-all-sessions) |
| Read tool inputs, results and diffs on demand | ✅ | ❌ |
| Prompt the agent to reload progress after compaction | ✅ | ❌ |
| Automatically archive older chats for the same task after resuming in a new chat | ✅ | ❌ |
| Recycle after confirmed deletion of all linked chats | ✅ | ❌ |
| Renumber tasks and sync chat titles | ✅ | ❌ |

### Client requirements

- **Codex Desktop** with `read_thread` and `set_thread_title` can verify, review and rename the current chat without sandbox write access to `.codex`. A missing rename tool or a failed readback leaves the checkpoint intact.
- **Codex CLI and other environments** may lack those tools. Script-based review, title sync, bulk capture, renumbering and deletion checks need the local [App Server](https://learn.chatgpt.com/docs/app-server) to access the same user profile. Checkpoint storage must be writable.
- **Antigravity** needs a trusted [SessionStart](https://antigravity.google/docs/hooks/), a readable local index and logs. App 2.38.0+ and CLI 1.5.22+ supply the root conversation ID. The script checks the main chat and identifies App, CLI or IDE from the standard log, full log or artifact directory. Conflicting sources halt enrollment. If the index is temporarily unavailable, retry with the same ID.
- **Without a native ID**, explicitly capture or resume and keep the full number returned. Automatic history matching and bulk capture are unavailable.

[Back to contents](#contents)

## Managing chats

### Capture current session

Say `capture current session` in the original chat. The agent reviews available history and records decisions, evidence, open items and gaps. First capture prefixes the original title with the number. Supply a short sanitized title if the original looks sensitive. Matching titles never merge chats.

### Rename a chat and sync progress

In a tracked chat, give `sp-rename` a new name on one line, up to 80 characters. It updates the shared task name and tries to sync this chat’s title. The number, task folder and other chat titles stay unchanged.

- **Codex** imports sidebar edits on the next successful sync. Keep the number prefix. To adopt the sidebar title immediately, ask `$sp-rename` to use it.
- **Antigravity** does not import later sidebar edits automatically. Use `/sp-rename New name` to update both. To change only the CLI chat title, press `F2` in the [`/resume` picker](https://antigravity.google/docs/cli/commands/resume/).

**When does Antigravity use `--sync-title`?** Only to retry a single chat. Enrollment, initial capture, resume and explicit renaming already call `ConversationService` and verify the result. Initial sync preserves a custom title. Routine saves and viewing leave the sidebar alone.

`titlePending:true` means the checkpoint was saved but the title is unconfirmed. Verify the name and number, then say “Sync only this chat’s title” in the **original chat**. The agent uses `--ag SOURCE:UUID capture current session --sync-title` with the original hook identity. Only `titlePending:false` confirms a match. A retry can overwrite later sidebar edits and may need one-time approval. Avoid resuming again or sharing tokens.

#### Optional Antigravity CLI number display

For a global installation with Node.js on PATH, merge the following Windows example into `~/.gemini/antigravity-cli/settings.json`. Already have a custom [statusLine](https://antigravity.google/docs/cli/statusline/)? Keep it and forward the same input from your existing script.

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"%USERPROFILE%\\.agents\\skills\\session-progress\\scripts\\progress.mjs\" ag-status",
    "stack_with_default": true
  }
}
```

On macOS and Linux use `node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" ag-status`. The command also works for a [terminal window title](https://antigravity.google/docs/cli/title/). It prints the bound CLI number and title, leaves untracked chats blank and never renames chats.

### Automatic archiving on resume in Codex

With Session Progress installed in local Codex, the agent reads the checkpoint, completes any pending fact review and verifies the new chat's title. It **archives eligible older chats before starting the follow-up work in your message**. Only the newest continuation can do this, and only for the same task in the same checkout.

Suppose you start with task `[1]` and open three new chats in succession.

| Send in a new chat | New number | What happens to older chats |
| --- | --- | --- |
| `Resume 1` | `[1-1]` | The agent checks `[1]` |
| `Resume 1 and keep older chats open` | `[1-2]` | Skips archiving this time. Archived chats stay archived |
| `Resume 1 and investigate the export failure` | `[1-3]` | The agent checks `[1]`, `[1-1]` and `[1-2]` before investigating the export |

**Still see an older chat in the sidebar?** Only verified idle chats with their latest turn saved qualify. Chats stay open if they are active, have a [pending save](#deferred-saves-in-codex) or have an unknown status. Archived and deleted chats are skipped. The agent checks again the next time you resume in a new chat. Repeating `Resume 1` in the current chat does not repeat the archive operation.

Archiving preserves chat numbers and checkpoints. You can restore older chats in the client. The agent still reviews and saves the new turn before replying. If the checkpoint or title could not be verified during handoff, the first verified save or completed fact review can still trigger archiving. An archive failure leaves the continuation intact. Installing, updating or viewing progress does not trigger archiving.

On Desktop the agent checks candidates, calls `set_thread_archived` and verifies the result. On other local Codex clients, if `resume` returns `confirmResume:true`, the agent reads the checkpoint and runs `confirm-resume --rev LATEST_REV`. The script option to skip archiving once is `resume 1 --no-archive`. See the [archive procedure](../skills/session-progress/references/session-management.md#续接后自动归档).

### Archiving, restoring and deleting chats

**Archiving keeps the number. Recycling releases it.** All continuations of a task count together.

| Linked chats | Location | How to find it |
| --- | --- | --- |
| At least one unarchived | `active/` | `Resume 1` |
| All remaining chats archived | `archive/` | Choose Archived in `sp-list`, then view or resume by number |
| Codex confirms all chats deleted | `recycle/` | `sp-view recycle` to inspect, `sp-resume recycle` in a new chat to recover |
| Uncertain state and no known unarchived chat | Unchanged | Wait for the next check |

Select recycled records by **title and recycling time**. Another task may already use the old number. Recovery assigns a new number and keeps checkpoints, history and evidence. It cannot restore deleted chats. Recycled folders remain until you remove them. Only remove individual folders you no longer need. Keep the `.sessions/` index.

Status checks read metadata only. Codex requires trusted hooks, missing files in both unarchived and archived storage and repeated App Server confirmation to infer deletion. [Closing the client](https://learn.chatgpt.com/docs/hooks#sessionend) only triggers a check. Antigravity checks its index after a reviewed save or bulk capture. A missing record leaves deletion unconfirmed. The watcher exits after about 30 idle minutes.

### Capture all sessions

**Select `sp-capture-all` in any current main chat, including an existing one.** The current chat is excluded. Its number, title and progress stay unchanged. Both clients must be able to verify the chat’s identity. Antigravity uses the trusted hook ID for that chat.

1. **Choose a scope.** Pick Unarchived or Archived. The preview lists only that group, with titles, checkpoint status, numbers and eligibility. Only idle, unbound main chats without checkpoints can be selected. Chats with unknown archive status are skipped.
2. **Select and confirm.** A binding uses the native chat ID. A numbered title alone proves nothing. Exclude older tasks with no native ID manually. Preview creates no checkpoints. Only confirmed chats are read, up to five at a time. Subagents, busy chats, pending approvals, uncertain states and changed chats are skipped.
3. **Check totals.** Review saved, skipped and failed counts. Temporarily unarchiving a Codex chat for renaming needs separate consent. `title-pending` means the checkpoint was saved. If you see `archive-pending`, stop and verify archive state. After the batch finishes, you can preview again in the same chat.

**Antigravity** shows which titles will get a `[number]` prefix. After confirmation, the agent saves each checkpoint, syncs the title and reads it back. Archived chats stay archived. For local capture only, use `/sp-capture-all capture only, keep titles`. If the service is unavailable or readback fails, say “Retry only the pending titles” in the same batch chat.

The first preview uses a fixed list of 20 chats per page. The agent records your selection with `--confirm`. The script requires confirmation before it reads history, saves checkpoints or retries titles. For an older preview without a complete list, confirm individual entries or start a new preview.

After an interruption, say “Continue the previous batch” in the same chat. The agent uses `--status` to check saved, skipped, failed and remaining counts and resume unfinished items. Batch records in `.scratch/session-progress-batches/` exclude message bodies. A new chat requires fresh confirmation.

The Antigravity script uses `--sync-titles` for bulk title sync and `--retry-title KEY` to retry a pending title. See the [bulk workflow](../skills/session-progress/references/capture-all.md).

### Renumber sessions

Local Codex only. Say `renumber sessions`. Before confirming, check the old and new numbers, titles, removed entries and next ID. **An archived or unlisted chat may still exist.**

- Supply a deletion cutoff only after confirming that every main chat and continuation through that number has been deleted. For instance, after confirming deletion through 350, `[351]` and `[351-1]` may become `[1]` and `[1-1]`. Use the new numbers afterward.
- Only the current checkout changes. Numbers used by other checkouts stay reserved. Tasks with some chats remaining stay in use. An unverifiable identity or title stops the operation. The script sends no messages and deletes no chats.
- Confirm a fresh preview if the previous one expired. If rollback is incomplete, check backups and the manifest in `.scratch/progress/.renumber/`. See [renumbering steps](../skills/session-progress/references/session-management.md#重新编号会话) for command options.

[Back to contents](#contents)

## Checkpoints and history

### Key facts and history

`progress.md` keeps current status, next steps and decisions that still apply. When the record grows, the agent checks for redundant facts. Replacements and closures require reasons. Previous text and change notes go into `history/`.

After a cleanup, the script compares keys and the agent checks meaning and restores omissions. `reviewPending:true` means the [review](../skills/session-progress/references/checkpoints.md#精简后复核) is unfinished. An interrupted review continues in the same chat or a resumed one. Routine reviews are silent. The agent reports missing history or conflicts.

When writing progress or batch state, the script can recover a lock left by a local process that has exited. It keeps locks held by running or unidentified processes to prevent concurrent writes.

### Recovery after compaction

After compaction, Codex prompts the agent to reload the checkpoint and review pending messages in the original checkout. The agent resumes quietly and reports gaps in history or failed saves. In Antigravity, ask the agent to “Reread the checkpoint and check for missing decisions.”

### Deferred saves in Codex

Codex still saves progress before replying. If `Stop` cannot confirm a save or finds a pending review, it displays a [`systemMessage`](https://learn.chatgpt.com/docs/hooks#common-output-fields) without starting another request. For an eligible missed save it records just the latest turn ID (`pendingTurn`) in the original chat's local index. It never copies the conversation into the marker.

On your next ordinary message in **the original chat**, [`UserPromptSubmit`](https://learn.chatgpt.com/docs/hooks#userpromptsubmit) reminds the agent to review and save missed progress. This works after a restart. Progress views, no-record requests and bulk operations skip recovery. Only a successful save covering the marked turn clears it. Using `resume 1` in a different chat leaves the original marker intact.

Review the new `prompt-hook` after upgrading. If the transcript is missing, the request cannot be verified, the index is busy or the hook is disabled, the reminder may be unavailable. Send `$sp-capture` in the original chat to recover manually.

Codex compares the [turn ID](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/thread_data.rs) [UUIDv7 timestamp](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7) with the save time and queries App Server for older formats. It skips verified progress views and no-record requests. If the current public request is unavailable, a warning may still appear. Antigravity can request one follow-up for a missed save or pending review when a tracked main chat finishes normally and becomes idle. Neither client's `Stop` hook writes summaries.

### Incremental history review

The first review starts at the earliest available entry. Each chat tracks its own position. Switching methods may replay records. **If pages are missing, save verified facts and keep the previous position.**

| Method | Scope | Save option after complete review |
| --- | --- | --- |
| Codex Desktop `read_thread` | Public messages. Reread the last turn in full to catch late messages | `--app-turn THREAD_ID/TURN_ID` |
| Codex App Server | Public messages and tool references, with inputs, outputs and diffs on demand | `--through TOKEN` |
| Antigravity with a native ID | Public user and assistant messages from logs | `--through TOKEN` |

To reduce repeated reads, the script returns up to 32,000 UTF-16 code units per page for a single chat. Requests for multiple chats or tool details use a limit of 8,000 per entry. If a tool clips the output, repeat the original `--history` or `--read` command with `--small-page` to read a shorter page from the same position.

Never combine the two save options. If the recorded history changes, verify the chat before using `--from-start` for script review. Missing or truncated content may be unrecoverable. Reviewed material enters the model context. Redaction is limited, so keep secrets, raw chats and private attachments out of checkpoints.

[Back to contents](#contents)

## Terminal commands

**Run setup in the extracted package and progress commands in your project root.** Examples use the global installation. For a project install, replace `$HOME/.agents/` with the project’s `.agents/` directory.

### Inspect a session

```sh
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" list
node "$HOME/.agents/skills/session-progress/scripts/progress.mjs" read 1
```

In the original chat, check the binding with `capture current session`. An ordinary terminal may lack a native ID and cannot claim that chat. For paginated script review, see the [history instructions](../skills/session-progress/SKILL.md#增量回查).

### When node is missing from the terminal

Choose your platform and replace the final `list` with the desired subcommand.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME/.agents/skills/session-progress/scripts/run.ps1" progress list
```

```sh
sh "$HOME/.agents/skills/session-progress/scripts/run.sh" progress list
```

### Save a prepared summary from the terminal

Prefer `sp-capture`. For manual saves, prepare a UTF-8 `checkpoint.json` using the [checkpoint example](../skills/session-progress/references/checkpoints.md). These PowerShell commands only check the binding.

```powershell
$sp = "$HOME/.agents/skills/session-progress/scripts/progress.mjs"
node $sp capture current session
```

| State | Append to `capture current session` |
| --- | --- |
| Explicit first capture with `session: null` | `--title "Export investigation" --patch` |
| Already numbered, including immediately after `start` or `resume` | `--rev LATEST_REV --patch` |
| No native ID, full number verified in this chat | Add `--session FULL_NUMBER` to reads and saves. Include the latest `--rev` when saving |

**This example writes the first checkpoint in the original Codex chat.** Run it in the same terminal only after checking for `session: null`. With an existing binding use the latest `--rev` as shown above. If the revision changed, reread and merge first.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
if ($env:CODEX_THREAD_ID -and $sp) {
    Get-Content -LiteralPath ./checkpoint.json -Raw -Encoding utf8 -ErrorAction Stop |
        node $sp capture current session --title "Export investigation" --patch
} else {
    throw 'Run the binding check above in the original Codex chat first'
}
```

Bash accepts `--patch < checkpoint.json`. Sync the title separately using the [client workflow](../skills/session-progress/SKILL.md#修改会话名称).

### Run without installing

From the project root use the absolute path to the extracted script to run `list`, `read`, `resume` or `capture current session`. With the package in `D:\workspace\skills-main`, run this from `D:\workspace\my-project` to inspect task 1 in shared storage under its parent.

```powershell
node "D:\workspace\skills-main\skills\session-progress\scripts\progress.mjs" read 1 --hub ..
```

Keep the same `--hub` on later calls. Omit it for default storage. Standalone commands leave automatic saving disabled.

[Back to contents](#contents)

## Upgrading from an earlier version

Run the **new package’s installer**. On Windows double-click `update.cmd`, or drag the original project folder onto it for an immediate project update. For shared parent installations, update once there. Unsure which scope you used? Check the [install record](#what-the-installer-changes).

Preview terminal updates first. If node is unavailable, replace `node install.mjs` with the [Windows](#windows-powershell-installation) or [macOS / Linux](#macos-and-linux-shell-installation) launcher and its `install` argument, keeping the scope and remaining flags.

```sh
node install.mjs --global --update --dry-run
```

For a project, replace `--global` with `--project "D:\workspace\my-project"`. You can also add `--update` to the [GitHub command](#install-directly-from-github). Check versions, scope and affected files, then remove `--dry-run`. Updates retain checkpoints, numbers, shared settings, activation time and hook preferences. Review trust again if commands change.

- **Different files at the same version, local edits or a downgrade.** Stop and check the installation path and package source. Leave the manifest and digest intact. Early previews are identified by their fingerprints.
- **Changing scope.** Back up all progress and note `--hub` and `--child`. Use the original installer to remove the old scope. Install with the new one and restore shared settings. Existing data stays in place.
- **External manager.** For [skills CLI](https://github.com/vercel-labs/skills) installations use `npx skills update session-progress`. If project rules were enabled, run `node .agents/skills/session-progress/scripts/install.mjs . --update` from the project root.
- **Interrupted update.** The installer attempts rollback. Check originals against `changes.json` in the reported backup folder before retrying. Let the status check finish migrating legacy recycled records before renumbering.

[Back to contents](#contents)

## Local data and removal

### Where checkpoints live

Storage defaults to `.scratch/progress/` in the project, or under the selected shared parent. Back up the whole directory, **including the `.sessions/` index**. The checkpoint is `checkout/active/number-original-title/progress.md`. A task folder may also contain `history/`, `evidence/full-session-number/`, `reports/` and `scripts/`. Archiving and recycling move the whole folder. Data stays local. Keep it out of version control.

### What the installer changes

`~` is your home directory. Project paths are relative to the project root.

| Content | Global | Project |
| --- | --- | --- |
| Skill and shared shortcuts | `~/.agents/skills/` | `.agents/skills/` |
| Codex-only `sp-renumber` | `~/.codex/skills/` | `.codex/skills/` |
| [Codex instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) | `~/.codex/AGENTS.md`, preferring a nonempty `AGENTS.override.md` | `AGENTS.md` and an existing active `AGENTS.override.md` |
| [Antigravity rules](https://antigravity.google/docs/rules/) | `~/.gemini/config/AGENTS.md` | Shared project `AGENTS.md` |
| Codex hooks | `~/.codex/hooks.json` or adjacent `config.toml` | `.codex/hooks.json` or adjacent `config.toml` |
| Antigravity hooks | `~/.gemini/config/hooks.json` | `.agents/hooks.json` |
| Install record and backups | `~/.agents/session-progress/install.json` and adjacent `backups/` | `.agents/session-progress.json` and `.scratch/session-progress-installer/` |

### Uninstall

Preview the original scope first. For a single project replace `--global` with `--project "ORIGINAL_PROJECT_ROOT"`. After checking, remove `--dry-run`. Uninstall removes managed entries, commands and hooks while retaining checkpoints and backups.

```sh
node install.mjs --global --uninstall --dry-run
```

For legacy `--enable` entries, first run `node install.mjs --disable "D:\workspace\my-project"`. For externally managed projects, deactivate the entry with `node .agents/skills/session-progress/scripts/install.mjs . --uninstall` before removing it with the original manager.

## Development

Run `node --test test/workflow.test.mjs` from the repository root. See the [CI workflow](../.github/workflows/test.yml). Isolated tests cannot verify live client or model behavior. Report your OS, Node.js and client versions and sanitized steps. Keep checkpoints and private logs local.

[Back to contents](#contents)
