# 刘量 · AI 品牌产品广告片制作技能

把商品资料编排为按帧计时的分镜。用正标图渲染圆罐和纸盒，按动作生成配乐与物声，再用已有镜头合成或核验成片。工具不会自动拍摄、生成实物素材或发布广告。

## 安装

将整个 `liuliang-product-ad` 文件夹复制到支持 SKILL.md 的客户端技能目录。以 Codex 为例，放入 `~/.agents/skills/`，重新开启会话，输入 `$liuliang-product-ad` 并说明产品、目标、时长和可用素材。已安装同名技能时先比较版本并备份。

| 任务 | 依赖和入口 |
| --- | --- |
| 独立时间线、导入执行单 | Node.js 22，见[生产流程](references/workflow.md) |
| 渲染圆罐或纸盒 | Python 3.10 以上、C++17、FFmpeg 6 以上和 ffprobe，见[三维包装](references/packshot.md) |
| 配乐与物声 | Python 3.10 以上、NumPy、支持 ebur128 的 FFmpeg，见[声音设计](references/sound.md) |
| 合成与逐帧核验 | Python 3.10 以上、支持 libx264 和 AAC 的 FFmpeg 6 以上和 ffprobe，见[成片交接](references/workflow.md) |

在技能根目录执行命令。若当前 Python 环境缺少 NumPy，可使用 `python3 -m pip install numpy`。只需分镜时，按生产流程用 `--standalone` 编排，或直接导入此前的 `brief.json`。

## 可选扩展

- 自动匹配本地素材和导入 `project.json` 需要自备兼容的完整版「刘量 · AI 导演与特效工作台」。用 `--gallery` 指向受信任的安装目录。脚本会加载其中的 `tools/auto-brief.mjs`，使用 `items`、`createProject`、`copyStoryboard`、`autoCast` 和 `handoff` 接口。普通素材文件夹和不含这个模块的工作台无法自动选材。
- `finish.py --scan` 额外调用刘量审片。将 `liuliang-review` 安装在本技能同级目录，或用 `--review-root` 指向自己核验过的该技能目录。该模式需要 Bash 和带 NumPy 的 Python，可通过 `REVIEW_PYTHON` 单独指定解释器。
- `scripts/check_cut.py` 取自同系列 MIT 技能刘量电影制作，已随包提供。基础逐帧核验不需要安装其他技能。技术检查不能代替核对包装、授权、成片观感和实际复听。

## 许可

本目录采用 [MIT 许可证](LICENSE)。不包含品牌素材、导演与动效素材库、客户工程或第三方工具。请另行核对素材、商标、文案和外部依赖的使用条件。项目工作文件和报告可能记录本地路径，分享前先检查。
