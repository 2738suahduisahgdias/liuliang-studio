# 声音设计

在技能目录运行。需要 Python 3、NumPy 和可用的 FFmpeg（含 ebur128）。本机可用以下命令。

```sh
~/.local/share/uv/tools/rea-video/bin/python -B scripts/score.py \
  --timeline /绝对路径/timeline.json --out /绝对路径/mix.wav --style silk --seed 271
```

- 时间线读根字段 `fps`、`frames`、`shots`。镜头以 `startFrame`、`endFrame` 指定帧段，含起点、不含终点，全片从 0 连续排到 `frames`。本工具为不超过 180 秒的短片设计。
- `silk` 用拨弦和持续弦乐，`airy` 用留白和钟声泛音，`pulse` 用电子短音和低鼓，`none` 仅做物声。改变非负整数 `--seed` 可换音调和细节。快速插镜合并乐句，长镜头内另起小节，结尾回到主和弦。旋律以合成乐器和有限和声生成，重要品牌可另写专曲或使用已获授权的录音。
- 默认从每镜 `sound` 的中文明确物声词里取第一个匹配类型，放在镜头首帧。含否定词会跳过，识别不全，**先核对镜头实际发生了什么，再设落点**。`--no-foley` 关闭所有物声。配乐内的节拍仍保留。

对齐杯沿轻碰和随后的注水，可在对应镜头中写入以下字段。写明 `foley` 即取代该镜的文字匹配，设为 `[]` 跳过该镜物声。修改时间线后重算 **全片绝对帧号**。

```json
{
  "startFrame": 48,
  "endFrame": 108,
  "foley": [
    {"type": "china", "frame": 54, "gain": 0.85},
    {"type": "pour", "frame": 64}
  ]
}
```

可选 `metal` 金属、`china` 瓷器、`rub` 摩擦、`pour` 连续注水、`drop` 一滴、`air` 蒸汽、`wind` 风、`thud` 低鼓、`click` 扣响。`gain` 大于 0 且至多 2，默认 1。连续物声按镜头余量与各自最长时长收束，敲击声自然衰减。无水滴动作时避免在注水后追加滴落声。

输出 48 kHz、24 位双声道 PCM 和同目录的 `mix.events.json`。文件已存在需另起名。事件数组的 `time` 以秒计，`event` 记录实际生成的和声段与物声。响度目标 `--lufs` 默认 −16，留出约 2.2 dB 真峰余量，短促拟音或极短片段可能低于目标。编码成片后重新测量并按原速听接缝、遮蔽、物声同步和收尾。需要配音时另做对白混音。
