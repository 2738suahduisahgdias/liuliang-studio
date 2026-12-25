---
name: liuliang-video-direction
description: 刘量视频导演与独立审片。用于刘量视频的前期创意、文案分镜、选材组合、自然人声、BGM 卡点、导出后联合视听检查和返修验收。只讨论规则、只写稿或只审片时，限制在用户指定的环节。
---

**视频制作请先按本技能流程执行，通用导演与 28 章细则见 [28 章执行规则](references/rules28.md)。缺预检或实审不得交付。**


# 刘量 · AI 视频导演与视听审片技能

## 通用导演与视听验收红线（详规见 [28 章执行规则](references/rules28.md)）

- **人声独立**：保留本人自然语速、停顿、语气与呼吸，禁止为卡点或时长调速。
- **先导演后渲染**：逐镜明确文案依据、主体动作、音乐落点与素材来源；制作前先过 `python3 -B scripts/check_direction.py preflight 记录.json`。
- **画幅与防复用**：横竖版分别构图（禁止居中裁切）；新增特效只用库内登记原件，禁止旧片补位。
- **独立视听验收**：导出后须经 `python3 -B scripts/ll_av_gate.py`（获准后加 `--authorize-proxy`）完成盲审、分轨独听与对照复核，缺回执仅存草稿。

## 视频理解与音频理解的执行顺序

- 选材前实看原件。定位动作起点、变化、峰值、收尾、有效取景和可用区间，检查与原句的关系。禁止只凭文件名、封面、描述或静态拼图选材。
- 制作前独听干声和实际使用的音乐段。分开记录语气、停顿、呼吸与音乐的重拍、切分、段落和能量变化。拍点分析只作辅助。选用热曲核对版本、热度依据与许可。
- 导出后按每个实际版本原速看听，分别核对开头、每次关键动作、每处转场前后、尾帧和收音。听人声有无改变、断句、爆音、音乐遮盖，听音效与触发点，查看构图、运动、牌内播放、字幕和产品结果。另做静音去字复查、完整解码、时长、画幅、帧率和音轨核验。
- 有权限且可用时主动调用 `video-tool:video-understanding`。已有上传指针直接用 `video_view`。本地文件经 `get_metadata` 可能上传，须有权限，使用返回的原始 source_ref。对同一时间窗请求 `modalities=["frames","audio"]`，查看返回帧并实听音频，快速动作缩窗加密采样，翻页保持参数不变并用 next_cursor，查完缺页。离线复看只用于记录问题，缺工具回执不得通过。不把工具可用、演示样本、调用成功、静帧、转写、波形、响度或解码成功当审片证据。
- 分清抽样和连续观看、听过和仅有音轨。记录时间窗、实看内容、实听内容、对应判断、问题与未覆盖范围。不可听或不可见标未核实，无声任务写明无声并核查确实无声。修后对同一时间窗再次理解并复核整片。

## 程序检查

在技能目录使用 python3 -B scripts/check_direction.py --example 获取记录字段。制作前运行 python3 -B scripts/check_direction.py preflight 记录.json。受托终审时运行 python3 -B scripts/check_direction.py review 记录.json --media 实际视频 --av-dir 证据目录。获准后可加 --authorize-proxy --project 工程清单.json 实际执行，程序将按动作和转场清单加密核对并校验实际文件。明确无声的作品同时填写“明确无声”为 true、加 --silent-requested，并实测无音轨。审片意见须由实际审片得出，严禁编造记录。
## 画面选材规则

- 选材先跑 `liuliang-library` 全库检索：`python3 ~/.agents/skills/liuliang-library/scripts/search_library.py --category <分类> --q <关键词> --json`；选中条目再用 `--id <id> --json` 取回完整提示词、色板、预览与许可。索引路径由 `LIULIANG_LIBRARY_INDEX` 或 `--index` 指定，未设置时回退仓库基线索引；逐镜记录真实在册 `id`，禁止凭记忆或只查基线选材。

## 本地素材库与动效库

- 若工作区或完整包内存在 `apps/yx/fx/index.json`，可运行 `python3 -B ../liuliang-film/scripts/yingxu.py <关键词> --limit 6 --json` 检索本地动效、音效与工程文件（支持 `--library video-shotcraft/audio/cat/projects`）。
- 若本机已启动镜寻（默认 `http://127.0.0.1:17864`），追加 `--jx` 可同步检索本地实拍素材库。
