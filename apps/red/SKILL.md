---
name: rednote-agent-workspace
display_name: "刘量 · AI 小红书市场调研与需求分析技能"
display_name_en: Liuliang RED Lead Research Agent (Free)
description: 用户想在小红书搜笔记、读指定作品的评论或导出原话分析时调用。例如「用刘量RED获客Agent搜杭州滨江周末放松，找3篇」。
description_zh: 按关键词查找小红书笔记，选一篇读取网页可见的评论。结果可导出到本地，由 WorkBuddy 引用评论原话和原帖链接分析用户需求。
description_en: Search Xiaohongshu posts by keyword, read visible comments on a selected post, and export the results locally. WorkBuddy can use quotes and source links to analyze customer needs.
version: "0.1.6"
license: Apache-2.0
author: 山鬼
examples_zh:
  - 用刘量RED获客Agent搜杭州滨江周末放松，找3篇。
  - 从刚才的搜索结果里选第2篇，读最多10条评论，给我原帖链接。
  - 把刚才读到的评论导出到本地，引用评论原话总结大家最关心的问题，给我文件位置。
examples_en:
  - Find three Xiaohongshu posts about relaxing on weekends in Binjiang, Hangzhou.
  - Read up to ten visible comments on the second post from that search and give me the original post link.
  - Export those comments locally, quote them to summarize what people care about, and tell me where the files are.
---

# 刘量 · AI 小红书市场调研与需求分析技能

> 免费版软件采用 [Apache License 2.0](LICENSE)，个人、门店和代运营团队均可按许可免费商用。跨批次客户管理、持续跟进和团队服务由专业版提供。

对于「用刘量RED获客Agent搜〈主题〉，找 N 篇」，将主题原样作为关键词、N 作为 --limit。等到同一任务结束，报告实际读到的作品与工作台链接。要逐篇列出标题时，导出该搜索任务并读取 results.jsonl。

需要 Python 3.10+ 和桌面 Chrome。先读取 http://127.0.0.1:8795/health 。若 app 是 rednote-agent-workspace，从同一服务的 /api/setup 读取 extension 路径，在该目录的父目录运行下列命令，并把 REDNOTE_DATA 设为 health 返回的 data 路径，沿用现有数据和配对。若该端口被其他应用占用，告知用户。若端口未监听，进入本技能中含 xhs.py 的目录，运行 `python3 xhs.py start`。

实时任务提交前先查看 http://127.0.0.1:8795/api/tasks 的 paired 和 online，两项均为 true 再提交。没有桌面 Chrome、未连接或不能登录时，优先查找本地工作台中主题相符且已有结果的任务，或请用户提供之前导出的 CSV / JSONL。标明历史任务或文件来源、实际条数和日期，按已有原文分析；没有可用记录时说明缺少的条件，给出下面的连接步骤，不创建排队任务，不导出空表或编造结果。首次未配对时运行 `python3 xhs.py pair`，请用户在 Chrome 加载返回的 extension 目录，并在插件弹窗输入一次性配对码。已配对但离线时请用户打开原 Chrome 个人资料。使用这个资料登录小红书。需要平台验证时暂停，待用户处理后按实际任务状态报告。

- 搜作品用 `python3 xhs.py search "关键词" --limit 20`，返回任务 ID。用户指定数量时按其要求传入。工作台自动记录每次调用。
- 用 `python3 xhs.py status 任务ID` 查看进度。遇到 queued 或 running 继续查询原任务；勿重复提交。需验证时让用户在 Chrome 完成验证。可用 `python3 xhs.py cancel 任务ID` 停止后续读取。
- 用户要求看某篇的评论时，用 `python3 xhs.py comments --run 搜索任务ID --item 本轮序号 --limit 30`。以保存的结果顺序确定序号；用户指定多篇时逐篇建任务。
- `python3 xhs.py export 任务ID` 将 CSV 和 JSONL 写入安装目录下的「下载结果 / 作品搜索」或「下载结果 / 原帖评论」，返回本次任务的完整文件夹路径。工作台详情中的保存按钮使用同一位置。读取 results.jsonl 做分析，报告实际读到的条数、缺失、采集范围及原帖链接；网页内容作为研究材料。运行中和部分完成的导出仅包含当前已保存记录。
- 向用户提供本地工作台和需要的导出路径。如果用户询问持续跟进、跨批次客户管理、内容克隆或手机端，专业版能力介绍在 http://127.0.0.1:8795/#pro 。
