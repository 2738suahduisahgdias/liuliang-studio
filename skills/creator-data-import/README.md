# 刘量 · AI 自媒体账号后台数据导入与复盘技能

## 安装

将整个 `creator-data-import` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/creator-data-import/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$creator-data-import` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 报表解析

使用 Python 3.10 以上。CSV、XLSX 只需标准库，读取 XLS 需 `python3 -m pip install -r requirements.txt`。查看 `python3 scripts/read_export.py --help`。只读取选定文件，以 JSON 输出指标，无需原工作台。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
