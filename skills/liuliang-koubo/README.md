# 刘量 · AI 真人口播脚本创作技能

## 安装

将整个 `liuliang-koubo` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/liuliang-koubo/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$liuliang-koubo` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 试读与校对

Python 3.10 以上，无其他依赖。用 `python3 scripts/koubo.py budget --seconds 60 --cps 4` 估算容量，用 `python3 scripts/koubo.py check 原稿.txt 字幕.srt` 核对文字。详见[实操说明](references/lesson.md)。公开版移除了私人形象设定、课程摘录和原始路径。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
