# devilzrc/skills

[English](README.en.md)

面向 Codex 和 Antigravity 的本地 Skill。先看[功能对照](docs/session-progress.md#当前支持的功能)，或直接选择[安装](docs/session-progress.md#安装) · [更新](docs/session-progress.md#从旧版本升级) · [卸载](docs/session-progress.md#卸载)。

## 用 AI 安装全部 Skill

把下面这句话发给能访问 GitHub 和运行本地命令的助手。只装一项时，复制[目录](#skill-目录)最后一列。

```text
请使用仓库自带的安装器，安装 https://github.com/devilzrc/skills 中的全部 Skill
```

安装范围由你在[安装器菜单](docs/session-progress.md#选择安装范围)中选择。已有安装请使用新版安装器更新。

## Skill 目录

| Skill | 用途 | 使用指南 | 源码 | AI 安装提示词 |
| --- | --- | --- | --- | --- |
| `session-progress` | 本地保存决定、约束和待办，减少压缩或换会话时的遗漏。按任务号续接，按需加载上下文，可减少[提示词缓存](https://developers.openai.com/api/docs/guides/prompt-caching)失效后的重复输入开销。 | [指南](docs/session-progress.md#目录) · [快捷命令](docs/session-progress.md#快捷命令) · [标题同步](docs/session-progress.md#改名并同步进度) | [SKILL.md](skills/session-progress/SKILL.md) | `请使用自带的安装器，只安装 https://github.com/devilzrc/skills/tree/main/skills/session-progress` |
