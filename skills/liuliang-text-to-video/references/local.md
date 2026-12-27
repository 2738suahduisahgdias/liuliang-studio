# 本机剪辑方法

以下为分步工具和草稿示例。正式制作与交付依照 [LL8](../LL8.md) 由统一入口执行。

从技能根目录调用脚本。用安装了 NumPy 的 Python 3.10+，渲染还需 Pillow、opencv-python、系统中文字体。FFmpeg 和 ffprobe 放在 PATH。可在独立虚拟环境安装 requirements.txt。示例中的项目文件按实际路径替换。输入限可信本地文件，输出选新目录。脚本不调用付费服务。

## 从纯文本开始

~~~sh
python3 scripts/plan.py --script 定稿.txt --out 录音单
~~~

此时生成的 `lines.json` 保留 text 和建议送读的 speak。根据实际语境核对同音字。以该单组织配音，按句得到 `001.wav`、`002.wav` 等，含必要气口。每个文件对应整句，不按字数估算时长。已有整条录音就用真实词时间戳或听录切分得到 SRT，直接走下面第二种方式。人声独立完整试听后锁定，保留本人自然语速、停顿、语气与呼吸。时间戳取自锁定人声，禁止为音乐、画面或片长调速、删停顿或截断。

~~~sh
python3 scripts/plan.py --script 定稿.txt --segments 分句录音 --music 伴奏.wav --offset 6.203 --out 时间轴
python3 scripts/plan.py --script 定稿.txt --voice 人声.wav --srt 实声.srt --music 伴奏.wav --offset 6.203 --out 另一时间轴
~~~

二选一。分句方式额外输出合并的 voice.wav。本脚本读取音轨长度。需要留白时在混音副本保留相应静音区间，锁定干声不变。可传 `--fps 30`、`--hook '完整指定首句'`。首句与字幕边界相符时，hook 中的 first_activity 和 last_activity 是实声音量估算，cue_end 是字幕末点。尾音时刻、读音与文字另行核听。原文比对略过空白和常用中文标点，保留数字、小数点、百分号、网址等。长录音句如需拆分，用实听时码重新制作 SRT。

`plan.json` 中的 cues 给出起止帧与建议重点。读 `cues.csv` 逐句选材，目的分类只供初筛。无配乐可去掉 music、offset 和 bpm。offset 为选曲入点秒数，示例值只适用于示例剪法。自动分析适合速度稳定、瞬态清楚的段落，返回节目相对秒、帧及相对强度。变速音乐按乐句分段复听，短于三秒或不足三个周期用更长的原曲片段单测。半速或倍速误判时传 `--bpm`。可单独执行下列命令。

~~~sh
python3 scripts/beats.py --music 伴奏.wav --offset 6.203 --duration 12 --fps 30 --out 节拍.json
~~~

## 先核实来源再排镜

先在项目根目录运行 `核对素材库.py` 获取独立取证目录。无工作台环境时只引用已有完整核验日期，不发布新的总数。用 `python3 scripts/catalog_check.py 取证目录` 核对七类和来源，`python3 scripts/fx_guard.py --inventory 取证目录 --search 气泡` 搜索全库。结果区分全库总数、命中和已登记文件。视频特效栏目里的原片参考和实拍实验仅供查阅。

使用 `python3 scripts/fx_guard.py --search 气泡` 检索本机已登记文件。索引为已核对本机源文件的一部分，永远不要把结果数当成全库总量。镜头必须引用库内 ID，带路径时与原件核对。只核验所需画幅的实际生效字段，不能从外部文件、自制背景、原片参考或往期成片回退。下例为单源镜头的基础用法。画面内容跟文案，视觉运动和转场跟音乐拍点。成排翻牌等多源组合要按每个动态区域列出独立来源，逐条核对后按组另行布局。现有渲染器只支持单源时先补足程序并实测，不能把合成成片登记成原件或退回单源轮播。没有合适来源时先找库内替补。脚本旁的 effects.json 只随核实后的素材库原始目录更新，不从项目镜头表自行登记。迁移路径可通过 LIULIANG_LIBRARY_ROOT 和 LIULIANG_SFX_ROOT 指定两个库的根目录，仍核对登记指纹。

~~~json
{"shots":[
  {"start":0,"end":45,"effect_id":"shotcraft-bubble-swarm-takeover","in":0.8,"title":"免费开源","title_y":0.2,"tall":{"focus":[0.46,0.5,1]}},
  {"start":45,"end":90,"effect_id":"shotcraft-paper-plane-messenger","in":0.9,"wide":{"caption_y":0.84}}
]}
~~~

帧从 0 起，含起点、不含终点。in 是素材入点秒数，示例共 90 帧，按本次时间轴调整。wide 与 tall 可各自指定独立 effect_id、固定取景 focus、字幕高度或固定裁切框 rect。检查器自动读取镜头表目录、直属输出子目录与 exports 下的输出记录。另用 `exclude_reports` 数组引用近期的 effects-used.json，路径相对镜头表。不要把用户姓名、产品名当作禁用画面的判定标准。原件许可或画面语义需另查。

~~~sh
python3 scripts/fx_guard.py --shots shots.json --mode wide --out 核对.json
~~~

## 混音与出片

音效 JSON 采用 `[{"file":"点击.wav","time":1.6,"gain_db":-8}]`，路径相对音效表，time 是节目内起点秒数。按瞬态与动作对齐，音量以原片听感为准。同步使用测拍时的歌曲与 offset。没有音效时省略 sfx，无音乐时省略 music、offset。已有终混可直接渲染。

~~~sh
python3 scripts/mix.py --voice 时间轴/voice.wav --music 伴奏.wav --offset 6.203 --sfx 音效.json --out 终混.wav
python3 scripts/render.py --plan 时间轴/plan.json --shots shots.json --mix 终混.wav --mode wide --out 草稿
~~~

默认短边 1080。上例只做横版。核验与渲染两条命令都按本次画幅显式指定 `--mode wide`（横版）、`--mode tall`（竖版）或 `--mode both`（明确需要两版时）。试算可用 `--short-edge 540`。字体用 `--font` 和 TTC 的 `--index`。输出附带 sources.json，里面可能有本机路径，仅用于内部复核。人工检查错误剪点、过小文字、色彩、字幕和实际发音。成片另交同轴 subtitles.srt 和原文。正文案例需要真实证据，脚本不会凭文件名确认真实性。
