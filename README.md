# devilzrc/skills

[English](README.en.md)

本仓库收录面向本地 Codex 的 Skill，支持全局安装或只安装到一个项目。Antigravity 暂时支持部分功能，详见[客户端对照表](docs/session-progress.md#当前支持的功能)。

## 用 AI 安装全部 Skill

将下面的提示词发给能访问 GitHub 并执行本地命令的 Codex 或 Antigravity。

```text
请使用仓库自带的安装器，安装 https://github.com/devilzrc/skills 中的全部 Skill
```

只安装某个 Skill 时，复制[下表](#skill-目录)最后一列的提示词。两种方式都由安装器提示你选择全局安装或仅安装到当前项目。

## Skill 目录

| Skill | 概述 | 文档 | 源码 | AI 安装提示词 |
| --- | --- | --- | --- | --- |
| `session-progress` | 把关键决定、约束和下一步保存在本地，降低上下文压缩或换会话时遗漏信息的风险。新会话按任务号读取最新进度，按需查看证据。<br>服务端 [Prompt 缓存](https://developers.openai.com/api/docs/guides/prompt-caching)失效后，重新提交的长对话需要再次处理。只补充任务所需的上下文，可以减少这部分输入 Token 开销。 | [使用指南](docs/session-progress.md#目录)<br>[AI 提示词安装](docs/session-progress.md#用-ai-提示词安装)<br>[安装方式](docs/session-progress.md#安装)<br>[快捷命令](docs/session-progress.md#快捷命令) | [SKILL.md](skills/session-progress/SKILL.md) | `请使用自带的安装器，只安装 https://github.com/devilzrc/skills/tree/main/skills/session-progress` |
