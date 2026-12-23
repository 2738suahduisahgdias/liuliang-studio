# 分镜、选材与合成

下列命令在技能根目录运行。把 `P` 设成可写的新项目绝对路径。调度使用 Node.js 22。自动选材另需带有选材模块的完整版「刘量 · AI 导演与特效工作台」。包装工具需要 C++17。合成使用 FFmpeg、ffprobe 和 Python 3.10 以上。声音和可选的刘量审片用带 NumPy 的解释器。可用 `--help` 查看各脚本参数。

## 导演时间线

从「刘量 · AI 导演与特效工作台」导出的 `brief.json` 可直接传给 `--in`，兼容产品广告执行单和旧版电影制作原创执行单，不导入实录素材。已有 `project.json` 也可导入，通过指定的完整版素材库读取项目并保留原选材。新片写 `plan.json`。下面是一个两镜示例，帧段左闭右开，内容、光线和落点按实际商品更改。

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
node scripts/director.mjs --standalone --in "$P/plan.json" --out "$P/desk"
```

上面的独立模式只编排时间线。自动选材需要可信的完整版导演与动效素材库，在新输出目录运行上述命令并将 `--standalone` 换为 `--gallery "$GALLERY"`。也可去掉 `--standalone` 后设置环境变量 `LIULIANG_GALLERY`。脚本会执行该目录下的 `tools/auto-brief.mjs`，只能使用自己核验过的模块。导入已冻结的 `brief.json` 无需额外目录。目录卡数量见输出的 catalogSize，浏览器在线扩展目录不在离线统计内。

`desk/timeline.json` 是制作时钟。完整新片另存 `project.json` 和 `brief.json`，供后续修改与复盘。分镜导出不启动在线任务。逐镜读取 refs 的 title、direction、auto.reason 和 rights。实际采用后写 `used.json`，外层键为镜号，内层键为该镜真实参考 ID，值为如何实现和落点，例如 `{"1":{"lieflat-lens-05":"0–40 帧向正面环绕，标签到中央后减速"}}`。未采用项不要填。物料另存来源清单。

## 交接与出片

按每镜 frames 生成 `clips/01.mp4`、`clips/02.mp4` 等。交接使用无声、同分辨率、同恒定帧率、方形像素的实剪镜头，事先统一 SDR 色彩和方向。保留帧内运动与接缝。需要叠化时在单镜制作阶段算好重叠和余量。原片有声先保全音轨，混入完整声音，另交无声镜头。也可直接验已有母版。

```sh
python3 -B scripts/score.py --timeline "$P/desk/timeline.json" --style airy --out "$P/mix.wav"
python3 -B scripts/finish.py --timeline "$P/desk/timeline.json" --clips "$P/clips" --audio "$P/mix.wav" --usage "$P/used.json" --out "$P/cut-01"
```

`--usage` 可省，未填的一律标为待确认。明确无声时用 `--silent` 替代 `--audio`。已有完成版时用 `--master "$P/成片.mp4"` 取代 `--clips` 和 `--audio`，只读核验。镜头帧数、画幅、音轨和时长有误时先修对应输入，使用新输出目录。合成输出 ad.mp4、check.json、usage.json，安装刘量审片后可加 `--scan`，另生成首中尾抽帧图 frames-*.jpg 和对应帧号 frames.json（每页从左到右，最多四行，重复帧号合并），以及 qc/初检.json、qc/审片单.html 和复核模板。不要把自动报告当作独立看听结论。

需要正式复核单时，按刘量审片依据实看实听把复核模板另存为意见，保留 scan_id，再运行该技能的 `scripts/review.sh report`。交付新目录里的媒体和相对链接，避免移动单独的报告文件。若用户要求放回本机的导演与动效素材库，用该项目现行的归档接口，另建版本，先确认帧号、选材、音轨和审片记录一致。本机审片报告可能包含文件位置，外发前请单独清理。
