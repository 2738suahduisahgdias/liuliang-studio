---
name: liuliang-3d-modeler
description: 刘量 Studio 的 AI 三维建模师。用户要求根据产品图或单张照片生成三维白模、混元 3D 图生模型、给 GLB 实物模型换材质、复用三维任务、制作产品静帧或交付可编辑 Blender 工程时使用。支持独立运行和刘量 · AI 导演与特效工作台的产品建模与材质渲染模块。
---

# AI 三维建模师

接收产品照片，交付可复用模型、材质渲染静帧和 Blender 工程。按产品外形、比例、颜色、反光和关键部件核对效果，说明单张照片无法确认的背面与尺寸。

## 选择执行方式

以本技能目录为工作目录，运行 `python3 scripts/model.py doctor`。读取 backend、missing、hasKey 和 keySource。直接使用本机 TokenHub CLI 中国站默认配置或环境变量 TOKENHUB_API_KEY，反馈时只显示来源和是否可用。

- 默认优先接入[刘量 · AI 导演与特效工作台](http://127.0.0.1:8765/library/director?view=hy3d)，任务会出现在工作台记录里。工作台服务关闭时自动独立运行。指定方式时把 `--backend studio` 或 `--backend standalone` 放在子命令前。
- 独立版使用 macOS、Windows 或 Linux、Python 3.10 及以上、Pillow、Blender 4.5 和单独安装在 `~/.agents/skills/lizi-pbr-skill` 或 `~/.codex/skills/lizi-pbr-skill` 的[栗子老师的材质 Skill 2.1](https://github.com/Dalizi2026/lizi-pbr-skill)。也可以通过 LL3D_PBR_DIR 指定第三方材质技能目录。用 LL_BLENDER 和 LL3D_PYTHON 指定程序路径。Windows 将命令中的 python3 换成 py -3.12。独立任务写入 `~/Documents/刘量 Studio/三维产品资产`，也可在子命令前加 `--output "/绝对路径"`，查询和复用时沿用同一目录。
- 只需本地渲染时，已有白模或旧任务优先。需要从照片新建白模时，说明照片将发送给腾讯混元，Flash 预计 10 积分、标准版预计 25 积分，以实际账单为准。按用户已授权的范围执行，授权不清楚时先确认上传与计费。

## 执行一个任务

按实际输入选择一条。替换示例路径与编号。照片为单张 JPG、PNG 或 WebP，每边 128 至 5000 像素，最大 6 MB。已有白模采用自包含的 GLB 2.0，最大 32 MB。

```sh
python3 scripts/model.py run "/路径/产品.jpg" --cloud flash
python3 scripts/model.py run "/路径/产品.jpg" --mesh "/路径/白模.glb" --finish ceramic
python3 scripts/model.py reuse 原任务编号 --finish clay --resolution 1280
python3 scripts/model.py status 原任务编号
python3 scripts/model.py wait 原任务编号
```

- 新建可选 `--cloud standard`。材质默认 auto，根据原图匹配。用户明确指定时用 clay 紫砂、ceramic 陶瓷、metal 金属、glass 玻璃、coat 亮漆、matte 哑光或 rubber 橡胶。可加 `--color '#963E27'`、`--size 200`（最长边毫米数，10 至 5000）和 `--resolution 768`（768、1280 或 1920）。默认尺寸是展示比例。单次按一种主材质处理。
- run 和 reuse 等待完成，先从标准错误记录本机 24 位任务编号。长任务保持进程运行。中断后先查 status，运行中用 wait，已存白模或腾讯任务号时用 reuse，原任务保留。提交结果不明时核对腾讯任务记录，避免重复扣费。
- 核实 state 为 done，检查 files 中实际存在的文件和 report.json 的 packed.status。打开 render.png 和原图对照，存在 open.png 时再检查开盖位置。说明偏差，给出任务编号、静帧预览、parts.glb、white.glb、scene.blend 和报告链接。可将模型与工程交给产品导演。展示材质成果时保留以下署名，商用前单独核实授权。

由「栗子老师的材质 Skill」生成 · 完全免费开源（https://github.com/Dalizi2026/lizi-pbr-skill | 抖音：是栗子老师呀），严禁倒卖。
