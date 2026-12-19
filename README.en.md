# devilzrc/skills

[简体中文](README.md)

Skills for local Codex. Install for your user account or for one project. Antigravity support is partial. See the [client comparison](docs/session-progress.en.md#supported-features).

## Install all skills with AI

Send this prompt to Codex or Antigravity with GitHub access and permission to run local commands.

```text
Use the repository’s installer to install all skills from https://github.com/devilzrc/skills
```

For a single skill, copy the prompt in the last column of the [directory](#skill-directory). In either case, the installer asks whether to install for your user account or just the current project.

## Skill directory

| Skill | Overview | Documentation | Source | AI installation prompt |
| --- | --- | --- | --- | --- |
| `session-progress` | Saves decisions, constraints and next steps locally so they’re easier to recover after compaction or a change of chat. Resume by task number and open supporting evidence as needed.<br>When the server’s [prompt cache](https://developers.openai.com/api/docs/guides/prompt-caching) expires, resubmitting a long conversation requires processing it again. Loading only the context you need can reduce input token costs. | [User guide](docs/session-progress.en.md#contents)<br>[AI prompts](docs/session-progress.en.md#install-with-an-ai-prompt)<br>[Install](docs/session-progress.en.md#installation)<br>[Shortcuts](docs/session-progress.en.md#shortcuts) | [SKILL.md](skills/session-progress/SKILL.md) | `Use the skill’s installer to install only https://github.com/devilzrc/skills/tree/main/skills/session-progress` |
