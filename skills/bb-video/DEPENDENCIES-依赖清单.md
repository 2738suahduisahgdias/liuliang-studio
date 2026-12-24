# BB Video 依赖清单

## 一、使用技能（选画风、写分镜、出工程）

| 依赖 | 最低版本 | 用途 | 说明 |
|---|---|---|---|
| Node.js | 18+ | 运行新建与渲染脚本 | 无 npm 依赖 |
| git | 2.20+ | 克隆上游仓库（如需更新） | 本包已含技能目录 |
| 一个 agent 运行环境 | — | 实际调用技能 | Claude Code / Codex / Kimi Code 任意其一 |

## 二、渲染视频

| 依赖 | 最低版本 | 用途 | 说明 |
|---|---|---|---|
| Google Chrome 或 Chromium | — | 逐帧出画面 | 非默认路径时设置 `CHROME_PATH` |
| ffmpeg | 4+ | 编码 MP4 | 需在 `PATH` 中 |
| Python 3 | 3.9+ | 配音脚本 | 讲解片需要 |
| edge-tts | 最新 | 生成配音与逐词时间 | `pip install edge-tts` |
| 网络 | — | 配音、网页字体、部分画风按需加载的库 | three.js（toy3d）、GSAP / Matter.js 等从 jsDelivr / unpkg 加载 |
| Blender（可选） | 3.6+ | toy3d 吉祥物建模 | 未安装时用 three.js 构建 |

## 三、导入「刘量 · 导演与特效工作台」素材库

| 依赖 | 说明 |
|---|---|
| 本机素材库 | 49 个画风条目以 `sourceType: "bb-video"` 接入，预览保存在 `web/react-dist/library/bb-video/<画风>/` |
| 浏览器 | 支持 H.264 的桌面 Chrome / Safari |

## 四、安装依赖示例

macOS（Homebrew）：

```bash
brew install node ffmpeg
python3 -m pip install edge-tts
```

Debian / Ubuntu：

```bash
sudo apt update
sudo apt install -y nodejs ffmpeg python3 python3-pip
pip3 install edge-tts
```

## 五、快速自检

```bash
node -v && ffmpeg -version | head -1 && python3 -c "import edge_tts; print('edge-tts ok')"
node skills/bb-video/explainer/scripts/new.mjs --help
```
