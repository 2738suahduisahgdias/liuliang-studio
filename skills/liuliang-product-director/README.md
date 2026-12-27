# 刘量 Studio · 产品导演 / 产品卖点与分镜设计

提供品牌、型号和实物图。离线分镜工具使用 Python 3.10 及以上。联网调研另需 Pillow 和已登录的 Codex CLI。

[独立下载](https://github.com/2738suahduisahgdias/liuliang-studio/releases/download/studio-skills-20261228/liuliang-product-director.zip) · [官网岗位页](https://llmseeding.cn/studio/employees/#liuliang-product-director) · [技能说明](SKILL.md)

## 安装

把下面这句话发给支持 Agent Skills 的客户端。

> 请从 https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills/liuliang-product-director 安装 liuliang-product-director，核对 SKILL.md 和依赖，让我知道新会话如何调用。

也可解压 ZIP，把含有 SKILL.md 的 `liuliang-product-director` 文件夹放入技能目录。Codex 可使用 `~/.agents/skills/`，Windows 对应 `%USERPROFILE%\.agents\skills\`。如果已有同名目录，先备份再更新。安装后新建会话。

## 调用示例

> $liuliang-product-director 依据这款茶壶的实物图和我提供的规格，设计 30 秒产品分镜。写出每镜的动作、机位、光线与卖点依据，把看不清的结构列为待核实项。

在技能目录运行以下命令，用本地规则生成家电演示的场景模板。可用 `--help` 查看全部品类和模式。

```sh
python scripts/product_director.py "展示产品的操作过程" --category appliance --scene product
```

如需联网核对品牌和型号，先在所用 Python 虚拟环境执行 `python -m pip install -r requirements.txt`，确认 `codex` 在 PATH 中且已登录。运行 `python scripts/research.py "品牌 完整型号"` 时会联网查询公开资料，向模型提交查询及候选商品图，并可能消耗账号额度。

## 接入视频制作

单独安装即可使用上述策划或准备功能。实际选材另需 [liuliang-library](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills/liuliang-library) 和自己的素材索引（`LIULIANG_LIBRARY_INDEX`）。音效检索可通过 `LIULIANG_MOTION_SFX_ROOT` 指向 motion-sfx，默认为 `~/.liuliang/motion-sfx`。

正式出片另需刘量视频制作统一入口及配套环境。配置完成后，`~/.codex/liuliang-video-entry` 保存该入口 studio.py 的完整文件路径，用 `python scripts/produce_sources.py --entry` 核对。仓库根目录的工作台启动器与视频制作入口功能不同。按项目授权使用视听工具和在线服务，核验后经统一入口放行。独立 ZIP 不含视频制作环境、媒体文件、字体或服务凭据。

## 许可

本技能源码采用 [MIT](LICENSE)。引用资料、外部素材和第三方服务按各自许可使用。
