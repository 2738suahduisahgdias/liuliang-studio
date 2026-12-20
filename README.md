# 刘量 Studio

把一次剪辑用到的选片方法、对白处理、声音设计和审片要求，留给下一个项目使用。

[产品与操作录屏](https://llmseeding.cn/studio/tools/) · [剪辑技能库](https://llmseeding.cn/studio/skills/) · [案例](https://llmseeding.cn/studio/works/) · [工作流定制](https://llmseeding.cn/studio/custom/)

## 在电脑上开始

下载 [完整仓库 ZIP](https://github.com/2738suahduisahgdias/liuliang-studio/archive/refs/heads/main.zip) 并解压，或者用 Git 下载。请保留 apps 和 skills 的相对位置。只需安装所选工具的依赖。

```sh
git clone https://github.com/2738suahduisahgdias/liuliang-studio.git
cd liuliang-studio
python3 -B studio.py
```

本机助手使用 Python 3.10 或更高版本的标准库。它会打开 [本机入口](http://127.0.0.1:17866/)。初次尝试可从 **Skills** 开始，查看原始文件、填写任务、下载技能，不需要配置模型。

## 选择工作台

| 工具 | 公开的功能 | 安装与运行 |
| --- | --- | --- |
| [镜寻](apps/jx/) | 本机视频索引、搜索、字幕、选片与导出 | macOS，先安装原生编译工具与模型。默认 17864 |
| [映序](apps/yx/) | 导演手法、镜头规划与动效参考 | 按分目录说明构建。默认 8765 |
| [剪辑室](apps/edit/) | 浏览器剪辑、双片审看、本机口播净剪、片头合成与技术质检 | Python、FFmpeg 和项目依赖。默认 8867 |
| [图文](apps/tw/) | 双平台编辑、生成图卡、打包导出 | Python、Node.js 与 sharp。默认 17638 |
| [品牌洞察](apps/brand/) | 导入自己的评论 CSV，对照品牌与竞品、标注和导出 | Python 标准库。默认 8794 |
| [采集器](apps/capture/) | 四个创作者后台的作品与账号数据报表 | 在 Chrome 扩展管理中加载 apps/capture。只使用有权访问的账号 |
| [刘量 · Skills](apps/skills/) | 按真实剪辑任务阅读、组装指令、下载完整技能 | Python 标准库。默认 17867 |
| [雷达免费版](https://github.com/2738suahduisahgdias/LLredenot-rader-free) | 同城笔记和评论调研、结果导出 | 独立 Apache-2.0 仓库。默认 8795 |

安装或运行前先看各目录的 README。官网视频展示实际使用流程，其中部分界面来自作者的完整工作环境。此处不提供商业授权模块、企业客户库、自动发布账号、第三方素材包、第三方模型权重或任何人的工作数据。

## 从官网打开

保留本机助手终端，在 [产品页](https://llmseeding.cn/studio/tools/) 选中产品后点击「打开本地工作台」。浏览器可能询问是否允许访问本地网络。仅在点击后，官网才向 127.0.0.1 的固定助手端口查询该产品的状态。助手只返回产品标识与运行状态，不返回配置、文件或客户数据。产品运行时直接打开，未启动时可在本机页面确认启动。官网无法调用启动命令。

可以完全离线使用本机入口。若未启用助手或使用自定义端口，请按各项目的地址直接打开。Ctrl+C 退出助手。浏览器扩展通过工具栏打开，AI 技能需在对应客户端调用。

## 剪辑与内容技能

[skills 目录](skills/) 内是可安装的技能源码、脚本和说明。剪辑室复用其中的口播精剪、电影制作和独立审片。[刘量产品广告](skills/liuliang-product-ad/) 可将包装正标渲染为圆罐、纸盒镜头，按帧添加物声并合成、核验广告片。完整导演台自动选材另需自备兼容模块。另见独立仓库 [刘量发布](https://github.com/2738suahduisahgdias/liuliang-publish) 和 [镜头与动效卡库](https://github.com/2738suahduisahgdias/video-shotcraft-catalog)。

## 授权和反馈

工作台、本机助手、插件和配套程序由刘量提供，采用 [AGPL-3.0-only](LICENSE)。[skills](skills/) 中独立发布的自有技能采用 [MIT](skills/LICENSE)。外链接项目、使用者提供的媒体及第三方依赖按各自授权使用。

欢迎通过 [Issues](https://github.com/2738suahduisahgdias/liuliang-studio/issues) 反馈可以复现的问题。请勿公开账号、密钥、原片或客户记录。需要接入公司数据、审批、客户系统或长期维护时，可以[联系刘量](https://llmseeding.cn/studio/custom/)。
