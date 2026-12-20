# 刘量 Studio · 内容创作与运营

[![内容创作与运营双环 · 点击查看动态交互版](docs/home/loop-cover.jpg)](https://2738suahduisahgdias.github.io/liuliang-studio/)

## 工作台

<picture><source media="(max-width: 700px)" srcset="docs/home/desks-mobile.svg"><img width="100%" src="docs/home/desks.svg" alt="刘量 · 镜寻 AI 视频素材管理与智能选片系统、刘量 · AI 导演工作台与视频特效动效素材库、刘量 · AI 智能视频剪辑工作台、刘量 · 图文运营工作台、刘量 · AI 视频制作与场景化剪辑技能库、刘量 · 品牌声量监测与竞争对手洞察系统、刘量 · 获客雷达免费版｜小红书市场调研与客户需求分析工具、刘量 · 获客雷达专业版｜商机地图、AI 客服与私域客户管理系统"></picture>

## 创作与运营技能

| 用途 | 可用技能 |
| :--- | :--- |
| **选题与调研** | 微信收题 · 抖音作品查询 · 刘量 RED 调研 · A 股数据 |
| **文案与图文** | 刘量口播 · 脚本与文章构思 · 去套话改稿 · 小红书写作 · 探店与好物推荐 · 刘量图文运营官 |
| **素材采集** | 抖音素材下载 · 多平台素材下载 · 视频与音轨下载 |
| **视频制作** | 即梦画布 · 口播精剪 · 刘量电影制作 · 刘量产品广告 · 刘量旅行 Vlog · 项目纪实剪辑 · 镜头与动效设计 · 即梦短剧 · 刘量数字人 |
| **音频与动效** | Breeze 配音 · Breeze 音频制作 · Breeze 讲解视频 · Breeze 视频策划 · Breeze 画面编排 · Breeze 动效 · 网页转视频 · Breeze 工具箱 |
| **审片与运营** | 剪辑预检 · 独立审片 · 刘量发布 · 创作报表导入 |
| **设计与开发** | 前端界面设计 · 页面视觉设计 · 界面体验设计 · 网页设计检查 · 界面精修 · 小红书小工具打包 · 小红书小工具调试 |

## 浏览器插件

<picture><source media="(max-width: 700px)" srcset="docs/home/connect-mobile.svg"><img width="100%" src="docs/home/connect.svg" alt="刘量 · 自媒体账号后台数据采集与 AI 复盘浏览器插件、收藏到镜寻、小红书调研插件、雷达助手"></picture>

## 解决方案

<table>
<tr>
<td width="33%" valign="top"><img src="docs/home/bianjing.jpg" alt="喵游汴京"><br><b>视频与图文创作</b><br>喵游汴京 · 故事动画</td>
<td width="33%" valign="top"><img src="docs/home/tea-shot.jpg" alt="喜纯玉灵膏"><br><b>品牌增长</b><br>喜纯玉灵膏 · 产品广告</td>
<td width="34%" valign="top"><img src="docs/home/clinic-real.png" alt="圣爱中医馆武成大街馆调研"><br><b>门店获客</b><br>圣爱中医馆 武成大街馆 · 需求调研</td>
</tr>
</table>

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
