// 帧号从 0 开始，进度取 (当前帧 - 入点) / 镜头帧数。每帧可独立重绘。
type Context = CanvasRenderingContext2D
const orange = '#ff914f', violet = '#ae9aff', gold = '#ffd350', cream = '#fff9e8', ink = '#10111a'
const tau = Math.PI * 2
const limit = (v: number) => Math.max(0, Math.min(1, v))
function ease(t: number, start: number, end: number) {
  const u = limit((t - start) / (end - start))
  return u * u * (3 - 2 * u)
}
function ring(c: Context, radius: number, width: number, color: string) {
  c.beginPath()
  c.arc(0, 0, radius, 0, tau)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function path(c: Context, ...xy: number[]) {
  c.beginPath()
  c.moveTo(xy[0], xy[1])
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1])
}
function word(c: Context, text: string, size: number, maxWidth: number, color: string) {
  c.save()
  c.font = '900 ' + size + 'px "Arial Black", "PingFang SC", Arial, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  const m = c.measureText(text)
  const scale = Math.min(1, maxWidth / Math.max(1, m.width))
  c.scale(scale, scale)
  const baseline = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  c.lineJoin = 'round'
  c.strokeStyle = c.fillStyle = color
  c.lineWidth = size * (/[\u3400-\u9fff]/.test(text) ? .014 : .023)
  c.strokeText(text, 0, baseline)
  c.fillText(text, 0, baseline)
  c.restore()
}

// 两组三色带的空隙保留原图。转场可让下一镜沿第一组色带的边缘露出。
function swipe(c: Context, t: number) {
  const front = (t - 17 / 28) * 3620
  for (const x of [front - 382, front + 52]) {
    for (const [i, color] of [gold, orange, violet].entries()) {
      const left = x + i * 110
      path(c, left + 98, -271, left + 209, -271, left + 13, 271, left - 98, 271)
      c.fillStyle = color
      c.fill()
    }
  }
  const center = -438 + 219 * t + 1160 * t * t - 405 * t ** 3
  c.lineWidth = 19
  c.strokeStyle = cream
  c.shadowColor = 'rgba(12,11,26,.22)'
  c.shadowBlur = 6
  c.shadowOffsetY = 3
  for (const x of [center - 120, center, center + 120]) {
    path(c, x - 29, -73, x + 32, 0, x - 29, 73)
    c.stroke()
  }
}

function tunnel(c: Context, t: number) {
  const push = ease(t, .14, 21 / 24)
  const zoom = 1 + 3.12 * push
  for (let i = 8; i >= 0; i--) {
    const w = 770 * Math.pow(.736, i) * zoom
    if (w > 1210) continue
    const h = w * .581
    const near = Math.min(ease(w, 38, 280), 1 - ease(w, 840, 1210))
    c.globalAlpha = near * (i === 1 || i === 2 ? .99 : .28 + .43 * ease(w, 130, 800))
    c.strokeStyle = i === 2 ? cream : i % 3 === 1 ? violet : '#908db9'
    c.lineWidth = 1.5 + w * .005
    c.beginPath()
    c.roundRect(-w / 2, -h / 2, w, h, w * .064)
    c.stroke()
  }
  c.globalAlpha = 1
  ring(c, 16 * zoom, 6.5, gold)
}

function pop(c: Context, t: number, label: string) {
  const burst = ease(t, .19, .43)
  const shrink = ease(t, 0, .37)
  if (shrink < 1) ring(c, 73 - 69 * shrink, 5, orange)
  if (burst === 0) return
  const x = 257 + 48 * burst + 39 * ease(t, .43, 1)
  const ray = 56 * Math.min(1, burst * 6)
  c.strokeStyle = cream
  c.lineWidth = 6
  for (const side of [-1, 1]) {
    for (const dy of [-1, 0, 1]) {
      path(c, side * x, 70 * dy, side * (x + ray), (70 + ray) * dy)
      c.stroke()
    }
  }
  const scale = 1.13 * burst - .16 * ease(t, .43, .61) + .03 * ease(t, .61, .78)
  c.scale(scale, scale)
  word(c, label || 'POP!', 190, 493, orange)
}

