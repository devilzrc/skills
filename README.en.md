# devilzrc/skills

[简体中文](README.md)

Local skills for Codex and Antigravity. [Compare clients](docs/session-progress.en.md#supported-features) · [Install](docs/session-progress.en.md#installation) · [Upgrade](docs/session-progress.en.md#upgrading-from-an-earlier-version) · [Uninstall](docs/session-progress.en.md#uninstall)

## Install all skills with AI

Send this prompt to an agent that can access GitHub and run local commands. For a single skill, copy the last column of the [directory](#skill-directory).

```text
Use the repository’s installer to install all skills from https://github.com/devilzrc/skills
```

Choose the scope in the [installer menu](docs/session-progress.en.md#choose-an-installation-scope). Use the new installer to upgrade an existing copy.

## Skill directory

| Skill | Purpose | Guide | Source | AI installation prompt |
| --- | --- | --- | --- | --- |
| `session-progress` | Keep decisions, constraints and next steps locally across compaction and new chats. Resuming by task number and loading only relevant context can reduce repeated input costs when the [prompt cache](https://developers.openai.com/api/docs/guides/prompt-caching) expires. | [Guide](docs/session-progress.en.md#contents) · [Shortcuts](docs/session-progress.en.md#shortcuts) · [Title sync](docs/session-progress.en.md#rename-a-chat-and-sync-progress) | [SKILL.md](skills/session-progress/SKILL.md) | `Use the skill’s installer to install only https://github.com/devilzrc/skills/tree/main/skills/session-progress` |
