// 960 × 540 逻辑画布。所有位移均从镜头进度求值，暂停、倒放和拖动不依赖前一帧。
type Context = CanvasRenderingContext2D
const { PI, sin, cos } = Math
const paper = '#fff9e8'
const violet = '#ae9aff'
const orange = '#ff914f'
const yellow = '#ffd350'
const ink = '#40346c'
const font = '900 112px "Arial Black", "PingFang SC", sans-serif'

function ramp(t: number, a: number, b: number) {
  const f = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return f * f * (3 - 2 * f)
}

function box(c: Context, x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

function page(c: Context, left: boolean, label: string, writing: boolean) {
  const x = left ? 165 : 481
  const tint = c.createLinearGradient(480, 0, left ? 164 : 796, 0)
  tint.addColorStop(0, '#ded2b9')
  tint.addColorStop(.07, '#f6efd9')
  tint.addColorStop(1, paper)
  box(c, x, 96, 314, 328, 8, tint)
  c.fillStyle = '#dcd3bc'
  for (let i = 0; i < 8; i++) c.fillRect(x + 24, 135 + 36 * i, 266, 1.6)
  if (left) {
    c.font = font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = writing ? ink : '#15141a'
    c.fillText(label || (writing ? 'SFX' : 'Aa'), 322, 268, 255)
  }
}

function turn(c: Context, t: number) {
  const angle = PI * ramp(t, .51, 1)
  const lift = sin(angle)
  const edge = 314 * cos(angle) - 12 * lift
  // 纸张以书脊为轴转动，纵向轻微透视，靠外沿的纸面先抬起。
  const x = (u: number) => 480 + edge * u * (1 + .18 * lift * (1 - u))
  const y = (u: number, v: number) => 96 + v + lift * u * (-66 + .097 * v) - 35 * lift * u * (1 - u)
  const line = (v: number, back = false, margin = 0) => {
    for (let j = 0; j <= 24; j++) {
      const u = margin + (1 - 2 * margin) * (back ? 1 - j / 24 : j / 24)
      c.lineTo(x(u), y(u, v))
    }
  }
  c.beginPath()
  line(0)
  line(328, true)
  c.closePath()
  const tint = c.createLinearGradient(480, 0, x(1), y(1, 0) - 96)
  tint.addColorStop(0, '#e7dec9')
  tint.addColorStop(.12, paper)
  tint.addColorStop(.68, '#fffef4')
  tint.addColorStop(1, paper)
  c.save()
  c.fillStyle = tint
  c.shadowColor = '#462d1c55'
  c.shadowBlur = 2 + 14 * lift
  c.shadowOffsetY = 3 + 14 * lift
  c.fill()
  c.restore()
  c.strokeStyle = '#d4c9b3'
  c.lineWidth = 1.5
  c.stroke()
  for (let i = 0; i < 8; i++) {
    c.beginPath()
    line(39 + i * 36, false, .076)
    c.stroke()
  }
}

function pencil(c: Context, t: number) {
  const end = ramp(t, .09, .84)
  const x = (u: number) => 507 + 250 * u
  const y = (u: number) => 276 - 30 * u - (5 + 34 * sin(PI * u) ** 2) * sin(9 * PI * u)
  c.beginPath()
  c.moveTo(x(0), y(0))
  for (let i = 1; i < end * 200; i++) c.lineTo(x(i / 200), y(i / 200))
  c.lineTo(x(end), y(end))
  c.lineWidth = 5
  c.lineCap = 'round'
  c.strokeStyle = ink
  c.stroke()

  // 笔尖与曲线共用同一个坐标函数，收笔时沿纸面抬离。
  const lift = 13 * ramp(t, .85, .97)
  c.translate(x(end) + .5 * lift, y(end) - lift)
  c.rotate(.61 + .045 * sin(9 * PI * end))
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(-17, -41)
  c.lineTo(17, -41)
  c.closePath()
  c.fillStyle = '#161421'
  c.fill()
  box(c, -17, -220, 34, 180, 2, orange)
  c.fillStyle = '#ffb775'
  c.fillRect(-17, -218, 6, 178)
  c.fillStyle = '#e67438'
  c.fillRect(12, -218, 5, 178)
}

function notebook(c: Context, t: number, label: string, writing: boolean) {
  c.save()
  c.shadowColor = '#05020e8c'
  c.shadowBlur = 23
  c.shadowOffsetY = 16
  box(c, 145, 119, 670, 345, 21, '#5e4b92')
  c.restore()
  box(c, 145, 105, 670, 344, 21, violet)
  box(c, 165, 105, 630, 327, 9, '#cfc0a3')
  page(c, true, label, writing)
  page(c, false, label, writing)
  if (writing) pencil(c, t)
  else turn(c, t)
}

function phone(c: Context, t: number) {
  const phase = t < .5 ? t : t - .62
  const pulse = ramp(phase, 0, .035) * (1 - ramp(phase, .31, .38))
  const cycle = phase * PI * 31
  const shift = pulse * sin(cycle)
  c.translate(480, 270)
  c.lineWidth = 6
  c.lineCap = 'round'
  c.strokeStyle = orange
  for (let i = 0; i < 4; i++) {
    const wave = pulse * (.7 + .3 * sin(cycle * .5 - i))
    const r = 139 + 39 * i + wave * (10 + i * 12)
    const spread = .44 + .08 * wave
    c.globalAlpha = .33 + .67 * wave
    for (const side of [0, PI]) {
      c.beginPath()
      c.arc(0, 0, r, side - spread, side + spread)
      c.stroke()
    }
  }
  c.globalAlpha = 1
  c.translate(10 * shift, 2 * pulse * cos(cycle))
  c.rotate(.027 * shift)
  box(c, -114, -201, 228, 402, 41, '#c4b9e8')
  box(c, -111, -198, 222, 396, 39, '#0d0c16')
  const screen = c.createLinearGradient(0, -185, 0, 190)
  screen.addColorStop(0, '#59478b')
  screen.addColorStop(1, '#392d62')
  box(c, -104, -191, 208, 382, 33, screen)
  box(c, -32, -181, 64, 14, 7, '#141120')
  box(c, -31, 174, 62, 4, 2, '#e4daff85')
  for (let i = -11; i <= 11; i++) {
    const amplitude = .65 + .35 * cos(i * 1.73 + cycle * .56)
    const h = 9 + (1 - Math.abs(i) / 12) * (23 + 115 * amplitude * pulse)
    box(c, i * 8 - 2.6, -h / 2, 5.2, h, 2.6, yellow)
  }
}

// 每次换字时才重新取样。按列分配粒子位置，让声波按阅读顺序向字形收拢。
function letterMask(label: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 408
  const g = canvas.getContext('2d')!
  g.font = font.replace('112px', '190px')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = paper
  g.fillText(label, 480, 225, 802)
  const data = g.getImageData(0, 0, 960, 408).data
  let seed = 1311
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const points = []
  for (let x = 0; x < 960; x += 5) {
    for (let y = 0; y < 408; y += 5) {
      if (data[(y * 960 + x) * 4 + 3] < 128) continue
      points.push({ x, y, scatter: random() - .5, depth: random(), color: Math.floor(random() * 4) })
    }
  }
  return { label, canvas, points }
}

let lastMask: ReturnType<typeof letterMask> | undefined
function outro(c: Context, t: number, label: string) {
  if (lastMask?.label !== label) lastMask = letterMask(label)
  const { canvas, points } = lastMask
  const colors = [violet, yellow, orange, paper]
  const settled = ramp(t, .12, .45)
  c.globalAlpha = settled
  c.drawImage(canvas, 0, 0)
  c.globalAlpha = 1 - ramp(t, .38, .47)
  if (t < .47) points.forEach((p, i) => {
    const u = i / points.length
    const start = .115 + .215 * u + .045 * p.depth
    const k = ramp(t, start, start + .098)
    const phase = 2 * PI * (u * 3.28 - t * 4.45)
    const a = 65 + (p.depth - .5) * 89
    const x = 61 + 838 * u + p.scatter * 10
    const y = 219 + a * sin(phase) + p.scatter * 70
    const r = 1.3 + 1.1 * p.depth
    c.fillStyle = k > .84 ? paper : colors[p.color]
    c.fillRect(x + (p.x - x) * k - r, y + (p.y - y) * k - r, r * 2, r * 2)
  })
  c.globalAlpha = 1
  for (let i = 0; i < 144; i++) {
    const phase = i * PI / 48
    const h = 8 + 61 * Math.abs(sin(phase * 3 + t * 5 * PI) * cos(phase * 2 - t * 4 * PI))
    box(c, 121 + i * 5, 418 - h / 2, 3, h, 1.5, colors[Math.floor(i / 48)])
  }
}

export function foley(c: CanvasRenderingContext2D, id: string, t: number, label: string) {
  c.save()
  if (id === '07' || id === '08') notebook(c, t, label.trim(), id === '08')
  if (id === '09') phone(c, t)
  if (id === 'outro') outro(c, t, label.trim() || 'MOTION')
  c.restore()
}
