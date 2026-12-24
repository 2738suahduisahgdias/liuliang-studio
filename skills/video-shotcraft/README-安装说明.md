# video-shotcraft 镜头卡库 · 安装说明

## 正式选镜前核对本地样片

目录搜索只产生候选卡。采用前使用本包的选镜程序，传入目录中的真实 ID。程序按卡片找到原始预览，逐段查看画面、实听声音，核对当前文件的指纹和完整证据。候选卡、封面和文案不能替代选镜结果。只导出核对记录，不把样片交付为成片。

准备 Python 3.10+、FFmpeg、ffprobe 和可调用视频理解与音频理解的 Codex CLI。将下列变量换成当前卡片 ID、独立的证据目录和新的 JSON 文件。只有本次明确授权交给视听工具才加 --authorize-proxy，临时代理含真实画面和声音。已有证据时去掉该参数，仅执行本地复验。

```sh
python3 -B scripts/select_shot.py "$卡片ID" --evidence "$本版目录" --out "$选镜结果" --authorize-proxy
```

明确只需要无声参考且实测没有音轨时才可加 --silent-requested。检索和写构想不触发上传。缺片、漏听、区间不全、发现待复核问题或文件换版均不生成确认单。最终成片需独立通过 scripts/ll_av_gate.py 的整片验收。上游项目见 [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft)。目录保持 Apache-2.0，新增共享检查模块附 MIT 许可。


这是一个给 AI agent（Claude Code / Codex / Kimi Code）安装的技能包：157 张镜头配方卡、214 个动效样式，含中文名、用途、时长、能量、创作意图与许可，可挑镜头、写分镜、导素材库。

## 一、包里有什么

```
video-shotcraft-full-package/
├── video-shotcraft-agent-package.zip    安装包（ZIP，可直接分发）
├── install-package/video-shotcraft/    解包后的技能目录
├── README-安装说明.md                   本文件
├── DEPENDENCIES-依赖清单.md              依赖与版本
└── check-deps.sh                        依赖自检脚本
```

## 二、快速安装

**方式 A：skills CLI（推荐）**

```bash
npx skills add 2738suahduisahgdias/video-shotcraft-catalog
```

**方式 B：手动链接**

```bash
git clone https://github.com/2738suahduisahgdias/video-shotcraft-catalog.git
# Claude Code
ln -s "$(pwd)/video-shotcraft-catalog" ~/.claude/skills/video-shotcraft
# Codex
ln -s "$(pwd)/video-shotcraft-catalog" ~/.codex/skills/video-shotcraft
# Kimi Code
ln -s "$(pwd)/video-shotcraft-catalog" ~/.kimi-code/skills/video-shotcraft
```

**方式 C：用本包里的目录，不联网**

```bash
# 把 install-package/video-shotcraft 链接到任意 agent 的 skills 目录即可
ln -s "$(pwd)/video-shotcraft-full-package/install-package/video-shotcraft" \
      ~/.kimi-code/skills/video-shotcraft
```

## 三、下载本地样片（可选，约 132MB）

样片不进包，需要时单独下载到本机：

```bash
cd install-package/video-shotcraft
./scripts/fetch-media.sh        # 214 条 MP4 → media/<styleKey>/preview.mp4
python3 scripts/make-posters.py # 生成 214 张 WebP 封面
```

## 四、安装注意事项

1. **先跑依赖自检**：`bash check-deps.sh`，缺什么补什么，再开始安装。
2. **不要重复安装同名技能**：本包技能名是 `video-shotcraft`，与官方原版同名；同一台机器只保留一个目录，避免 agent 读到两份。
3. **样片是参考素材，不是成片**：只用于挑镜头、写分镜、复刻运镜，不复制示例文案、界面或品牌。
4. **许可**：Apache-2.0，可商用；模板里的第三方字体、图片、音乐按各自许可单独核对。
5. **网络**：`fetch-media.sh` 从 GitHub Release 下载，企业网/代理环境需要先配好 `HTTP_PROXY`/`HTTPS_PROXY`。
6. **Windows**：`fetch-media.sh` 和自检脚本是 bash，需在 Git Bash / WSL 下运行；技能目录本身跨平台。
7. **不需要装映序客户端**：本包独立可用；只有当你想把卡片导入「映序素材库」时才需要映序仓库，导入方法见技能内的 `SKILL.md`。
8. 本包不含任何账号、密钥、客户数据或授权文件，可放心拷贝分发。
