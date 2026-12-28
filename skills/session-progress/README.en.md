# Session Progress

[All skills](../../README.en.md) · [简体中文](README.md) · [User guide](../../docs/session-progress.en.md#contents) · [Skill source](SKILL.md)

## Features

Session Progress saves **key task details** in a local `progress.md` file so they remain available after context compaction or a switch to a new chat.

- Record **decisions and reasons**, including why you chose one approach and ruled out others.
- Keep **constraints and corrections** such as “Investigate the cause and wait for my approval before editing code.”
- Separate **verified results from open questions** and keep references to the relevant tests or logs.

When a key fact changes, you can [review its previous wording and the reason for the change](../../docs/session-progress.en.md#key-facts-and-history).

To **resume by task number**, send `Resume 1` in a new chat in the same project. The agent reads the latest checkpoint for task 1 before continuing. Loading only the context you need can also reduce repeated input costs when the [prompt cache](https://developers.openai.com/api/docs/guides/prompt-caching) expires.

Once the new Codex chat reads the checkpoint and verifies its title, it [automatically archives](../../docs/session-progress.en.md#automatic-archiving-on-resume-in-codex) older idle chats for the same task before starting follow-up work. Their latest turns must be saved. To keep them open this time, say `Resume 1 and keep older chats open`.

## Install Session Progress only

Send this prompt to an agent that can access GitHub and run local commands.

```text
Install only session-progress.
Use the skill’s installer.
https://github.com/devilzrc/skills
```

For manual installation, run this command from the repository’s `skills/session-progress/` directory.

```sh
node scripts/install.mjs
```

Choose a global or project installation in the [installer menu](../../docs/session-progress.en.md#choose-an-installation-scope). Copying the folder alone skips hooks and shortcuts. After installation, [check the setup and review the hooks](../../docs/session-progress.en.md#after-installation).

## Try it

Start a new main chat in your project. Say “Investigate why the export failed. Wait for my approval before editing code.” Note the task number.

Open another chat in the same project. Send `Resume 1. Have I authorized edits?` with the actual task number in place of `1`. The agent should recall that edits still need approval.

[Shortcuts](../../docs/session-progress.en.md#shortcuts) · [Compare clients](../../docs/session-progress.en.md#supported-features) · [Upgrade](../../docs/session-progress.en.md#upgrading-from-an-earlier-version) · [Uninstall](../../docs/session-progress.en.md#uninstall)
