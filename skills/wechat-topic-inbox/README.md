# 刘量 · AI 微信 Claw 选题接收与归档技能

## 安装

将整个 `wechat-topic-inbox` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/wechat-topic-inbox/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$wechat-topic-inbox` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 保存和去重

使用 Python 3.10 以上。先征得消息持有人同意，在有权限的个人工作目录指定专用 SQLite 文件的绝对路径。可用环境变量 TOPIC_INBOX_DB 设置该路径。配置后，本地模式优先，不联网。运行 `python3 scripts/wechat_inbox_bridge.py - < 消息.json`，JSON 包含真实 msgid、message_type、text，可附 original_url 和 received_at。接收的数据来自已获授权的上游插件或用户导出的文件，技能本身不会登录微信。

本地新增记录返回 saved，重复 msgid 返回 duplicate，记录进入 topic_inbox 表的“待分类”栏。文件含有真实内容，应存放在私有目录，不要提交给代码仓库。

## 可选接入既有客户端

未设置 TOPIC_INBOX_DB 时，保留原桥接接口。需要兼容的本地选题服务，使用 CONTENT_AGENT_WECHAT_TOKEN、CONTENT_AGENT_WECHAT_SENDER_ID 和 CONTENT_AGENT_WECHAT_ENDPOINT 环境变量，凭据只在本机配置。接收地址仅限本机 HTTP 的 /api/topics/wechat/messages，禁止代理或重定向。新用户建议先用本地模式。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
