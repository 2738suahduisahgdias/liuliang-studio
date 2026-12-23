# 刘量 · AI 视频独立审片与返修复审技能

## 安装

将整个 `liuliang-review` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/liuliang-review/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$liuliang-review` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 生成本地审片报告

需要 Python 3.10 以上、NumPy、FFmpeg 6 以上和 ffprobe。安装 `python3 -m pip install numpy` 后，运行 `python3 scripts/review.py scan 成片.mp4 --out 新审片目录`。字幕预检另需 Node.js 18 以上。报告会引用本机输入文件，请勿直接外传。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
