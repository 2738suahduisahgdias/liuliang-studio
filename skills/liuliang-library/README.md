# 刘量全库统一检索（liuliang-library）

面向视频与图文制作技能的统一素材检索入口，基于 `library-index.json`（`schemaVersion: 1`）稳定数据契约与 `apps/yx` 只读 API，支持在线查询与离线索引自动回退。

## 安装

将整个 `liuliang-library` 文件夹复制到支持 `SKILL.md` 的客户端技能目录，保留目录结构（例如 `~/.agents/skills/liuliang-library/`）。本技能脚本仅使用 Python 3 标准库，零第三方依赖。

## 命令行用法

```sh
# 关键词检索（自动优先请求本地工作台 API，不可达时回退离线索引）
python3 scripts/search_library.py --q 拉焦 --json

# 按分类筛选（支持英文与中文分类名）
python3 scripts/search_library.py --category styles --limit 10
python3 scripts/search_library.py --category 视觉风格 --json

# 按来源筛选
python3 scripts/search_library.py --source liuliang-visual-recipe --json

# 只看带视频预览的条目
python3 scripts/search_library.py --has-video --limit 20 --json

# 按精确 ID 获取完整资产包（含完整提示词、色板、相对资源路径与许可）
python3 scripts/search_library.py --id recipe-rack --json

# 显式指定离线索引路径
python3 scripts/search_library.py --index ../../apps/yx/library-index.json --limit 5 --json
```

## 环境变量

- `LIULIANG_LIBRARY_URL`：本地工作台地址，默认 `http://127.0.0.1:8765`（请求超时 1.5 秒）。
- `LIULIANG_LIBRARY_INDEX`：离线回退索引路径；未指定 `--index` 时依次查找该变量、仓库内 `apps/yx/.local/web/library-index.json` 与 `apps/yx/library-index.json`。

本目录采用 [MIT 许可证](LICENSE)。不含私人素材、本机绝对路径或账号凭据。
