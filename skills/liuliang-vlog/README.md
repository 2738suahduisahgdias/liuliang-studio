# 刘量 · AI 旅行 Vlog 剪辑技能

## 安装

将整个 `liuliang-vlog` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/liuliang-vlog/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$liuliang-vlog` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 胶片转场与攻略片尾

需要 Python 3.10 以上、FFmpeg（含 libx264）、ffprobe。先安装 `python3 -m pip install -r requirements.txt`。默认使用 macOS 系统字体，其他环境可把 `LIULIANG_FONT` 设为可用的中日韩字体文件完整路径。请确认字形与排版。

复制 [配置](references/guide.json) 到自己的项目并替换媒体路径，按[模板说明](references/template.md)执行 `python3 scripts/film.py --check 攻略.json`，再用 `python3 scripts/film.py 攻略.json 新片.mp4` 导出。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
