import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const root = dirname(fileURLToPath(import.meta.url))
const esbuild = createRequire(import.meta.url)('esbuild')

export const CATEGORIES = [
  'styles',
  'motion',
  'effects',
  'camera-light',
  'sounds',
  'engineering',
  'methods',
]

export const CATEGORY_LABELS = {
  styles: '视觉风格',
  motion: '动效设计',
  effects: '视频特效',
  'camera-light': '运镜光影',
  sounds: '音效',
  engineering: '工程模板',
  methods: '导演方法',
}

const CATEGORY_ALIASES = {
  styles: 'styles',
  style: 'styles',
  视觉风格: 'styles',
  风格: 'styles',
  motion: 'motion',
  动效设计: 'motion',
  动效: 'motion',
  effects: 'effects',
  effect: 'effects',
  'video-effects': 'effects',
  视频特效: 'effects',
  特效: 'effects',
  'camera-light': 'camera-light',
  camera: 'camera-light',
  运镜光影: 'camera-light',
  运镜: 'camera-light',
  光影: 'camera-light',
  sounds: 'sounds',
  sound: 'sounds',
  sfx: 'sounds',
  音效: 'sounds',
  声音: 'sounds',
  engineering: 'engineering',
  工程模板: 'engineering',
  工程: 'engineering',
  methods: 'methods',
  method: 'methods',
  director: 'methods',
  导演方法: 'methods',
  导演原则: 'methods',
  手法: 'methods',
}

function normalizeCategory(raw, fallback = 'styles') {
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase()
    if (CATEGORY_ALIASES[key]) return CATEGORY_ALIASES[key]
    if (CATEGORY_ALIASES[raw.trim()]) return CATEGORY_ALIASES[raw.trim()]
  }
  return CATEGORIES.includes(fallback) ? fallback : 'styles'
}

function sanitizeMediaPath(raw) {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (
    trimmed.startsWith('/Volumes/') ||
    trimmed.startsWith('/Users/') ||
    /^[A-Za-z]:[\\/]/.test(trimmed) ||
    trimmed.startsWith('\\\\')
  ) {
    return ''
  }
  return trimmed.replace(/^\/+/, '')
}

