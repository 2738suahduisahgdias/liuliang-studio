# 刘量 Studio · 动效设计师 / 锁稿配画面

提供定稿、本人原声和在册素材。录音单需 Python 3.10 及以上和 NumPy，时间轴分析另需 FFmpeg 与 FFprobe。

[独立下载](https://github.com/2738suahduisahgdias/liuliang-studio/releases/download/studio-skills-20261228/liuliang-text-to-video.zip) · [官网岗位页](https://llmseeding.cn/studio/employees/#liuliang-text-to-video) · [技能说明](SKILL.md)

## 安装

把下面这句话发给支持 Agent Skills 的客户端。

> 请从 https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills/liuliang-text-to-video 安装 liuliang-text-to-video，核对 SKILL.md 和依赖，让我知道新会话如何调用。

也可解压 ZIP，把含有 SKILL.md 的 `liuliang-text-to-video` 文件夹放入技能目录。Codex 可使用 `~/.agents/skills/`，Windows 对应 `%USERPROFILE%\.agents\skills\`。如果已有同名目录，先备份再更新。安装后新建会话。

## 调用示例

> $liuliang-text-to-video 保持定稿原文和自然停顿，逐句匹配在册画面。输出横版导演表，列出镜头动作、素材编号、声音落点与缺失素材。

将定稿保存为 UTF-8 文本。在技能目录的 Python 虚拟环境中运行以下命令，输出目录使用新名称。

```sh
python -m pip install numpy
python scripts/plan.py --script 定稿.txt --out 录音单
```

生成实声时间轴时按 [本地操作说明](references/local.md) 准备逐句录音或原声和字幕。草稿画面处理需另执行 `python -m pip install -r requirements.txt`，准备中文字体，并把 ffmpeg 和 ffprobe 加入 PATH。`scripts/effects.json` 只包含索引元数据。用 `LIULIANG_LIBRARY_ROOT`、`LIULIANG_SFX_ROOT` 分别指定匹配的 library 和 local-previews 目录，默认位于 `~/.liuliang/` 下。

## 接入视频制作

单独安装即可使用上述策划或准备功能。实际选材另需 [liuliang-library](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills/liuliang-library) 和自己的素材索引（`LIULIANG_LIBRARY_INDEX`）。音效检索可通过 `LIULIANG_MOTION_SFX_ROOT` 指向 motion-sfx，默认为 `~/.liuliang/motion-sfx`。

正式出片另需刘量视频制作统一入口及配套环境。配置完成后，`~/.codex/liuliang-video-entry` 保存该入口 studio.py 的完整文件路径，用 `python scripts/produce_sources.py --entry` 核对。仓库根目录的工作台启动器与视频制作入口功能不同。按项目授权使用视听工具和在线服务，核验后经统一入口放行。独立 ZIP 不含视频制作环境、媒体文件、字体或服务凭据。

## 许可

本技能源码采用 [MIT](LICENSE)。引用资料、外部素材和第三方服务按各自许可使用。
