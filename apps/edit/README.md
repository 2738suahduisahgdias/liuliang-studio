# 刘量 · 剪辑室

网页剪辑桌面和本机任务服务同源运行。支持浏览器批量组接、镜头精剪、口播重点字、品牌片头片尾、分镜规划、双片同步审片、意见与时间码导出。制作台实际运行口播剪辑、电影合成、技术审片三套脚本，支持中断续作与下载成片。

## 安装与启动

下载整个仓库，保留 `apps/edit` 与根目录 `skills` 的相对位置。依赖 `skills/liuliang-koubo-edit`、`skills/liuliang-film` 和 `skills/liuliang-review` 三个完整目录。单独部署可设置环境变量 `LIULIANG_SKILLS` 指向这三个目录的共同上级。建议 macOS、Python 3.12、支持 H.264 和 AAC 的 FFmpeg（含 ffprobe）、新版 Chrome。Linux 可用 `EDIT_FONT` 指定有中文字形的本地 TTF 或 OTF 字体。

```sh
# 在 apps/edit 下执行。尚未安装 FFmpeg 时可在 macOS 执行 brew install ffmpeg
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 -B start.py
```

打开 [剪辑室](http://127.0.0.1:8867/) 或 [本机制作台](http://127.0.0.1:8867/produce.html)。退出按 Ctrl+C。默认只监听本机，可用 EDIT_PORT 修改端口。无需注册、配对或连接原作者的私有网站。

1. 选择剪辑入口导入自己的素材。调整顺序、画幅和剪点，下载浏览器样片或带时间码的交接单。对比审片可同时导入两个版本。
2. 需要按源画幅生产成片时，从本机制作台选择一个带原声的 MP4 或 MOV。须为单视频轨、单音轨、固定整数帧率、8 位 SDR，最大 4K、12 GB。需至少预留原片大小加 6 GB 磁盘空间。选段至多 60 段。
3. 选填开场片名，选择内置片头手法。默认仅执行本地脚本，任务完成后可 A/B 切换净剪和成片并下载报告。浏览器的重点字、预览剪法和品牌文案不自动烧录进本机版，需另附交接单。技术检查不能代替人工审片。
4. 如有已获使用授权的映序库，将 YINGXU_ROOT 设为其 webapp 绝对路径即可扩展检索。分镜规划或主动选择智能体复核使用本机安装、登录的 Codex CLI，提交文稿或技术统计并消耗账户额度。纯脚本模式不需要账号。

所有任务、原片副本、输出与日志保存在本应用「任务」目录。清理或备份前请停止服务。请勿将服务转发到公网，勿分享运行过的任务目录。源码不含原作者的影片、私人项目、外部模板、账号信息与支付系统。工作台源码遵循仓库 AGPL-3.0，三套技能遵循 skills 目录许可，FFmpeg、系统字体、Python 包与可选 Codex CLI 均由用户另行安装并遵循各自许可。