function extractPalette(raw) {
  if (Array.isArray(raw)) {
    return raw.map(v => String(v).trim()).filter(Boolean)
  }
  if (typeof raw === 'string') {
    const hexes = raw.match(/#[0-9A-Fa-f]{3,8}\b/g)
    if (hexes && hexes.length) return [...new Set(hexes)]
  }
  return []
}

function normalizeTags(raw, extras = []) {
  const list = []
  const push = val => {
    if (!val) return
    if (Array.isArray(val)) {
      for (const item of val) push(item)
      return
    }
    const text = String(val).trim()
    if (!text) return
    for (const part of text.split(/[,\s，、|/]+/)) {
      const token = part.trim()
      if (token && !list.includes(token)) list.push(token)
    }
  }
  push(raw)
  for (const extra of extras) push(extra)
  return list.slice(0, 24)
}

function normalizeItem(raw, defaults = {}) {
  const id = String(raw.id || defaults.id || '').trim()
  if (!id) return null

  const category = normalizeCategory(raw.category || defaults.category, defaults.category || 'styles')
  const categoryLabel = CATEGORY_LABELS[category]
  const fields = raw.fields && typeof raw.fields === 'object' ? raw.fields : {}
  const preview = raw.preview && typeof raw.preview === 'object' ? raw.preview : {}

  const posterUrl = String(
    raw.posterUrl || preview.posterUrl || raw.imageUrl || defaults.posterUrl || ''
  ).trim()
  const previewUrl = String(
    raw.previewUrl || preview.previewUrl || defaults.previewUrl || ''
  ).trim()

  const rawMediaKind = String(raw.mediaKind || defaults.mediaKind || '').trim().toLowerCase()
  const hasVideo =
    typeof raw.hasVideo === 'boolean'
      ? raw.hasVideo
      : rawMediaKind === 'video' || /\.(mp4|webm|mov)(\?|$|#)/i.test(previewUrl)
  const mediaKind = rawMediaKind || (hasVideo ? 'video' : category === 'sounds' ? 'audio' : 'image')

  const mediaPath = sanitizeMediaPath(
    raw.mediaPath || defaults.mediaPath || (previewUrl.startsWith('/') ? previewUrl : posterUrl.startsWith('/') ? posterUrl : '')
  )

  const name = String(raw.name || raw.title || id).trim()
  const summary = String(raw.summary || fields.visualFeatures || name).trim()
  const prompt = String(raw.prompt || summary).trim()
  const sourceType = String(raw.sourceType || defaults.sourceType || 'liuliang-builtin').trim()
  const sourceCategory = String(
    raw.sourceCategory || fields.styleCategory || defaults.sourceCategory || categoryLabel
  ).trim()
  const license = String(
    raw.license || raw.engineering?.license || defaults.license || 'AGPL-3.0'
  ).trim()
  const sourceUrl = String(raw.sourceUrl || defaults.sourceUrl || '').trim()

  const palette = extractPalette(raw.palette ?? fields.palette)
  const tags = normalizeTags(raw.tags, [
    sourceCategory,
    raw.sourceSubcategory,
    raw.usageGroup,
    raw.pattern,
    defaults.tag,
  ])

  return {
    id,
    name,
    category,
    categoryLabel,
    sourceType,
    sourceCategory,
    summary,
    prompt,
    palette,
    tags,
    hasVideo,
    mediaKind,
    posterUrl,
    previewUrl,
    mediaPath,
    license,
    sourceUrl,
  }
}

async function importTsModule(relPath) {
  const absPath = resolve(root, relPath)
  const result = esbuild.buildSync({
    entryPoints: [absPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    alias: { '@': join(root, 'src') },
  })
  const code = result.outputFiles[0].text
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`
  return import(dataUrl)
}

function loadVaultCatalogs(vaultDir) {
  const entries = []
  if (!existsSync(vaultDir)) return entries

  const catalogFiles = [
    ['styles.json', 'styles', 'vault-styles'],
    ['lens.json', 'camera-light', 'lieflat-lens'],
    ['shotcraft.json', 'motion', 'video-shotcraft'],
    ['effects.json', 'effects', 'video-effects'],
    ['sounds.json', 'sounds', 'vault-sounds'],
    ['engineering.json', 'engineering', 'engineering'],
    ['methods.json', 'methods', 'vault-methods'],
  ]

  for (const [filename, fallbackCategory, defaultSourceType] of catalogFiles) {
    const filePath = join(vaultDir, filename)
    if (!existsSync(filePath)) continue
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
      if (!Array.isArray(parsed)) continue
      for (const raw of parsed) {
        if (!raw || typeof raw !== 'object') continue
        if (filename === 'effects.json' && raw.code && !raw.id) {
          const code = String(raw.code).trim()
          const steps = Array.isArray(raw.steps) ? raw.steps : []
          entries.push(
            normalizeItem(
              {
                id: `travel-film-${code}`,
                name: raw.name || code,
                category: 'effects',
                sourceType: 'video-effects',
                sourceCategory: raw.group || '视频特效',
                summary: raw.observation || raw.usage || raw.name || code,
                prompt: [
                  `用我的素材制作「${raw.name || code}」。`,
                  ...steps.map((s, idx) => `${idx + 1}. ${s}`),
                ].join('\n'),
                tags: [raw.group, raw.method, '视频特效'].filter(Boolean),
                hasVideo: true,
                mediaKind: 'video',
                posterUrl: `/assets/yingxu-travel-fx/${code}.jpg`,
                previewUrl: `/assets/yingxu-travel-fx/${code}.mp4`,
                mediaPath: `assets/yingxu-travel-fx/${code}.mp4`,
                license: '见来源仓库许可说明',
                sourceUrl: '',
              },
              { category: 'effects' }
            )
          )
          continue
        }
        const normalized = normalizeItem(raw, {
          category: fallbackCategory,
          sourceType: defaultSourceType,
          license: '见来源仓库许可说明',
        })
        if (normalized) entries.push(normalized)
      }
    } catch {
      // Ignore malformed optional vault files during static build
    }
  }
  return entries
}

export async function buildLibraryIndex({ includeVault = true } = {}) {
  const prevWindow = globalThis.window
  globalThis.window = { __library: {} }
  let localCardsMod
  let directorMod
  let craftMod
  let presetsMod
  try {
    localCardsMod = await importTsModule('src/pages/localCards.ts')
    directorMod = await importTsModule('src/pages/directorLibraryData.ts')
    craftMod = await importTsModule('directorCraft.ts')
    presetsMod = await importTsModule('directorPresets.ts')
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window
    } else {
      globalThis.window = prevWindow
    }
  }

  const collected = []

  // 1. Built-in visual recipes from src/pages/localCards.ts
  for (const item of localCardsMod.localCards || []) {
    const normalized = normalizeItem(item, {
      sourceType: 'liuliang-visual-recipe',
      license: 'AGPL-3.0',
    })
    if (normalized) collected.push(normalized)
  }

  // 2. Built-in director principles from src/pages/directorLibraryData.ts
  for (const item of directorMod.directorItems || []) {
    const normalized = normalizeItem(item, {
      category: 'methods',
      sourceType: 'lieflat-code-video',
      license: '见来源仓库许可说明',
    })
    if (normalized) collected.push(normalized)
  }

  // 3. Built-in director craft methods from directorCraft.ts
  for (const craft of craftMod.crafts || []) {
    const promptParts = [
      craft.summary,
      craft.when ? `适用时机：${craft.when}` : '',
      craft.do ? `执行方法：${craft.do}` : '',
      craft.avoid ? `禁止项：${craft.avoid}` : '',
      craft.check ? `核对标准：${craft.check}` : '',
    ].filter(Boolean)
    const normalized = normalizeItem(
      {
        id: `craft-${craft.id}`,
        name: craft.name,
        category: 'methods',
        sourceType: 'liuliang-director-craft',
        sourceCategory: `导演手法 · ${craft.group}`,
        summary: craft.summary,
        prompt: promptParts.join('\n'),
        tags: [craft.group, ...(craft.terms ? craft.terms.split(/\s+/) : [])],
        hasVideo: false,
        mediaKind: 'image',
        posterUrl: '',
        previewUrl: '',
        mediaPath: '',
        license: 'AGPL-3.0',
        sourceUrl: craft.url || '',
      },
      { category: 'methods' }
    )
    if (normalized) collected.push(normalized)
  }

  // 4. Built-in director presets from directorPresets.ts
  for (const preset of presetsMod.presets || []) {
    const beatKeywords = (preset.beats || []).flatMap(b => b.keywords || [])
    const beatSummary = (preset.beats || []).map((b, i) => `${i + 1}. ${b.title}：${b.purpose}`).join('\n')
    const normalized = normalizeItem(
      {
        id: `preset-${preset.id}`,
        name: `片型模板 · ${preset.name}`,
        category: 'methods',
        sourceType: 'liuliang-director-preset',
        sourceCategory: '分镜片型模板',
        summary: `${preset.principle}（示例：${preset.example}）`,
        prompt: [`片型：${preset.name}`, `原则：${preset.principle}`, `语气：${preset.tone}`, beatSummary].join('\n'),
        tags: [preset.name, ...beatKeywords.slice(0, 12)],
        hasVideo: false,
        mediaKind: 'image',
        posterUrl: '',
        previewUrl: '',
        mediaPath: '',
        license: 'AGPL-3.0',
        sourceUrl: '',
      },
      { category: 'methods' }
    )
    if (normalized) collected.push(normalized)
  }

  // 5. Optional vault JSON catalogs (only when includeVault is true)
  if (includeVault) {
    collected.push(...loadVaultCatalogs(join(root, '素材')))
  }

  // Deduplicate by id (preserve first occurrence)
  const seen = new Set()
  const items = []
  for (const item of collected) {
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }

  const byCategory = Object.fromEntries(CATEGORIES.map(cat => [cat, 0]))
  for (const item of items) {
    if (item.category in byCategory) {
      byCategory[item.category] += 1
    }
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    counts: {
      total: items.length,
      byCategory,
    },
    items,
  }
}

export async function exportLibraryIndex() {
  const localWebDir = join(root, '.local', 'web')
  mkdirSync(localWebDir, { recursive: true })

  // Local runtime index (includes vault catalogs if present)
  const runtimeIndex = await buildLibraryIndex({ includeVault: true })
  const runtimePath = join(localWebDir, 'library-index.json')
  writeFileSync(runtimePath, JSON.stringify(runtimeIndex, null, 2) + '\n', 'utf8')

  // Version-controlled static baseline (built-in open-source catalog only, no private vault leaks)
  const baselineIndex = await buildLibraryIndex({ includeVault: false })
  const baselinePath = join(root, 'library-index.json')
  writeFileSync(baselinePath, JSON.stringify(baselineIndex, null, 2) + '\n', 'utf8')

  return { runtimeIndex, baselineIndex, runtimePath, baselinePath }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { runtimeIndex, runtimePath, baselinePath } = await exportLibraryIndex()
  console.log(
    `Exported library-index.json (schemaVersion=${runtimeIndex.schemaVersion}, total=${runtimeIndex.counts.total}) -> ${runtimePath} & ${baselinePath}`
  )
}
