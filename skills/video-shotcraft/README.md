# 刘量 · AI 镜头与动效设计技能

## 正式选镜前核对本地样片

目录搜索只产生候选卡。采用前使用本包的选镜程序，传入目录中的真实 ID。程序按卡片找到原始预览，逐段查看画面、实听声音，核对当前文件的指纹和完整证据。候选卡、封面和文案不能替代选镜结果。只导出核对记录，不把样片交付为成片。

准备 Python 3.10+、FFmpeg、ffprobe 和可调用视频理解与音频理解的 Codex CLI。将下列变量换成当前卡片 ID、独立的证据目录和新的 JSON 文件。只有本次明确授权交给视听工具才加 --authorize-proxy，临时代理含真实画面和声音。已有证据时去掉该参数，仅执行本地复验。

```sh
python3 -B scripts/select_shot.py "$卡片ID" --evidence "$本版目录" --out "$选镜结果" --authorize-proxy
```

明确只需要无声参考且实测没有音轨时才可加 --silent-requested。检索和写构想不触发上传。缺片、漏听、区间不全、发现待复核问题或文件换版均不生成确认单。最终成片需独立通过 scripts/ll_av_gate.py 的整片验收。上游项目见 [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft)。目录保持 Apache-2.0，新增共享检查模块附 MIT 许可。


157 张镜头配方卡、214 个动效样式，供 Claude Code / Codex / Kimi Code 等 agent 安装使用。

## 安装

任选其一：

```bash
# 方式一：skills CLI（有 Node 即可）
npx skills add 2738suahduisahgdias/video-shotcraft-catalog

# 方式二：手动链接到 skills 目录
git clone https://github.com/2738suahduisahgdias/video-shotcraft-catalog.git video-shotcraft
ln -s "$(pwd)/video-shotcraft" ~/.claude/skills/video-shotcraft   # Claude Code
ln -s "$(pwd)/video-shotcraft" ~/.codex/skills/video-shotcraft    # Codex
ln -s "$(pwd)/video-shotcraft" ~/.kimi-code/skills/video-shotcraft  # Kimi Code
```

## 下载本地样片（可选）

```bash
cd video-shotcraft
./scripts/fetch-media.sh   # 从官方 release 下载 214 条 MP4 到 media/<styleKey>/
python3 scripts/make-posters.py   # 生成 WebP 封面，需要 ffmpeg 与 Pillow
```

## 使用

对 agent 直接说：

```text
用 video-shotcraft 给我的产品做一支宣传片。
用 deck-deal-flyin 和 row-embed 两张镜头卡展示功能。
```

或按分类/关键词检索 `catalog/catalog.json`，取条目的 `prompt` 写分镜。

## 重新生成目录

改完 `source/` 后运行 `node scripts/build-catalog.mjs`。

## 许可

Apache-2.0，见 `LICENSE`。样片仅作镜头/动效参考，不复制示例文案、界面或品牌。
