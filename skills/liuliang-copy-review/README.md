# 刘量 Studio · 文案审核员 / 文案审核

提供待审原稿、受众和发布场景。纯文本审核可直接使用，无需安装视频工具。

[独立下载](https://github.com/2738suahduisahgdias/liuliang-studio/releases/download/studio-skills-20261228/liuliang-copy-review.zip) · [官网岗位页](https://llmseeding.cn/studio/employees/#liuliang-copy-review) · [技能说明](SKILL.md)

## 安装

把下面这句话发给支持 Agent Skills 的客户端。

> 请从 https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills/liuliang-copy-review 安装 liuliang-copy-review，核对 SKILL.md 和依赖，让我知道新会话如何调用。

也可解压 ZIP，把含有 SKILL.md 的 `liuliang-copy-review` 文件夹放入技能目录。Codex 可使用 `~/.agents/skills/`，Windows 对应 `%USERPROFILE%\.agents\skills\`。如果已有同名目录，先备份再更新。安装后新建会话。

## 调用示例

> $liuliang-copy-review 请分开评估情绪钩子、反常识故事和具体指令，逐项引用原句，给出类型优先级、原稿等级和修改建议，保留原稿。

把原稿贴到新会话，或附上可读取的文件。Agent 按 [分级参考](references/checks.md) 和各类型正反例完成审核。只做审稿时，不需要运行附带的视频检查工具。

## 许可

本技能源码采用 [MIT](LICENSE)。引用资料、外部素材和第三方服务按各自许可使用。
