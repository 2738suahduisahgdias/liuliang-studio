# 刘量 · AI 真人口播视频精剪技能

## 安装

将整个 `liuliang-koubo-edit` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/liuliang-koubo-edit/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$liuliang-koubo-edit` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 净剪与映射

准备 Python 3.10 以上、FFmpeg 和 ffprobe。运行 `python3 scripts/koubo.py --help` 查看命令。逐段声画比对还需 `python3 -m pip install numpy`。套用外部电影预演时，在相邻目录安装 `liuliang-film`，便于交接和复核。单独做净剪无需其他技能。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
