# 刘量技能源码

每个目录是一项独立技能，包含 SKILL.md 及对应的脚本和参考说明，采用 [MIT](LICENSE)。选择需要的目录，复制整个文件夹到 `~/.agents/skills/`。例如安装口播精剪时，最终应存在 `~/.agents/skills/liuliang-koubo-edit/SKILL.md`。如果已存在同名版本，请先备份。打开新会话，通过 `$liuliang-koubo-edit` 加上素材位置与剪辑要求调用。依赖按对应目录的说明安装。

## 数字员工

[AI 三维建模师](liuliang-3d-modeler/) 接受单张产品图或附带 GLB 的产品图，支持通过 Agent 或命令行生成白模、渲染材质及复用历史任务。第三方材质工具需另行安装和授权。

## 剪辑过程中整理的技能

| 任务 | 技能 |
| --- | --- |
| 统筹前期创意、分镜设计与视听验收 | [刘量 · AI 视频导演与视听审片技能](liuliang-video-direction/) |
| 写一段可以直接录制的口播稿 | [刘量 · AI 真人口播脚本创作技能](liuliang-koubo/) |
| 净剪真人对白，保住原声和剪点 | [刘量 · AI 真人口播视频精剪技能](liuliang-koubo-edit/) |
| 用人物反应、现场声和动作组织行程 | [刘量 · AI 旅行 Vlog 剪辑技能](liuliang-vlog/) |
| 用节点和现场镜头讲清项目过程 | [刘量 · AI 项目纪实视频剪辑技能](project-vlog-editor/) |
| 从导演分镜到合成 | [刘量 · AI 电影感短片制作技能](liuliang-film/) |
| 制作圆罐与纸盒的三维包装镜头，按帧配音效、合成广告 | [刘量 · AI 品牌产品广告片制作技能](liuliang-product-ad/) |
| 按交付要求做技术预检 | [刘量 · AI 视频剪辑交付预检技能（旧版）](video-edit-review/) |
| 独立看听，定位返修点 | [刘量 · AI 视频独立审片与返修复审技能](liuliang-review/) |
| 统一检索在册视觉风格、动效、视频特效、运镜光影、音效、工程模板与导演方法 | [刘量 · AI 全库统一检索技能](liuliang-library/) |

检索示例（优先请求本地工作台只读 API，不可达时自动回退离线索引）：

```sh
python3 liuliang-library/scripts/search_library.py --category styles --limit 5 --json
python3 liuliang-library/scripts/search_library.py --id recipe-rack --json
```

[刘量 · AI 视频创作技能库](../apps/skills/) 提供原文预览、编写任务和逐项下载。

## 配套文字、运营与复盘

[刘量 · AI 微信 Claw 选题接收与归档技能](wechat-topic-inbox/) · [刘量 · AI 脚本与文章构思技能](practical-writing-techniques/) · [刘量 · AI 中文文稿去套话与润色技能](de-ai-writing/) · [刘量 · AI 多平台图文创作与排版技能](liuliang-graphic/) · [刘量 · AI 自媒体账号后台数据导入与复盘技能](creator-data-import/)

[刘量 · AI 全自动多平台内容发布技能](https://github.com/2738suahduisahgdias/liuliang-publish) 保持独立维护。
