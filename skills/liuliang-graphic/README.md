# 刘量 · AI 多平台图文创作与排版技能

## 安装

将整个 `liuliang-graphic` 文件夹复制到支持 SKILL.md 的客户端技能目录，保留目录结构。以 Codex 为例，可放到 `~/.agents/skills/liuliang-graphic/`。如果已有同名技能，请先比较版本并备份。重新开启会话，输入 `$liuliang-graphic` 并描述任务。

工作流程和输入要求见 [SKILL.md](SKILL.md)。如有终端命令，从此目录执行。只处理自己有权使用的文件。

## 独立版范围

保留门店选题、分平台编辑与学习规则，直接复用运营后台的 compare、focus_topics、next_action 和指标计算函数。公开版从本地文件读入同周期报表，不包含个人账号、私有工作台、自动抓取、定时任务或发布接口。

## 复盘输入

使用 Python 3.10 以上运行 `python3 scripts/operate.py review 复盘.json`。文件为 UTF-8 JSON 数组，每项包含下列字段。

- `kind` 为 xhs、wxpic 或 wx，依次表示小红书、公众号贴图或长文。`issue` 为子题名称，`exclude` 为布尔值，可选。
- `windows` 为时间窗对象。`windows["168"]` 记录七天快照，`age` 表示发表后的小时数，取 168 至不足 192，`views` 表示阅读或观看，`collects` 为收藏，`shares` 为分享，`exposure` 为曝光，`ctr` 为官方点击率。缺快照时使用空对象，缺指标留空或 null，不用零替代。所有版本的率使用相同单位。
- 做成对试验时，同一平台同题的两条数据用相同的 `pair` 编号，组间不重用。`test` 为封面、工具页、末页或开篇，`variant` 为 A 或 B。各版本定义见 scripts/operate.py 中的 TESTS。
- 如有真实归因依据，`sevenDay` 可提供七天内的 `leads` 咨询数和 `orders` 成交数。

输出含配对统计、创意偏好、子题建议和下一轮动作。按[更新边界](references/learning.md)判断，不据此承诺获客结果。

本目录采用 [MIT 许可证](LICENSE)。不含用户素材或账号数据。第三方工具及其输出的使用条件请另行核对。
