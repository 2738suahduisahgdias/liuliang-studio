# 刘量 · AI 视频剪辑交付预检技能（旧版）

## 安装

将整个 `video-edit-review` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/video-edit-review/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$video-edit-review` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 执行预检

Node.js 18 以上，无需额外包。运行 `node scripts/run.cjs 字幕.srt` 获取初检 JSON。可选参数见[输入说明](references/inputs.md)。已移除私有项目指令和真实姓名。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