function bass(c: Context, t: number, label: string) {
  const beat = 20 / 36
  const after = Math.max(0, t - beat)
  // 振膜先向内蓄力，再做衰减振动。声波逐圈向外传播。
  const pulse = Math.cos(after * tau * 4) * Math.exp(-after * 7)
  const strength = t < beat ? -.5 * ease(t, .28, .46) + 1.5 * ease(t, .46, beat) : pulse
  for (let i = 0; i < 6; i++) {
    const wave = Math.exp(-Math.pow((after - i * .054) / .064, 2)) * ease(t, .49, beat)
    c.globalAlpha = .35 - .035 * i + wave * .57
    ring(c, 187 + 31 * i + 13 * wave + 3 * Math.cos(t * tau * 2 - i), 2 + 2.5 * wave, gold)
  }
  c.globalAlpha = 1
  const diaphragm = c.createRadialGradient(0, 0, 85, 0, 0, 162)
  diaphragm.addColorStop(0, '#080911')
  diaphragm.addColorStop(.65, '#333344')
  diaphragm.addColorStop(1, '#101019')
  c.fillStyle = diaphragm
  c.beginPath()
  c.arc(0, 0, 162, 0, tau)
  c.fill()
  ring(c, 159, 11, '#55566a')
  ring(c, 132 + 8 * strength, 12, '#434453')
  ring(c, 111 + 6 * strength, 4, '#161721')
  const scale = 1 + .13 * strength + .018 * Math.sin(t * tau * 3)
  c.scale(scale, scale)
  ring(c, 90, 3.6, gold)
  word(c, label || 'BASS', 46, 139, gold)
}

function collision(c: Context, t: number) {
  const hit = 14 / 25
  const approach = limit(t / hit)
  const rebound = limit((t - hit) / (1 - hit))
  const squeeze = ease(t, hit - .045, hit) - ease(t, hit, hit + .085)
  const size = 96 - squeeze * 7
  const offset = size + 270 * (1 - .57 * approach - .43 * approach ** 2) + 96 * (1 - (1 - rebound) ** 2)
  const lift = 12 * Math.sin(rebound * Math.PI)
  for (const side of [-1, 1]) {
    c.save()
    c.translate(side * offset, 0)
    c.beginPath()
    c.ellipse(0, 113, 98 - lift, 14, 0, 0, tau)
    c.fillStyle = 'rgba(0,0,0,.48)'
    c.fill()
    c.translate(0, -lift - 5 * squeeze)
    c.scale(size / 96, 1 + squeeze * .05)
    path(c, -96, -60, 0, -104, 96, -60, 0, -15)
    c.fillStyle = side < 0 ? '#d8cbff' : '#ffcc96'
    c.fill()
    path(c, -96, -61, 0, -16, 0, 104, -96, 59)
    c.fillStyle = side < 0 ? violet : orange
    c.fill()
    path(c, -1, -16, 96, -61, 96, 59, -1, 104)
    c.fillStyle = side < 0 ? '#6950a9' : '#ad4b20'
    c.fill()
    c.restore()
  }
  if (t < hit) return
  const radius = 13 + 167 * rebound
  c.lineWidth = 3.3
  c.globalAlpha = 1 - ease(rebound, .72, 1)
  for (let i = 0; i < 16; i++) {
    c.rotate(tau / 16)
    path(c, radius, 0, radius + (i % 2 ? 44 : 26), 0)
    c.strokeStyle = i % 2 ? '#d9caff' : violet
    c.stroke()
  }
}

function click(c: Context, t: number, label: string) {
  const hit = 13 / 24
  const hover = ease(t, .07, hit)
  const down = ease(t, .4, hit) - ease(t, hit, .77)
  const y = -23 + 32 * down
  const [before, after] = label.split('|')
  c.fillStyle = '#a2431d'
  c.beginPath()
  c.roundRect(-192, -68, 384, 149, 49)
  c.fill()
  c.fillStyle = t < hit ? orange : gold
  c.beginPath()
  c.roundRect(-192, y - 56, 384, 112, 49)
  c.fill()
  c.save()
  c.translate(0, y)
  word(c, t < hit ? before.trim() || 'CLICK' : after?.trim() || 'DONE', 58, 259, ink)
  c.restore()
  c.translate(295 - 218 * hover, 127 - 107 * hover + 10 * down)
  if (t >= hit) {
    c.globalAlpha = 1 - ease(t, .86, 1)
    ring(c, 9 + 142 * (t - hit) / (1 - hit), 3, cream)
    c.globalAlpha = 1
  }
  path(c, 0, 0, 89, 48, 54, 53, 82, 96, 60, 109, 32, 66, 12, 92)
  c.closePath()
  c.lineJoin = 'round'
  c.strokeStyle = ink
  c.lineWidth = 4
  c.fillStyle = cream
  c.fill()
  c.stroke()
}

/** 960 × 540 透明动效层。03、04 可改标题，06 可用「提交|完成」指定两态。 */
export function kinetic(c: CanvasRenderingContext2D, id: string, t: number, label: string) {
  c.save()
  c.translate(480, 270)
  t = limit(t)
  switch (id) {
    case '01': swipe(c, t); break
    case '02': tunnel(c, t); break
    case '03': pop(c, t, label); break
    case '04': bass(c, t, label); break
    case '05': collision(c, t); break
    case '06': click(c, t, label); break
  }
  c.restore()
}
