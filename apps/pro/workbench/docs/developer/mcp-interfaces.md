# MCP 与执行接口

## 连接本机服务

在 MCP 客户端选择 stdio。命令填写 Python 3 可执行文件，参数填写专业版源码根目录中 `radar_mcp.py` 的绝对路径。连接后调用 `tools/list` 查看当前可用工具。

通过 `tools/call` 查询某个字段的参数示例：

```json
{"name":"describe_data","arguments":{"section":"comment","field":"comment_region"}}
```

调用 `describe_interfaces` 可读取完整目录或按 group 筛选。这个服务提供字段与接口说明。浏览器执行任务、内部桥接和专用下载工具的可用范围见下表，标为“设计待实现”的接口仅供规划。

## 当前 MCP（2）

| 接口 | 用途 | 输入 | 返回 | 开放状态 | 实现位置 |
| --- | --- | --- | --- | --- | --- |
| `describe_data` | 查询字段目录 | section 可省略，或选 search / note / comment / author；field 可选，用字段原名精确查找 | 分组、查看入口、字段名、中文名称、来源、采集入口、缺失表现 | 已实现 | radar_mcp.py · 本机 stdio，只读说明 |
| `describe_interfaces` | 查看接口清单 | group 可省略；可选组见 tools/list 返回的枚举 | 接口名称、入参、返回、工作台对应能力、开放状态 | 已实现 | radar_mcp.py · 本机 stdio，只读说明 |

## 本地查询（4）

| 接口 | 用途 | 输入 | 返回 | 开放状态 | 实现位置 |
| --- | --- | --- | --- | --- | --- |
| `list_batches` | 查找搜索或采集批次 | kind、关键词、时间、cursor | 批次 ID、条件、时间、实际篇数、采集状态、下一页 | 设计待实现 | 搜索归档、采集批次 |
| `find_notes` | 查作品及原始快照 | run_id 或 batch_id、关键词、scope、cursor | 作品 ID、原帖、快照或详情、字段来源和时间、下一页 | 设计待实现 | work_archive.read；按范围分页 |
| `find_comments` | 查评论及来源 | batch_id、note_id、作者 ID、关键词、cursor | 评论 ID、原文、附件引用、原帖、覆盖情况、下一页 | 设计待实现 | 本地 comments 与 entity_sources |
| `get_author` | 读本地用户档案 | 稳定用户 ID；历史分页 cursor | 角色、公开资料、属地来源和时间、本地发帖与评论 | 设计待实现 | 本地 authors 与来源关联 |

## 执行任务（11）

| 接口 | 用途 | 输入 | 返回 | 开放状态 | 实现位置 |
| --- | --- | --- | --- | --- | --- |
| `start_search` | 后台搜索作品 | keyword、limit、sort、note_type、publish_time、author_region；推荐词需关联父搜索 | job_id；按任务读取增量和最终作品 | 设计待实现 | search · /api/job；只搜作品 |
| `queue_collection` | 加入待采集 | note_url、comment_limit、来源搜索 ID | 待采集 job_id；在开始本轮后分配批次 | 设计待实现 | collect · /api/job；只加入待采集 |
| `clone_note` | 读取克隆原件 | note_id | 克隆任务或文档 ID、读取状态、素材结果 | 设计待实现 | collect（detail_only）· /api/clone-start；视频按现有路径交本地下载 |
| `read_author` | 读取作者公开资料 | user_ids；优先复用已核验的本地资料 | 实际入队数及对应任务 | 设计待实现 | author · /api/authors-fill |
| `complete_metrics` | 补全作品互动数 | note_ids，固定赞、评、藏 | 本地已命中作品与后台 job_id，逐篇读取结果 | 设计待实现 | note-count · /api/note-counts |
| `sync_account` | 同步网页登录账号 | 已配对工作台 | job_id、账号核验状态 | 设计待实现 | account · /api/account-sync |
| `request_comment_reply` | 请求审核公开回复 | 原评论 ID、账号、草稿 ID、最终正文 | 工作台审核入口；人工确认后可查任务与回执 | 设计待实现 | reply · /api/draft-send 或 /api/approve；逐条确认 |
| `request_dm` | 请求审核私信 | 用户 ID、来源评论、账号、草稿 ID、最终正文 | 工作台审核入口；人工确认后可查任务与回执 | 设计待实现 | dm · /api/draft-send 或 /api/message-approve；逐条确认 |
| `prepare_creator` | 填写创作页 | 文档 ID、版本、账号、素材列表 | job_id、填稿核验结果；最后由用户点击发布 | 设计待实现 | prepare-creator · /api/prepare-creator |
| `request_publish` | 请求审核发布 | 文档 ID、版本、账号、最终标题正文及素材 | 工作台审核入口；人工确认后可查任务与回执 | 设计待实现 | publish · /api/publish-check、/api/publish-approve；逐条确认 |
| `collect_research_data` | 研究批次采集 | 已有作品 ID、评论上限、是否补作者主页 | 批次和任务 ID；按设置回写作品、评论、作者 | 设计待实现 | collect + 可选 author · /api/collection-foundation |

## 任务管理（6）

