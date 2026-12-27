# 刘量 Studio · 视频导演 / 样片拍法分析

选择品牌、产品、剧情、旅行或口播拍法，提供新主题、目标时长和可用素材。本地分镜脚本仅需 Python 3.10 及以上。

[独立下载](https://github.com/2738suahduisahgdias/liuliang-studio/releases/download/studio-skills-20261228/liuliang-reel.zip) · [官网岗位页](https://llmseeding.cn/studio/employees/#liuliang-reel) · [技能说明](SKILL.md)

## 安装

把下面这句话发给支持 Agent Skills 的客户端。

> 请从 https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills/liuliang-reel 安装 liuliang-reel，核对 SKILL.md 和依赖，让我知道新会话如何调用。

也可解压 ZIP，把含有 SKILL.md 的 `liuliang-reel` 文件夹放入技能目录。Codex 可使用 `~/.agents/skills/`，Windows 对应 `%USERPROFILE%\.agents\skills\`。如果已有同名目录，先备份再更新。安装后新建会话。

## 调用示例

> $liuliang-reel 用产品演示的拍法，为这把茶壶编排 30 秒横版分镜，依次展示握持、开盖和出水。按镜头列动作、景别、声音和剪点。

在技能目录运行以下命令，按目标片长重排镜头和节奏。内置五组拍法的文字分析与规则，未附样片视频。

```sh
python scripts/reel_adapter.py product --seconds 30
```

`product` 可换为 `brand`、`story`、`travel`、`talk`。时长支持 5 至 120 秒。任意新参考片需要先由具备视听能力的 Agent 分析。

## 接入视频制作

单独安装即可使用上述策划或准备功能。实际选材另需 [liuliang-library](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills/liuliang-library) 和自己的素材索引（`LIULIANG_LIBRARY_INDEX`）。音效检索可通过 `LIULIANG_MOTION_SFX_ROOT` 指向 motion-sfx，默认为 `~/.liuliang/motion-sfx`。

正式出片另需刘量视频制作统一入口及配套环境。配置完成后，`~/.codex/liuliang-video-entry` 保存该入口 studio.py 的完整文件路径，用 `python scripts/produce_sources.py --entry` 核对。仓库根目录的工作台启动器与视频制作入口功能不同。按项目授权使用视听工具和在线服务，核验后经统一入口放行。独立 ZIP 不含视频制作环境、媒体文件、字体或服务凭据。

## 许可

本技能源码采用 [MIT](LICENSE)。引用资料、外部素材和第三方服务按各自许可使用。
