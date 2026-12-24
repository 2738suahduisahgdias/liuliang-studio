## Windows 与 Mac 双击启动

[下载发行包](https://github.com/2738suahduisahgdias/liuliang-studio/releases/tag/studio-workbenches-20261224) · [快速开始与适用范围](快速开始.md)

解压后 Windows x64 双击「启动 Studio.cmd」，Mac 双击「启动 Studio.command」。首次运行联网准备依赖。专业版与品牌洞察自有源码已开放，扩展由本人加载。以下为源码与手动启动说明。

# 刘量 Studio · 安装与使用

主仓库包含免费市场调研工具、发布技能与镜头设计技能的公开源码快照。完整工作台与配套扩展已纳入分发，账号和在线服务由使用者配置。

[主仓库技能目录](skills/)列出各项技能。[刘量发布](https://github.com/2738suahduisahgdias/liuliang-publish)独立维护。

## 在电脑上开始

下载 [完整仓库 ZIP](https://github.com/2738suahduisahgdias/liuliang-studio/archive/refs/heads/main.zip) 并解压，或者用 Git 下载。请保留 apps 和 skills 的相对位置。只需安装所选工具的依赖。

```sh
git clone https://github.com/2738suahduisahgdias/liuliang-studio.git
cd liuliang-studio
python3 -B studio.py
```

本机助手使用 Python 3.10 或更高版本的标准库。它会打开本机入口 `http://127.0.0.1:17866/`。

| 工具 | 公开的功能 | 安装与运行 |
| --- | --- | --- |
| [刘量 · AI 图文运营工作台](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/tw) | 一个选题写成小红书笔记、公众号贴图和长文。开源版支持校稿、排版、生成图卡与分平台打包。 | Python、Node.js 与 sharp。默认 17638 |
| [刘量 · AI 视频素材管理工作台](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/jx) | 按画面、对白或文案搜索旧素材，从旅行原片挑选镜头，导出带时间码的选片单。 | Windows x64 / macOS，同一套目录索引与选片工作台。默认 17864 |
| [刘量 · AI 导演与特效工作台](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/yx) | 把创意拆成分镜，预演运镜与光影，挑选特效和动效，导出拍摄执行单。 | 按分目录说明构建。默认 8765 |
| [刘量 · AI 视频剪辑工作台](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/edit) | 按分镜组接素材，精剪口播、保留原声，逐帧对比版本并标注修改时间码。 | Python、FFmpeg 和项目依赖。默认 8867 |
| [刘量 · AI 视频创作技能库](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/skills) | 根据口播、旅行、纪实或广告等片型挑选脚本、剪辑和审片技能，组合成制作任务。 | Python 标准库。默认 17867 |
| [刘量 · AI 账号采集与复盘插件](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/capture) | 从获授权的抖音、视频号、小红书和公众号后台导出作品及账号数据，交给 AI 对照同类作品复盘。 | 在 Chrome 扩展管理中加载 apps/capture。只使用有权访问的账号 |
| [刘量 · AI 品牌洞察工作台](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/brand) | 导入品牌与竞品的评论，比较讨论量、顾客顾虑和产品反馈，追溯原话找选题。 | Python 标准库。默认 8794 |
| [刘量 · AI 市场调研工作台（免费版）](https://github.com/2738suahduisahgdias/LLredenot-rader-free) | 按商圈或关键词检索小红书公开笔记，整理评论与回复，去重并导出带来源的调研记录。 | 独立 Apache-2.0 仓库。默认 8795 |

**刘量 · AI 获客雷达工作台（专业版）**　在商机地图查看商圈与竞店，筛选需求、拟写回复，经顾客同意后记录客户档案和跟进进度。源码与浏览器扩展位于 apps/pro/workbench。

安装或运行前先看各目录的 README。官网视频展示实际使用流程，其中部分界面来自作者的完整工作环境。此处不提供商业授权模块、企业客户库、自动发布账号、第三方素材包、第三方模型权重或任何人的工作数据。

## 浏览器插件

| 完整名称 | 归属与安装入口 |
| --- | --- |
| 刘量 · AI 账号采集与复盘插件 | [主仓库独立扩展](apps/capture/)，当前安装名为「刘量 · AI 账号采集与复盘插件」。导出作品与账号数据，AI 复盘由配套工具完成。 |
| 刘量 · AI 素材收藏插件 | [刘量 · AI 视频素材管理工作台](apps/jx/)的[配套扩展](apps/jx/extension/)，将网页标题和链接保存为素材书签。 |
| 刘量 · AI 市场调研工作台（免费版） | [刘量 · AI 市场调研工作台（免费版）](https://github.com/2738suahduisahgdias/LLredenot-rader-free)的[配套扩展](https://github.com/2738suahduisahgdias/LLredenot-rader-free/tree/main/extension)，配对后读取笔记和公开评论。 |
| 刘量 · AI 获客跟进插件 | [刘量 · AI 获客雷达工作台（专业版）](https://llmseeding.cn/studio/desk/pro/)的配套扩展，随专业版提供。 |

## 从官网打开

保留本机助手终端，在 [产品页](https://llmseeding.cn/studio/tools/) 选中产品后点击「打开本地工作台」。浏览器可能询问是否允许访问本地网络。仅在点击后，官网才向 127.0.0.1 的固定助手端口查询该产品的状态。助手只返回产品标识与运行状态，不返回配置、文件或客户数据。产品运行时直接打开，未启动时可在本机页面确认启动。官网无法调用启动命令。

可以完全离线使用本机入口。若未启用助手或使用自定义端口，请按各项目的地址直接打开。Ctrl+C 退出助手。浏览器扩展通过工具栏打开，AI 技能需在对应客户端调用。

## 开源授权与问题反馈

工作台、本机助手、插件和配套程序由刘量提供，采用 [AGPL-3.0-only](https://github.com/2738suahduisahgdias/liuliang-studio/blob/main/LICENSE)。[skills](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills) 中独立发布的自有技能采用 [MIT](https://github.com/2738suahduisahgdias/liuliang-studio/blob/main/skills/LICENSE)。封面及作品素材的权利归原作者所有。外链接项目、使用者提供的媒体及第三方依赖按各自授权使用。

欢迎通过 [Issues](https://github.com/2738suahduisahgdias/liuliang-studio/issues) 反馈可以复现的问题。请勿公开账号、密钥、原片或客户记录。业务合作请[扫码咨询](README.md#联系作者)。
