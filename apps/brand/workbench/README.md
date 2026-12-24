# 品牌雷达

统一的数据采集与运营工作台，默认地址 http://127.0.0.1:8794/ 。

2026-11-18：旧版通用报告已移除。品牌研究现围绕小红书帖子、评论和公开主页，提供数据明细、语境分析、两帖对比、按用户去重的安抚与KOC名单及重点帖子。

保留作品采集、作者库、评论库、草稿、执行队列与账号设置。原始数据与历史导出留在本机 data/ 和 exports/，不会打包到源码安装包。

启动：`python3 app.py`。基础服务使用 Python 标准库；采集扩展位于 extension/，需单独加载并配对。

保留的 AI 能力统一调用本机 Codex CLI。工作台不会自动登录。

检查：`python3 -m unittest test_model_backend test_image_backend test_first_run test_search_only test_executor test_collection_queue test_detail_only test_authors`。

构建：`python3 release_package.py`。


共用执行器 0.5.2：一个扩展分别连接8793获客雷达与8794品牌雷达，独立配对、串行轮询、结果按任务所属工作台回写。升级原扩展请保留加载目录后重新加载，不要先删除；只启用一份执行器。安装说明见 extension/安装说明.txt。


品牌研究数据 Demo：打开 `/?demo=research`，包含统计图表、筛选明细与CSV、核心发现、原文/摘要对照、两帖比较和沟通草稿。界面读取本机 `data/research-demo.json` 的固定快照，原评论、作者身份与来源保留；不混入其他品牌数据。生成流程为 `python3 research_demo_data.py`，仅使用 Codex CLI，逐字引用与来源校验失败时不发布结果。运行数据不进入源码包。

品牌研究 v2：固定分析快照含相关用户公开资料；地区（评论显示属地）/性别（公开主页）与议题/情绪交叉表支持下钻。`research_demo_data.py` 通过 Codex CLI 分批逐条分析、生成发现与名单并校订沟通文案，验证评论ID、正文引文、公开资料引文、用户归属和名单互斥后原子替换快照；保留上一版。生成中间结果仅存在本机 data/，可断点重跑。

拟回复沿用品牌研究证据抽屉，支持公开/私信分开编辑、语气及品牌背景、Codex CLI三稿候选、主动采用、撤销替换、本页编辑保留、复制与跳转分别操作。`/api/research-reply` 只返回文案，不创建发送任务或已联系状态。