| 接口 | 用途 | 输入 | 返回 | 开放状态 | 实现位置 |
| --- | --- | --- | --- | --- | --- |
| `start_collection_batch` | 开始本轮采集 | 按当前待采集队列启动；评论上限在入队时指定 | 预计返回启动篇数及其对应批次；现有服务只返回 count | 设计待实现 | /api/collection-start · 实际启动所有 waiting 项，续采沿用原批次 |
| `get_task_status` | 查询进度或异常 | job_id | 排队、执行中、部分结果、暂停、需验证、失败或完成 | 设计待实现 | 本地 jobs、/api/revision |
| `get_task_result` | 回查采集结果或交付回执 | job_id、cursor | 记录 ID 和来源、覆盖或回执证据；待核实单列 | 设计待实现 | 本地 jobs、归档及 receipts |
| `control_task` | 暂停、恢复或停止任务 | job_id、操作 | 新状态、检查点、是否只能核验已有发送尝试 | 设计待实现 | /api/pause、/api/resume、/api/stop |
| `pause_collection` | 暂停采集队列 | 当前工作台 | 暂停正在执行和排队的评论采集，保留已有断点 | 设计待实现 | /api/collection-pause |
| `list_tasks` | 列出执行任务 | 任务类型、状态、批次、cursor | 匹配的任务摘要、范围与进度 | 设计待实现 | 工作台任务记录 |

## 本地 AI 与素材（7）

| 接口 | 用途 | 输入 | 返回 | 开放状态 | 实现位置 |
| --- | --- | --- | --- | --- | --- |
| `plan_search` | 理解搜索意图 | 任务原文 | 可编辑的搜索计划 | 设计待实现 | /api/plan |
| `analyze_comments` | 按目标分析一批评论 | 本地评论范围、本次目标 | 分析批次、进度、按该目标生成的结论与报告 | 设计待实现 | /api/purpose-create、purpose-step、purpose-report |
| `draft_reply` | 拟一条评论或私信 | 原评论、渠道、沟通目的、补充要求 | 可编辑文案与生成耗时 | 设计待实现 | /api/contact-generate |
| `batch_draft` | 批量拟稿与进度 | 本地评论 ID、渠道、目的 | 拟稿任务、逐条结果和停止状态 | 设计待实现 | /api/draft-batch、draft-progress、draft-batch-stop |
| `rewrite_clone` | 改写克隆图文 | 克隆文档、写作要求、文本引擎 | 标题与正文草稿 | 设计待实现 | /api/clone-text-preview、content-ai |
| `edit_clone_images` | 生成克隆配图 | 源素材和要求 | 图片生成任务与本地素材结果 | 设计待实现 | /api/clone-image-create、clone-image-retry、image-edit |
| `control_clone` | 停止或重试已有克隆 | 克隆任务 ID、操作 | 克隆进度、本地保存状态 | 设计待实现 | /api/clone-stop、clone-retry |

## 内部桥接（10）

| 接口 | 用途 | 输入 | 返回 | 开放状态 | 实现位置 |
| --- | --- | --- | --- | --- | --- |
| `pair` | 扩展配对 | 一次性配对码、扩展来源 | 该工作台的扩展凭据 | 扩展内部使用 | POST /bridge/pair |
| `status` | 检查执行器 | 版本、配对凭据 | 执行开关、并行读取和验证状态 | 扩展内部使用 | POST /bridge/status |
| `claim` | 领取任务 | 版本、并行读取能力 | 可执行任务及执行凭据，或无任务 | 扩展内部使用 | POST /bridge/claim |
| `heartbeat` | 执行心跳 | 任务 ID、执行凭据 | 任务状态和执行开关 | 扩展内部使用 | POST /bridge/heartbeat |
| `checkpoint` | 回传增量或断点 | 任务、执行凭据、本轮搜索结果、推荐词或评论快照等 | 已保存进度与断点 | 扩展内部使用 | POST /bridge/checkpoint |
| `author-cache` | 按稳定 ID 查缓存 | 任务、执行凭据、作者 ID | 可复用的作者记录或空 | 扩展内部使用 | POST /bridge/author-cache |
| `author-profile` | 提交核验后的主页资料 | 任务、执行凭据、与目标匹配的公开资料 | 更新后的作者记录 | 扩展内部使用 | POST /bridge/author-profile |
| `assets` | 读取本任务图片 | 填稿或发布任务、执行凭据 | 本任务锁定的素材列表及图片数据 | 扩展内部使用 | POST /bridge/assets |
| `permit-send` | 核验已审核操作的一次许可 | 任务、执行凭据、账号、目标和内容核验值 | 许可或拒绝；填稿任务无法取得发布许可 | 扩展内部使用 | POST /bridge/permit-send |
| `result` | 提交最终结果 | 任务、执行凭据、状态、按任务要求提供证据 | 持久化状态；发送结果可能待核实 | 扩展内部使用 | POST /bridge/result |

## 专用 MCP（1）

| 接口 | 用途 | 输入 | 返回 | 开放状态 | 实现位置 |
| --- | --- | --- | --- | --- | --- |
| `download` | 下载当前选定视频 | 空对象；地址与目录由克隆任务事先绑定 | 本地文件名或错误 | 仅克隆任务可用 | video_clone.py · Kimi 视频克隆专用 stdio |

[机器可读清单](radar-catalog.json) · [可采集数据字段字典](data-fields.md)
