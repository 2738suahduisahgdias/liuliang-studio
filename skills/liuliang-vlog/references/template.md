# 胶片跳出、信息票与攻略收尾

在 Mac 上用 FFmpeg 和装有 numpy、opencv-python、Pillow 的 Python 3 运行 [film.py](../scripts/film.py)。输出 1440 × 1080、30 fps、AAC 立体声。需要其他比例时重排画布与字卡。使用系统冬青黑体、Avenir Next、Menlo。调用前核实字体，尤其注意中日文异体字。本工具离线工作，配置里的路径相对配置文件，输出路径相对启动目录。使用新文件名，错误中断的半成品不可当作交付。

```sh
python3 scripts/film.py /项目/攻略.json /项目/攻略样片.mp4
```

## 生成配置

从 [样例](guide.json) 复制到本期工程，再替换示意数据和媒体文件。无需把照片、姓名、配音、订单或预订资料存进技能。每次新片替换集数、标题、地域、语言、数据、图片、活动及音轨。无关分组移除。

- shots 按顺序给出 path、start 秒、frames 帧数，图片可用 JPG、PNG、WebP。视频按原显示方向解码后等比放大至覆盖，anchor 是两轴剩余可裁像素中从左、从上去掉的比例，范围 0 到 1。每镜稳定，不逐帧拉伸。可用原工程匹配的 lut 路径给 HLG 转色，不能混用不同机型的映射。先检查是否有纯黑 HEIC 转码。
- jumps 列出每次换段的开始帧。第一个入镜使用实拍，tiles 用本期不同镜头的 path、start 和 anchor，默认由 shots 提取。jump_frames 控制跳出总长。音效另用 audio 按过片和弹出落点添加，不得盖过对白。
- audio 中 path、start、at、duration、db、fade 分别是音源、入点秒、放入时间秒、长度秒、相对音量和淡入淡出秒数。duck 数组可写入 [成片开始秒,成片结束秒,负分贝] 给说话让位。音轨不足时先处理，不自动补对白。
- 要做正片段落，移除 guide。cards 每条提供 in、out、where、title、tag、info、pos。时间采用帧数，左闭右开。店铺 tag 用 Google 加分数，info 填电话。酒款可用 type 为 drink，tag 写度数，info 仅写核实的描述。font 可指定 jp 或 roman。captions 每项依次为起止帧及原文。避开人脸、瓶标和字幕。此模块只负责包装，完整对白继续按项目原时间线校准。
- 要做片尾，填写 episode、title 和 guide，每页连续覆盖时间线，分组边界加入 jumps。上半画面继续放有动作的相关镜头，window 指内层横窗垂直裁切比例。全景要保留主体时用 wide_box 和 wings 指定两张侧片在 tiles 中的零起始索引。每组可有多页，文字在同页切镜时固定。rows 每项依次为主信息、次信息、右侧短标；无标记时写空字符串。可选 mark 为 water 时设置 port 和 date，右边留给印章，不叠短标。footer 可以放评分日期。
- 10 秒示例是视觉预览。全量版按实际门店和酒款数量增加页面，每页现场实读一遍，音乐收尾自然、末帧能截图。发布版不要把未核实字段、示例占位和其他期资料带进去。

## 运行前检查

```sh
python3 -c "import cv2, numpy, PIL" && ffmpeg -version
python3 scripts/film.py --check /项目/攻略.json
```

请使用已安装三项依赖的解释器。去掉任一组时，重新排齐 shots 帧数、混音和 guide 前后界限。省略 index 及 jumps 时自动按每页开始帧推导。手填 index 时格式为 01 / 03。启用 wide_box 时显式指定两个有效 wings 索引。--check 校验帧段、素材路径和页面边界，不验证主观判断或实际音画。
