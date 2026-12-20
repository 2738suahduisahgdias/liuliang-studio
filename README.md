# 刘量 Studio · 内容创作与运营

从顾客的问题出发，做图文、拍视频、运营账号。品牌看哪些内容让人记住产品，门店看哪些咨询带来了预约和到店。两边的反馈，一起决定下一轮选题。

[![内容创作与运营双环 · 点击查看交互版](docs/loop.gif)](https://2738suahduisahgdias.github.io/liuliang-studio/)

<p align="center"><sub>点击双环动图，可以逐步查看工作台、技能和作品。</sub></p>

## 从一个选题，做出视频和图文

<img src="docs/home/timeline.jpg" width="100%" alt="刘量 · AI 智能视频剪辑工作台历史版本实景 · 喵游汴京片头的素材与时间线">

**刘量 · AI 智能视频剪辑工作台 · 历史版本实录**

《喵游汴京》的六秒片头，用了三段素材。剪辑时按分镜选出镜头，在时间线上调整节奏。做图文时，同一个选题可以分别写成小红书笔记、公众号贴图和长文。发布后逐个平台核对，再把评论里的新问题收进选题库。

<p><img src="docs/home/jx.svg" width="49%" alt="刘量 · 镜寻 AI 视频素材管理与智能选片系统，按画面、对白或文案搜索旧素材，从旅行原片挑选镜头，导出带时间码的选片单。"> <img src="docs/home/yx.svg" width="49%" alt="刘量 · AI 导演工作台与视频特效动效素材库，把创意拆成分镜，预演运镜与光影，挑选特效和动效，导出拍摄执行单。"></p>
<p><img src="docs/home/edit.svg" width="49%" alt="刘量 · AI 智能视频剪辑工作台，按分镜组接素材，精剪口播、保留原声，逐帧对比版本并标注修改时间码。"> <img src="docs/home/tw.svg" width="49%" alt="刘量 · 图文运营工作台，一个选题写成小红书笔记、公众号贴图和长文。开源版支持校稿、排版、生成图卡与分平台打包。"></p>

## 品牌增长与门店获客

### 品牌想知道，顾客记住了什么？

![喜纯玉灵膏 · 包装、取膏与冲饮，原片截图](docs/home/xichun.jpg)

做喜纯玉灵膏的 24 秒创意演示时，镜头从包装转向冲饮，配上拟音，把产品怎么用拍给顾客看。运营团队可以对照同类产品的评论，找出需要补充解释的地方。

### 门店想知道，顾客在哪里卡住了？

![医馆调研 · 同一篇笔记的搜索结果与预约、挂号评论摘要](docs/home/clinic.jpg)

**刘量 · 获客雷达免费版｜小红书市场调研与客户需求分析工具** · 历史版本脱敏实录

在医馆调研里，三批搜索去重后留下 14 篇笔记。选中的一篇原计划读取 8 条评论与回复，实际读到 7 条。第 5 条问在哪里预约，第 7 条问挂号方式。把初诊流程写清楚后，门店可以分别记录咨询、预约和实际到店，看看顾客在哪一步停了下来。

## 作品选集

| ![喵游汴京](docs/home/bianjing.jpg) | ![千里江山图](docs/home/qinglu.jpg) | ![冲绳旅行](docs/home/okinawa.jpg) |
| :--- | :--- | :--- |
| **喵游汴京**<br>城市故事动画 | **千里江山图**<br>AI 电影短片 | **冲绳旅行**<br>实拍 Vlog |

## 合作咨询

<p align="center"><img src="docs/wechat.svg" width="174" alt="微信二维码"><br>微信扫码，聊聊你的品牌、门店或创作工作流</p>

<details><summary>本机安装、各应用依赖与启动方式</summary>

## 在电脑上开始

下载 [完整仓库 ZIP](https://github.com/2738suahduisahgdias/liuliang-studio/archive/refs/heads/main.zip) 并解压，或者用 Git 下载。请保留 apps 和 skills 的相对位置。只需安装所选工具的依赖。

```sh
git clone https://github.com/2738suahduisahgdias/liuliang-studio.git
cd liuliang-studio
python3 -B studio.py
```

本机助手使用 Python 3.10 或更高版本的标准库。它会打开 本机入口 `http://127.0.0.1:17866/`。

| 工具 | 公开的功能 | 安装与运行 |
| --- | --- | --- |
| [刘量 · 图文运营工作台](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/tw) | 一个选题写成小红书笔记、公众号贴图和长文。开源版支持校稿、排版、生成图卡与分平台打包。 | Python、Node.js 与 sharp。默认 17638 |
| [刘量 · 镜寻 AI 视频素材管理与智能选片系统](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/jx) | 按画面、对白或文案搜索旧素材，从旅行原片挑选镜头，导出带时间码的选片单。 | macOS，先安装原生编译工具与模型。默认 17864 |
| [刘量 · AI 导演工作台与视频特效动效素材库](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/yx) | 把创意拆成分镜，预演运镜与光影，挑选特效和动效，导出拍摄执行单。 | 按分目录说明构建。默认 8765 |
| [刘量 · AI 智能视频剪辑工作台](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/edit) | 按分镜组接素材，精剪口播、保留原声，逐帧对比版本并标注修改时间码。 | Python、FFmpeg 和项目依赖。默认 8867 |
| [刘量 · AI 视频制作与场景化剪辑技能库](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/skills) | 根据口播、旅行、纪实或广告等片型挑选脚本、剪辑和审片技能，组合成制作任务。 | Python 标准库。默认 17867 |
| [刘量 · 自媒体账号后台数据采集与 AI 复盘浏览器插件](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/capture) | 从获授权的抖音、视频号、小红书和公众号后台导出作品及账号数据，交给 AI 对照同类作品复盘。 | 在 Chrome 扩展管理中加载 apps/capture。只使用有权访问的账号 |
| [刘量 · 品牌声量监测与竞争对手洞察系统](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/apps/brand) | 导入品牌与竞品的评论，比较讨论量、顾客顾虑和产品反馈，追溯原话找选题。 | Python 标准库。默认 8794 |
| [刘量 · 获客雷达免费版｜小红书市场调研与客户需求分析工具](https://github.com/2738suahduisahgdias/LLredenot-rader-free) | 按商圈或关键词检索小红书公开笔记，整理评论与回复，去重并导出带来源的调研记录。 | 独立 Apache-2.0 仓库。默认 8795 |

**刘量 · 获客雷达专业版｜商机地图、AI 客服与私域客户管理系统**　在商机地图查看商圈与竞店，筛选需求、拟写回复，经顾客同意后记录客户档案和跟进进度。专业版独立提供，未随本仓库分发。

安装或运行前先看各目录的 README。官网视频展示实际使用流程，其中部分界面来自作者的完整工作环境。此处不提供商业授权模块、企业客户库、自动发布账号、第三方素材包、第三方模型权重或任何人的工作数据。

## 从官网打开

保留本机助手终端，在 [产品页](https://llmseeding.cn/studio/tools/) 选中产品后点击「打开本地工作台」。浏览器可能询问是否允许访问本地网络。仅在点击后，官网才向 127.0.0.1 的固定助手端口查询该产品的状态。助手只返回产品标识与运行状态，不返回配置、文件或客户数据。产品运行时直接打开，未启动时可在本机页面确认启动。官网无法调用启动命令。

可以完全离线使用本机入口。若未启用助手或使用自定义端口，请按各项目的地址直接打开。Ctrl+C 退出助手。浏览器扩展通过工具栏打开，AI 技能需在对应客户端调用。


</details>

<details><summary>开源授权与问题反馈</summary>

工作台、本机助手、插件和配套程序由刘量提供，采用 [AGPL-3.0-only](https://github.com/2738suahduisahgdias/liuliang-studio/blob/main/LICENSE)。[skills](https://github.com/2738suahduisahgdias/liuliang-studio/tree/main/skills) 中独立发布的自有技能采用 [MIT](https://github.com/2738suahduisahgdias/liuliang-studio/blob/main/skills/LICENSE)。封面及作品素材的权利归原作者所有。外链接项目、使用者提供的媒体及第三方依赖按各自授权使用。

欢迎通过 [Issues](https://github.com/2738suahduisahgdias/liuliang-studio/issues) 反馈可以复现的问题。请勿公开账号、密钥、原片或客户记录。业务合作请[扫码咨询](#合作咨询)。

</details>
