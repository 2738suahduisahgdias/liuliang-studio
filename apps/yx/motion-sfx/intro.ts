// 逻辑尺寸 960 × 540。所有图案和时间点只取决于当前帧，允许倒放和定帧。
type Context = CanvasRenderingContext2D
const violet = '#ae9aff', gold = '#ffd350', orange = '#ff914f', white = '#fff9e8'
const dark = '#10111a', panel = '#10121b', edge = '#434452'
const colors = [violet, gold, orange]
const clamp = (u: number) => Math.max(0, Math.min(u, 1))
const mix = (a: number, b: number, u: number) => a + (b - a) * u
function ease(frame: number, start: number, end: number) {
  const u = clamp((frame - start) / (end - start))
  return u * u * (3 - 2 * u)
}
function rect(c: Context, x: number, y: number, w: number, h: number, r: number, color: string, stroke?: string) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = color
  c.fill()
  if (stroke) {
    c.lineWidth = 2
    c.strokeStyle = stroke
    c.stroke()
  }
}
function text(c: Context, value: string, x: number, y: number, size: number, color: string, width: number, heavy = false) {
  c.save()
  c.font = (heavy ? '900 ' + size + 'px "Arial Black"' : 'bold ' + size + 'px Menlo') + ', "PingFang SC", Arial, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  const m = c.measureText(value)
  c.translate(x, y)
  const scale = Math.min(1, width / Math.max(m.width, 1))
  c.scale(scale, scale)
  const baseline = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  c.fillStyle = color
  if (heavy) {
    c.lineJoin = 'round'
    c.lineWidth = size * .018
    c.strokeStyle = color
    c.strokeText(value, 0, baseline)
  }
  c.fillText(value, 0, baseline)
  c.restore()
}

// 20 × 16 枚波形。先沿错开的弧线穿行，再各自归到固定网格。
function field(c: Context, frame: number, rain: boolean) {
  const progress = ease(frame, 0, 25)
  const dim = ease(frame, 33, 42)
  const drift = Math.min(42, frame) * .042
  for (let i = 0; i < 320; i++) {
    const col = i % 20, row = Math.floor(i / 20)
    const tx = 43 + col * 46, ty = 30 + row * 32
    if (rain) {
      const light = clamp(progress * 320 - i)
      c.fillStyle = colors[(row + col * 2) % 3]
      c.globalAlpha = .2 + .8 * light
      c.fillRect(tx - 2.5, ty - 7, 5, 14)
      continue
    }
    const arrive = ease(frame, 18 + (row % 5), 38 + (col % 4))
    const phase = col * .24 + row * 1.83 + drift
    const x = mix(tx + 135 * Math.sin(phase), tx, arrive)
    const y = mix(270 + 172 * Math.sin(phase * .63) + (row - 7.5) * 12, ty, arrive)
    c.fillStyle = colors[(col + row * 2) % 3]
    c.globalAlpha = .78 - .5 * dim
    for (let j = 0; j < 11; j++) {
      const height = 4 + 14 * Math.pow(Math.cos(j * .39 + (i % 2) * 1.5), 2)
      c.fillRect(x + (j - 5) * 3, y - height / 2, 2, height)
    }
  }
  c.globalAlpha = 1
}

function tally(c: Context, frame: number, label: string, rain: boolean) {
  const [digits, caption] = label.split('|')
  const value = Number(digits.replace(/[,，]/g, ''))
  const goal = digits.trim() && Number.isFinite(value) ? Math.round(value) : 320
  field(c, frame, rain)
  if (!rain && frame < 22) {
    const k = ease(frame, 0, 5)
    if (!k) return
    c.translate(480, 270)
    c.scale(k, k)
    rect(c, -248, -94, 496, 188, 28, panel)
    text(c, caption || (goal === 320 ? '原创音效' : '总计'), 0, 0, 85, white, 425, true)
    return
  }
  const u = rain ? ease(frame, 0, 25) : ease(frame, 22, 41)
  const k = rain ? .91 : .12 + .88 * u
  c.translate(480, 270)
  c.scale(k, k)
  rect(c, -298, -179, 596, 358, 27, panel, gold)
  const sub = caption || (goal === 320 ? '个原创音效' : '')
  text(c, String(Math.round(u * goal)), 0, sub ? -30 : 0, 222, gold, 506, true)
  if (sub) text(c, sub, 0, 111, 37, white, 500, true)
}

function wipe(c: Context, frame: number, label: string) {
  const center = 480 + (frame - 8) * 191
  c.save()
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(center + 92, 0)
  c.lineTo(center - 92, 540)
  c.lineTo(0, 540)
  c.clip()
  text(c, label || 'SFX Kit', 480, 270, 159, gold, 810, true)
  c.restore()
  c.save()
  c.beginPath()
  c.moveTo(960, 0)
  c.lineTo(center + 92, 0)
  c.lineTo(center - 92, 540)
  c.lineTo(960, 540)
  c.clip()
  text(c, '320', 480, 270, 238, gold, 760, true)
  c.restore()
  c.beginPath()
  c.moveTo(center - 14, 0)
  c.lineTo(center + 198, 0)
  c.lineTo(center + 14, 540)
  c.lineTo(center - 198, 540)
  c.fillStyle = gold
  c.fill()
}

