# 分镜、选材与合成

下列命令在技能根目录运行。把 `P` 设成可写的新项目绝对路径。调度需要 Node 22 和本机刘量素材库，包装工具需要 C++17。合成用 FFmpeg、ffprobe、Python 3 与本机刘量制作。声音和可选的刘量审片用带 NumPy 的解释器。可用 `--help` 查看各脚本参数。

## 导演时间线

已有刘量导演台的 `brief.json` 可直接传给 `--in`，保留执行单，离线可读。已有 `project.json` 也可导入，使用当前目录解释项目并保留原选材。新片写 `plan.json`。下面是一个两镜示例，帧段左闭右开，内容、光线和落点按实际商品更改。

```json
{
  "title":"纸盒样片",
  "goal":"让观众看清压纹从侧光中浮现",
  "tone":"克制，纸面反光柔和",
  "ratio":"16:9",
  "fps":24,
  "shots":[
    {"frames":48,"line":"掠过盒面细纹","camera":"近摄环绕，斜侧光","sound":"纸面轻擦","foley":[{"type":"rub","frame":12}]},
    {"frames":72,"line":"展示包装全貌并读清品名","camera":"拉远，正面停稳","sound":"尾音收住","foley":[]}
  ]
}
```

每镜可补 title、action、purpose、method（导演方法 ID）、cut、check。支持 16:9、9:16、1:1 和 24、25、30、50、60 fps。以总帧数除以帧率得到时长。物声帧号是全片绝对帧，首帧为 0。

```sh
node scripts/director.mjs --in "$P/plan.json" --out "$P/desk"
```

脚本使用本机目录下的 `tools/auto-brief.mjs`。若移动了素材库，指定 `--gallery /受信任的本地项目目录` 或环境变量 `LIULIANG_GALLERY`。不要把来自网页的路径交给代码加载器。素材盘离线时用 `--standalone` 从新片计划生成独立时间线，并明确未运行选材。目录卡数量见输出的 catalogSize，浏览器在线扩展目录不在离线统计内。

`desk/timeline.json` 是制作时钟。完整新片另存 `project.json` 和 `brief.json`，供后续修改与复盘。分镜导出不启动在线任务。逐镜读取 refs 的 title、direction、auto.reason 和 rights。实际采用后写 `used.json`，外层键为镜号，内层键为该镜真实参考 ID，值为如何实现和落点，例如 `{"1":{"lieflat-lens-05":"0–40 帧向正面环绕，标签到中央后减速"}}`。未采用项不要填。物料另存来源清单。

## 交接与出片

按每镜 frames 生成 `clips/01.mp4`、`clips/02.mp4` 等。交接使用无声、同分辨率、同恒定帧率、方形像素的实剪镜头，事先统一 SDR 色彩和方向。保留帧内运动与接缝。需要叠化时在单镜制作阶段算好重叠和余量。原片有声先保全音轨，混入完整声音，另交无声镜头。也可直接验已有母版。

```sh
~/.local/share/uv/tools/rea-video/bin/python -B scripts/score.py --timeline "$P/desk/timeline.json" --style airy --out "$P/mix.wav"
python3 -B scripts/finish.py --timeline "$P/desk/timeline.json" --clips "$P/clips" --audio "$P/mix.wav" --usage "$P/used.json" --out "$P/cut-01" --scan
```

`--usage` 可省，未填的一律标为待确认。明确无声时用 `--silent` 替代 `--audio`。已有完成版时用 `--master /路径/成片.mp4` 取代 `--clips` 和 `--audio`，只读核验。镜头帧数、画幅、音轨和时长有误时先修对应输入，使用新输出目录。合成输出 ad.mp4、check.json、usage.json，`--scan` 另生成首中尾抽帧图 frames-*.jpg 和对应帧号 frames.json（每页从左到右，最多四行，重复帧号合并），以及 qc/初检.json、qc/审片单.html 和复核模板。不要把自动报告当作独立看听结论。

需要正式复核单时，按刘量审片依据实看实听把复核模板另存为意见，保留 scan_id，再运行该技能的 `scripts/review.sh report`。交付新目录里的媒体和相对链接，避免移动单独的报告文件。若用户要求放回本机导演台，用该项目现行的归档接口，另建版本，先确认帧号、选材、音轨和审片记录一致。喜纯原归档脚本带有固定片名、镜数和媒体清单，不能直接用于新产品。

## 从导演台制作多镜头广告

导演台的「生成并制作」先按一句话创建分镜和逐镜选材，再把正在编辑的方案交给本技能。先生成分镜再手动制作时，可在「刘量产品广告」处选择平面正标。图片留在本机，文字分镜交给已登录的 Codex。自动流程不联网采购素材。没有核对过的产品稿时按概念包装验收。

本机编排入口为素材库下的 production/commercial_job.py。它用 director.mjs 导入执行单，调用 scene_writer.py 的 art_direction 根据本次产品、分镜、参考和摄影意图生成 art.json，将每镜的动作比例 beat 转为时间线上的拟音帧。score.py 和 commercial.py 分别读取同一时间线，finish.py 核对镜头与声音后合成。回放页保留手法参考和实际参数的匹配记录。

```sh
python3 -I -B scripts/commercial.py --timeline "$P/timeline.json" --spec "$P/art.json" --out "$P/clips" --size 1920x1080
```

在 macOS 使用 clang++、CoreText 和 FFmpeg。可加 --label 指向单张 PNG、JPEG、WebP 正标。每次选择新目录。需要独立制作时按下列结构提供参数。

- 商品用 brand、name、english、tagline 传文案。shape 选 jar 或 box，aspect 取高宽比。body、cap、ink、background、accent 用六位十六进制颜色。
- material 选 coffee、tea、fruit、pearl、gold、flower、particle、silk、seed、rock、bubble、paper 或 light。material、atmosphere、texture、impact 四种镜头可在 shots 中用 material 指定当镜材质，缺省时沿用全片设定，包装镜始终沿用同一包装。motif 选 fluid、powder、crystal、silk、light 或 grain。配乐 style 选 silk、airy 或 pulse。
- shots 数量和顺序与时间线一致。kind 从 reveal、macro、material、atmosphere、hero、detail、orbit、final、top、array、texture、impact 选择。motion 从 push、pull、slide、orbit、focus、steady、fall、rise、slow 选择。startAngle 与 endAngle 以度为单位，建议 ±55 度以内。beat 是动作落点占本镜的比例，text 是可选短字。final 自动设计落版。拟音 foley 须先按落点写入时间线，再调用 score.py。

可复用的是选材、帧时钟、程序化灯光、罐盒建模、镜头运动、声音及核验。粒子提供视觉意象，不能证明内容物的真实质地或性能。实物形状、标签准确性、法定说明、材质可信度和授权仍须逐项确认。异形产品与开合、溶解、倒出等实际操作要补充专门镜头。
