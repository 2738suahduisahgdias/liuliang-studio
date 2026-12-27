# 刘量 · AI 视频创作技能库

[Mac 和 Windows 完整包](https://github.com/2738suahduisahgdias/liuliang-studio/releases/download/studio-av-20261228/liuliang-full.zip) · [单独下载技能库](https://github.com/2738suahduisahgdias/liuliang-studio/releases/download/studio-av-20261228/liuliang-cutskills.zip)

启动 Studio 后，在「刘量 · AI 视频创作技能库」可选择文案审核、产品导演、样片拍法分析和锁稿配画面。点击「编写任务」复制调用示例，用「下载技能包」导出独立 ZIP。也可直接从解压目录的 `skills` 文件夹将对应子目录复制到 Agent 的技能目录。首次使用按各目录 README.md 配置依赖，正式视频制作另需统一制作入口和授权素材。

这套本地剪辑技能库读取本仓库 `skills` 下的剪辑技能，按口播、旅行、纪实、电影、产品广告和审片任务选用。每个条目都可以看操作方法、查看原始 SKILL.md、编写任务并导出完整技能包。时间线图为剪辑思路示意。AI 执行和视频渲染由安装了相应技能的客户端负责。

网页技能目录使用 Python 3.10 或更新版本，无需第三方依赖。在仓库根目录运行 `python3 -B apps/skills/start.py --open`，浏览器会打开 [本机技能库](http://127.0.0.1:17867/)。也可以先运行仓库根目录下的 `studio.py`，在本机页面中选择「刘量 · AI 视频创作技能库」并点击启动。按 Ctrl+C 关闭。

网页下载功能只读取 manifest.json 中记录的技能与文件，核对校验值后提供下载。请保留完整仓库目录结构。离线使用时先解压对应 ZIP，将包含 SKILL.md 的文件夹放入 `~/.agents/skills/`，按该技能的说明准备依赖并开始新会话。

[产品广告](../../skills/liuliang-product-ad/) 支持独立分镜、三维包装、配乐与拟音、成片核验。自动选材需另备兼容的完整版「刘量 · AI 导演与特效工作台」，审片扩展需单独安装刘量审片。

## 在命令行验收跨工具成片

Breeze、即梦、LibTV、OpenMotion 或自有技能生成成片后，在仓库根目录运行同一条命令。验收只处理指定文件，不会启动网页或控制上游软件。来源名仅用于标注。只有经过此入口的交付才受检查，第三方软件自身的导出行为保持原样。

### 准备原件和独立音轨

本机需有 `ffmpeg`、`ffprobe` 和已登录且可调用 Video Understanding 的 Codex CLI。在本机技能库的「成片验收」页复制工程清单结构，保存为 `project.json`。请使用自己核对过的工程，避免他人提供的路径指向未经授权的文件。

- `genre`、`goal`、`script` 分别写片型、观众应能看懂的结果和实际脚本。每个 `sources` 条目用 `path` 指向本机原件绝对路径，用 `start`、`seconds` 和 `at` 标出原片入点、片段时长及成片位置。时间单位为秒。`intent` 写这个镜头要证明什么。
- `tracks` 提供实际使用、与成片等长对齐的 `voice` 干声、`music` 音乐、`ambience` 现场声、`sfx` 音效。删除未用的轨道。只有混音时先回工程导出分轨，不能把混音重复填入各轨。仅限未经混音的单段原声直剪，可将 `singleTake` 设为 `true`，在 `tracks.original` 提供原片 `path`、`start` 和 `seconds`。明确制作全无声作品时用 `tracks: {}` 和 `--silent-requested`，程序仍会检查是否真的无音轨。
- `cuts` 按秒列出所有实际剪口。`events` 填入关键动作时间。`regions` 用归一化的 `[左, 上, 宽, 高]` 标出字幕、嘴型、产品标识和分屏区域。未剪切或没有额外动作落点时对应时间列表可为空。

### 运行独立审片和复验

首次审片会将制作目标、指定原片区间、独立音轨、成片及所选返修版的视听代理交给模型，可能消耗额度。只有在已获准本次外传和处理后才能运行以下命令。文件名请换成真实路径。交付文件、返修片分别使用新路径，保持原件扩展名，父目录须已存在。

```sh
python3 -B apps/skills/start.py --review "成片.mp4" --project "project.json" --out "本版验收" --deliver "交付.mp4" --from-tool "即梦" --authorize-proxy
```

先独立盲审，再对照工程目标检查原片、各轨与混音、局部画面和长段衔接。需要允许自动返修时另加 `--repair-to "修订版.mp4"`。最多一轮，比较修订前后并复审，只有通过复核的版本才能交付。缺原片或分轨、工具不可用、文件换版、剪口不符或复审未通过时，请先补录或修订。进入六项审片后，在验收目录查看 `six/result.json`。请将记录保留在本机。

已有该版本的完整六项记录时，仅在本机复验，不上传，也不会重新返修。指向实际通过的文件，使用同一验收目录和新的交付位置。可重复指定 `--cut` 与证据中的剪口核对。早期单次审片记录不能作为六项验收证明。

```sh
python3 -B apps/skills/start.py --review "修订版.mp4" --out "本版验收" --deliver "复验通过.mp4" --verify-only
```

视听验收不替代发布授权。


技能库应用采用 [AGPL-3.0-only](../../LICENSE)，技能本身的文件采用各自附带的 MIT 许可。