function snap(c: Context, frame: number, label: string) {
  text(c, label || 'AI 匹配音效', 480, 73, 57, white, 810, true)
  const targets = [14, 35, 55]
  const heads = [223, 436, 641]
  for (const [i, target] of targets.entries()) {
    const y = 156 + 107 * i
    const color = colors[i]
    rect(c, 52, y, 856, 93, 14, '#1a1c28', edge)
    text(c, ['扫描', '弹出', '吸附'][i], 131, y + 46, 28, color, 123)
    const x = mix(968, heads[i], ease(frame, target - 10, target))
    if (x > 960) continue
    rect(c, x, y + 12, 207, 69, 8, color)
    c.fillStyle = dark
    for (let j = 0; j < 63; j++) {
      const u = j / 62
      const envelope = [1 - u * .78, Math.exp(-u * 4), Math.exp(-u * 2.5)][i]
      const height = 3 + envelope * (31 + 10 * Math.cos(j * 1.68) + 11 * Math.sin(j * 1.22 + i))
      c.fillRect(x + 9 + 3 * j, y + 46 - height / 2, 2, height)
    }
    if (frame < target) continue
    c.save()
    c.translate(x, y + 3)
    c.rotate(Math.PI / 4)
    const k = 1 + .8 * (1 - ease(frame, target, target + 5))
    c.scale(k, k)
    rect(c, -5, -5, 10, 10, 1, white)
    c.restore()
  }
  const cursor = mix(80, 858, clamp(frame / 76))
  c.fillStyle = white
  c.fillRect(cursor - 1, 132, 2, 363)
  c.beginPath()
  c.moveTo(cursor - 12, 121)
  c.lineTo(cursor + 12, 121)
  c.lineTo(cursor, 140)
  c.fill()
}

function list(c: Context, frame: number, label: string) {
  const move = ease(frame, 30, 48)
  text(c, label || 'SFX Kit', 480, mix(270, 85, move), mix(151, 78, move), gold, 800, true)
  if (!move) return
  c.translate(0, (1 - move) * 414)
  rect(c, 60, 162, 840, 330, 18, panel, edge)
  const rows = [
    ['Whooshes', '9 WAV', '转场与移动'],
    ['Swishes and zips', '9 WAV', '快速切换'],
    ['Swipes', '6 WAV', '滑动操作'],
    ['Reverse whooshes', '6 WAV', '反向过渡']
  ]
  const active = frame < 50 ? -1 : Math.floor((frame - 50) / 19) % rows.length
  text(c, 'README.md', 157, 204, 23, white, 151)
  c.fillStyle = edge
  c.fillRect(93, 237, 774, 2)
  for (const [i, row] of rows.entries()) {
    const y = 279 + i * 54
    if (active === i) rect(c, 86, y - 22, 788, 44, 7, '#39334f')
    for (const [j, item] of row.entries()) {
      c.font = 'bold 22px Menlo, "PingFang SC", sans-serif'
      c.textAlign = j === 2 ? 'right' : 'left'
      c.textBaseline = 'middle'
      c.fillStyle = j ? white : violet
      c.fillText(item, [106, 459, 848][j], y)
    }
  }
}

function check(c: Context, frame: number, label: string) {
  const [title, left, right] = label.split('|')
  const original = !title || title === 'CC0'
  const badges = [left || (original ? '免费商用' : '确认'), right || (original ? '无需署名' : '完成')]
  const scale = 1.08 * ease(frame, 0, 5) - .08 * ease(frame, 5, 10)
  if (scale > 0) text(c, title || 'CC0', 480, 118, 112 * scale, gold, 783, true)
  rect(c, 103, 224, 754, 83, 14, panel, edge)
  text(c, original ? 'SFX Kit   /   CC0 1.0 Universal' : badges.join('   /   '), 480, 261, 26, violet, 686)
  c.fillStyle = gold
  c.fillRect(130, 291, 700 * ease(frame, 15, 43), 3)
  for (const [i, target] of [53, 79].entries()) {
    const enter = ease(frame, target - 5, target)
    if (!enter) continue
    const x = 144 + i * 357
    const y = 375 + (1 - enter) * 170
    rect(c, x, y, 315, 99, 21, i ? orange : gold)
    text(c, badges[i], x + 193, y + 50, 39, dark, 197, true)
    c.strokeStyle = dark
    c.lineWidth = 8
    c.lineCap = c.lineJoin = 'round'
    c.beginPath()
    c.moveTo(x + 32, y + 52)
    c.lineTo(x + 48, y + 66)
    c.lineTo(x + 77, y + 30)
    c.stroke()
  }
}

/** count、rain 支持「数字|单位」，check 支持「标题|左标签|右标签」。 */
export function intro(c: CanvasRenderingContext2D, id: string, t: number, label: string) {
  c.save()
  t = clamp(t)
  switch (id) {
    case 'count': tally(c, t * 90, label, false); break
    case 'wipe': wipe(c, t * 18, label); break
    case 'snap': snap(c, t * 76, label); break
    case 'index': list(c, t * 130, label); break
    case 'rain': tally(c, t * 53, label, true); break
    case 'check': check(c, t * 100, label); break
  }
  c.restore()
}
