# 刘量电影制作

## 安装

将整个 `liuliang-film` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/liuliang-film/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$liuliang-film` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 预演与检查

需要 Python 3.10 以上、FFmpeg 和 ffprobe。运行 `python3 scripts/shot.py --help` 查看预演入口。运行 `python3 scripts/check_cut.py 成片.mp4 --require-audio` 检查音轨和解码。如需检索「刘量 · 导演与动效素材库」，用 `YINGXU_ROOT` 或 `--root` 指向自备的 `webapp` 目录。默认查看当前目录及其 `webapp` 子目录。未附素材库。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
