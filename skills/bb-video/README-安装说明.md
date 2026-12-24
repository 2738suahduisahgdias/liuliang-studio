# BB Video 纯代码视频技能 · 安装说明

上游项目见 [BB-Video](https://github.com/BubbleBrainBB/BB-Video)（作者 Dylan Deng，MIT）。目录保留原始 `skills/bb-video` 内容，另附 `LICENSE` 与上游 `README.md`。

`bb-video` 是一套用纯代码做视频的 agent 技能：49 种画风，每个画面是 HTML / CSS / SVG / Canvas，`renderFrame(t)` 按时间逐帧在无头 Chrome 里出帧，音效与配乐用代码合成，ffmpeg 合成 MP4。支持两种片型：带配音与字幕的讲解片（explainer）和踩节拍的宣传片（promo），输出 16:9、9:16，部分画风支持 1:1。

## 一、包里有什么

```
技能/bb-video/
├── SKILL.md                技能入口，画风总表与选用规则
├── LICENSE                 MIT（Copyright (c) 2026 Dylan Deng）
├── README.md               上游 README（英文，含各画风示例说明）
├── README-安装说明.md      本文件
├── DEPENDENCIES-依赖清单.md 依赖与自检
├── core/                   通用运行时与脚本（render、bgm、music、sound 等）
├── explainer/              讲解片：GUIDE、模板、运行时、脚本
├── promo/                  宣传片：GUIDE、模板、运行时、脚本
└── styles/                 49 种画风的 STYLE.md 与起步文件
```

## 二、安装到 agent（可选）

素材库里的这份是归档与调用入口。要让 agent 直接启用，可把技能目录链接到对应 skills 目录：

```bash
# Claude Code
ln -s "$(pwd)" ~/.claude/skills/bb-video
# Codex
ln -s "$(pwd)" ~/.codex/skills/bb-video
# Kimi Code / 通用 agent
ln -s "$(pwd)" ~/.agents/skills/bb-video
```

或使用上游 `skills` CLI：`npx skills add BubbleBrainBB/BB-Video --skill bb-video`。

## 三、快速开工

```bash
# 讲解片（配音 + 字幕）
node explainer/scripts/new.mjs videos/我的视频 --style ink --title "我的标题"
python3 explainer/scripts/tts.py videos/我的视频
node promo/scripts/render.mjs videos/我的视频 --check
node promo/scripts/render.mjs videos/我的视频

# 宣传片（踩节拍，无配音）
node promo/scripts/new.mjs videos/我的宣传片 --style launch
node promo/scripts/render.mjs videos/我的宣传片
```

画风是唯一需要用户选的项；选定后先读 `styles/<画风>/STYLE.md` 再写绘制代码。

## 四、安装注意事项

1. **先跑依赖自检**：见 `DEPENDENCIES-依赖清单.md`，确认 Node、Chrome、ffmpeg、Python 与 edge-tts 可用。
2. **技能名是 `bb-video`**，同一台机器只保留一份可被 agent 读取的目录。
3. **配音文本会发送到微软在线语音服务**（edge-tts 的工作方式），旁白不要放保密材料。
4. **示例只作画风参考**：不复制示例文案、界面、照片或品牌；`supercut`、`newsreel`、`collage` 等需要真实素材的画风要核对素材来源与授权。
5. `render.mjs` 会用无头 Chrome 打开项目 `index.html` 并允许本地文件访问，等同于执行该项目代码；只渲染自己或 agent 生成的项目。
