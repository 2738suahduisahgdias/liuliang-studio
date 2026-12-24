declare const __KOUBO_STYLE__:string
type TemplateClip = { id: string; label: string; frames: number; poster: number; name: string }
const escapeHTML = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** 只嵌入当前条目的带声音轨和构建时的本地绘制脚本。 */
export function makeTemplate(clip: TemplateClip, trackDataURL: string, script: string): string {
  if (!/^data:video\/mp4;base64,[A-Za-z0-9+/]+=*$/.test(trackDataURL)) throw Error('预览文件格式异常')
  const name = escapeHTML(clip.name)
  return `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'">
<title>${name}</title>
<style>${__KOUBO_STYLE__}</style></head><body class="kb-editor">${makePanel(clip,trackDataURL)}<script>${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
}

export function makePanel(clip: TemplateClip, media: string) {
  const trackDataURL=escapeHTML(media)
  const name = escapeHTML(clip.name)
  const label = escapeHTML(clip.label)
  return `<div class="kb-layout">
<div class="kb-brand">刘量 · AI 导演工作台与视频特效动效素材库</div>
<header><h1>${name}</h1><small>口播文字动效　·　${(clip.frames / 30).toFixed(2)} 秒　·　30 fps</small></header>
<div class="layout">
<section aria-label="动效预览">
<canvas id="frame" aria-label="${name}预览" width="1920" height="1080" data-clip="${escapeHTML(clip.id)}" data-frames="${Number(clip.frames)}" data-poster="${Number(clip.poster)}"></canvas>
<video id="track" hidden playsinline preload="auto" src="${trackDataURL}"></video>
<div class="controls">
<div class="row timeline"><input aria-label="帧位置" id="seek" type="range" min="0" step="1"><span id="time"></span></div>
<div class="row">
<button id="play" class="primary">带声播放</button><button id="replay">从头重播</button>
<div id="speed" role="group" aria-label="预览速度">${[.5,1,1.5].map(rate =>
    `<button data-speed="${rate}" aria-pressed="${rate === 1}">${rate}×</button>`).join('')}</div></div></div>
</section>
<section aria-label="换字与导出"><aside>
<div><label for="label" class="caption">替换文字</label>
<input type="text" id="label" maxlength="64" value="${label}" placeholder="${label}" autocomplete="off">
<small class="hint">${clip.label.includes('|') ? '三行文字之间用 | 分隔。' : ''}清空输入框即可恢复原文。</small></div>
<label class="check"><input id="alpha" type="checkbox">透明背景预览</label>
<div class="exports">
<button id="export" class="primary">导出带声 MP4</button>
<button id="png">保存透明 PNG</button><button id="save">另存 HTML 模板</button>
<small>MP4 按原速和原底色导出，保留配套音效。PNG 保存当前帧。HTML 可离线继续换字。</small>
</div></aside></section>
</div>
<small id="status" role="status"></small>
<footer><span>采集自《听着舒服的口播提示音效分享》</span>
<span>视频编码工具 <a href="https://www.npmjs.com/package/mediabunny/v/1.62.0" rel="noreferrer">Mediabunny 1.62.0 源码</a> · <a href="https://mozilla.org/MPL/2.0/" rel="noreferrer">MPL 2.0</a></span></footer>
</div>`
}
