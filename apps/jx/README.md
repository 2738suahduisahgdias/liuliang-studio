# 刘量 · 镜寻 AI 视频素材管理与智能选片系统

这里提供 macOS 本机版 2.1 的可安装源码。历史文件夹名「镜寻Demo工程」保留以兼容模块引用，服务使用本地 SQLite 与真实视频和音频，第一次启动为空库。支持镜头检索、以图搜图、素材对比、音乐和书签、时间点标注、字幕、OCR、语音转录、选片、片段导出和清理。部分能力需人工复核，功能入口数不代表已验证的能力数。

## 安装

需要 macOS 14+、Xcode 命令行工具、Python 3.12，及带开发头文件的 FFmpeg。Mac 上先安装 Homebrew（如尚未安装，按 [官方说明](https://brew.sh/) 操作），在本目录运行以下命令。

```sh
# 如果还未安装 Xcode 命令行工具，先执行 xcode-select --install 并等待完成
brew install python@3.12 ffmpeg pkgconf
zsh 安装镜寻.command
```

安装脚本在本目录编译本机组件、把 Python 包装入本地目录并下载校验模型，首次需要联网。请留足索引空间，建议至少 10 GB。服务绑定 [127.0.0.1:17864](http://127.0.0.1:17864/)，安装完成后直接打开链接，按 Ctrl+C 停止。以后启动直接运行

```sh
python3 -B start.py
# 或指定素材目录
python3 -B start.py --videos "$HOME/Movies/拍摄"
```

- 默认扫描应用内新建的「视频」目录，音乐放「音乐」目录后重启。自选视频目录需每次启动传入。不会安装登录项或默认扫描其他磁盘。首次只用获准处理的副本。片段导出到「导出」目录。清理功能在用户确认后可移动原文件到废纸篓，操作前保留备份。
- 在浏览器输入检索词，打开视频，设置入出点，进入分析或导出。选片可导出 CSV 或 25 fps EDL，导入剪辑软件后需复核帧率和重连。命令行可用 `python3 镜寻Demo工程/jx.py 关键词`。可选的浏览器扩展「收藏到镜寻素材库」位于 extension。
- 数据、特征向量、人物聚类、语音文本、缓存和路径保存在应用目录，浏览器记录保存在当前浏览器。停止后单独备份，运行过的目录请勿整体分享。仅用于本机，请勿公网转发。
- 可选源码自检需要 Node.js，执行 `python3.12 -B verify.py`。smoke.py 是开发用集成测试，需要单独的临时安装、空库和 Samantha 系统语音。
- 原创程序按仓库 AGPL-3.0 发布。Python 依赖、Apple SDK、Homebrew、FFmpeg、模型权重均未随附。构建和运行需要遵循各自许可。模型下载来源和 SHA-256 固定在 镜寻Demo工程/models.py，包含 [Chinese CLIP](https://huggingface.co/Xenova/chinese-clip-vit-base-patch16)、[OpenCV Zoo 的 YuNet 及 SFace](https://github.com/opencv/opencv_zoo) 和 [Whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp)。请先核对各自使用范围。
