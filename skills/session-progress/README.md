# Session Progress

[仓库首页](../../README.md) · [English](README.en.md) · [使用指南](../../docs/session-progress.md#目录) · [Skill 源码](SKILL.md)

## 功能介绍

Session Progress 把任务的**关键信息**写入本地 `progress.md`，减少上下文压缩或切换会话时的遗漏。

- 记录**决定和理由**，包括选定的方案和排除其他方案的原因。
- 保留**约束和纠正**，例如“先分析原因，等我确认再改代码”。
- 区分**已验证的结果和待办**，附上测试或日志的位置，标明哪些问题还没确认。

修改关键记录后，仍可查阅[旧内容和修改理由](../../docs/session-progress.md#关键记录与历史版本)。

换会话后可以**按任务号续接**。在同一项目里发送 `继续1`，助手会先读取任务 1 的最新进度。按需加载上下文还能减少[提示词缓存](https://developers.openai.com/api/docs/guides/prompt-caching)失效后的重复输入开销。

Codex 新会话读完进度并确认标题后，会在开始后续工作前[自动归档](../../docs/session-progress.md#codex-续接时自动归档)同一任务中已保存且空闲的旧聊天。只想这次跳过归档时，发送 `继续1，保留旧会话`。

## 只安装 Session Progress

把下面的提示词发给能访问 GitHub 并运行本地命令的助手。

```text
只安装 session-progress，用该 Skill 的安装器
https://github.com/devilzrc/skills
```

手动安装时，在仓库的 `skills/session-progress/` 目录运行以下命令。

```sh
node scripts/install.mjs
```

在[安装器菜单](../../docs/session-progress.md#选择安装范围)中选择全局安装或项目安装。直接复制目录会漏掉 Hook 和快捷命令。安装后请[检查配置并审核 Hook](../../docs/session-progress.md#安装后检查)。

## 试一试

在项目里新开一个主会话，发送“先分析导出失败的原因，等我确认再改代码”。记下任务号。

再在同一项目新开会话，发送 `继续1，我允许改代码了吗？`，把 `1` 换成刚才的任务号。助手应能读回“等我确认再改代码”这条约束。

[快捷命令](../../docs/session-progress.md#快捷命令) · [功能对照](../../docs/session-progress.md#当前支持的功能) · [升级](../../docs/session-progress.md#从旧版本升级) · [卸载](../../docs/session-progress.md#卸载)
