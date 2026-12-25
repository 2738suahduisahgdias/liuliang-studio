---
name: liuliang-library
description: 刘量全库统一检索技能。凡涉及选择视觉风格、动效设计、转场、视频特效、运镜光影、音效、工程模板或导演方法时调用。通过统一契约（library-index.json 与只读 API）查库并返回真实在册 ID、提示词、色板与相对资源路径。
---

# 刘量全库统一检索

## 触发时机

凡在视频制作、分镜设计、口播剪辑、产品广告、旅行 Vlog 或图文创作中，需要选择或核对以下任一在册资源时，先调用本技能：

- 视觉风格（`styles`）
- 动效设计（`motion`）
- 视频特效与转场（`effects`）
- 运镜光影（`camera-light`）
- 音效（`sounds`）
- 工程模板（`engineering`）
- 导演方法（`methods`）

## 调用规范

1. **必须实查，禁止凭记忆编造**：
   - 统一运行 `python3 scripts/search_library.py` 检索候选，并用 `--id <item_id> --json` 拉取选中条目的完整资产包。全量索引路径由 `LIULIANG_LIBRARY_INDEX` 或 `--index` 指定；未设置时回退到仓库基线索引（仅含开源工作台内置条目）。
   - 只引用脚本实际返回的在册 `id`、`prompt`、`palette`、`mediaPath`、`previewUrl`、`posterUrl` 与 `license`。
   - 禁止凭记忆编造素材编号、虚构来源名称或手写本机绝对路径。
2. **视觉风格完整透传**：
   - 选用 `styles`（视觉风格）条目交给下游画面/视频/图文制作时，必须连同**完整提示词（含禁止项与动态建议）+ 色板（`palette`）+ 参考图相对路径（`mediaPath` / `posterUrl`）**一并传递，不得只传风格名称。
3. **双模式自动切换**：
   - 脚本默认优先请求 `LIULIANG_LIBRARY_URL`（默认 `http://127.0.0.1:8765`）的只读检索接口（超时 1.5 秒）。
   - 若本机工作台未启动或不可达，脚本自动回退读取本地 `library-index.json`（顺序：`--index` > `LIULIANG_LIBRARY_INDEX` > `apps/yx/.local/web/library-index.json` > `apps/yx/library-index.json`）。
4. **缺口如实报告**：
   - 若检索无命中，放宽关键词或切换分类重查；仍无匹配项时如实说明缺口，禁止用旧成片或未登记素材冒充在册条目。

## 全库索引与选材调用

- 开源工作台构建时自动导出 `apps/yx/library-index.json`（基线）与 `apps/yx/.local/web/library-index.json`（含本机导入素材）；本机工作台可用 `LIULIANG_LIBRARY_INDEX` 指向其全量索引，构建时自动刷新。
- 选材环节调用本技能的视频制作技能：
  - 刘量视频导演（`liuliang-video-direction`）
  - 刘量电影制作（`liuliang-film`）
  - 刘量产品广告（`liuliang-product-ad`）
  - 刘量口播剪辑（`liuliang-koubo-edit`）
  - 刘量旅行 Vlog（`liuliang-vlog`）
- 选材必须先跑本技能检索，逐镜记录真实在册 `id`，不得凭记忆编造。

## 常用检索命令

```sh
# 关键词与分类检索
python3 scripts/search_library.py --category styles --q 纸面 --json
python3 scripts/search_library.py --category 运镜光影 --limit 10 --json

# 按来源或视频预览筛选
python3 scripts/search_library.py --source video-shotcraft --has-video --json

# 精确获取单条完整资产包
python3 scripts/search_library.py --id recipe-rack --json

# 指定本机全量索引
LIULIANG_LIBRARY_INDEX=/path/to/library-index.json python3 scripts/search_library.py --limit 5 --json
```
