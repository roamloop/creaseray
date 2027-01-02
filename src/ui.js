import { icon } from './icons.js'
import { t } from './i18n.js'
import { asset, archive } from './assets.js'
export const $ = id => document.getElementById(id)
export const all = s => Array.from(document.querySelectorAll(s))
const text = key => `<span data-word="${key}">${t(key)}</span>`
function label(key) {
  return `data-tip="${key}" aria-label="${t(key)}" title="${t(key)}"`
}
const close = () => `<button class="plain small" data-dismiss ${label('close')}>${icon('close')}</button>`
export const ranges = {
  relief: [0, 170, 1, '%'],
  breakout: [0, 155, 1, '%'],
  angle: [65, 135, 1, '°'],
  scale: [50, 144, 1, '%'],
  x: [-170, 170, 1, ''],
  y: [-110, 110, 1, ''],
  zoom: [75, 145, 1, '%']
}
function slider(id) {
  const [min, max, step] = ranges[id]
  return `<div class="slider"><label for="${id}">${text(id)}<output for="${id}" id="${id}-value"></output></label>
   <input id="${id}" data-var="${id}" min="${min}" max="${max}" step="${step}" type="range"></div>`
}
export function readSliders(state) {
  for (const [id, [min, max, , ext]] of Object.entries(ranges)) {
    const v = Math.round(state[id] * (id === 'angle' ? 1 : 100))
    $(id).value = v
    $(id).style.setProperty('--part', ((v - min) / (max - min)) * 100 + '%')
    $(id + '-value').value = (v > 0 && !ext ? '+' : '') + v + ext
  }
}
function preset(id, suffix) {
  return `<button class="menu-row" data-save="${id}">
 <i>${icon(id)}</i>
 <span>${text(id)}<small>${text(id + 'Note')}</small></span>
 <span class="format">${suffix}</span></button>`
}
export function shell() {
  $('ui').innerHTML = `
   <header class="top">
     <div class="brand"><img src="${asset('mark.svg')}" alt="" width="31" height="31"/>CreaseRay</div>
     <div class="actions">
       <button id="lang" ${label('language')}>${icon('globe')}${text('lang')}</button>
       <div class="formats">
         <div class="modes panel" role="group" data-label="view">
           <button data-mode="free" aria-pressed="true">${icon('fit')}${text('studio')}</button>
           <button data-mode="vertical" aria-pressed="false" ${label('vertical')}>${icon('vertical')}9:16</button>
           <button data-mode="wide" aria-pressed="false" ${label('wide')}>${icon('wide')}16:9</button>
         </div>
         <button id="fold-print" class="panel" data-toggle="save-menu" aria-controls="save-menu" aria-expanded="false">${icon('fold')}${text('foldPrint')}</button>
       </div>
       <div class="export-control">
        <button id="quick" data-tip="hintVideo">${icon('export')}${text('export')}</button>
        <button id="more" aria-haspopup="true" aria-expanded="false" aria-controls="save-menu" data-toggle="save-menu" ${label('more')}>${icon('down')}</button>
       </div>
     </div>
   </header>
   <section id="save-menu" class="panel popup" hidden data-label="select">
      <div class="menu-title"><span class="export-only">${text('clip')}</span><span class="print-only">${text('foldTitle')}</span>${close()}</div>
      <div class="export-only">
        ${preset('vertical', '9:16')}${preset('wide', '16:9')}${preset('gif', 'GIF')}${preset('still', 'PNG')}
        <div class="menu-title alt">${text('physical')}<span class="eye-label">${text('designEye')}</span></div>
      </div>
      <div id="plate-view">
       <canvas id="plate" width="624" height="290" data-label="designEye" role="img"></canvas>
       <span id="plate-status" role="status"></span>
       <label><input id="plate-phase" type="range" min="0" max="6000" step="1" data-label="plateTime"><output id="plate-clock" for="plate-phase"></output></label>
      </div>
      <div class="paper-options">${preset('fold', 'PDF')}${preset('letter', 'PDF')}</div>
      <div class="export-only">
        ${preset('strip', 'PNG')}${preset('stripLoop', text('seconds6'))}${preset('rig', 'JSON')}
        <div class="menu-title alt">${text('editable')}</div>
        ${preset('project', 'HTML')}
        ${archive ? '' : preset('measure', '↗')}
      </div>
      <p class="print-only">${text('foldGuide')}</p>
   </section>
   <div class="bottom">
    ${archive ? '' : `<button id="refine-mask" class="panel" hidden>${icon('refine')}${text('refineMask')}</button>`}
    <div id="hint">${icon('orbit')}${text('orbit')}</div>
    <section id="locations" class="panel popup" hidden data-label="stage">
      <div class="menu-title">${text('stage')}${close()}</div>
      ${['night', 'dusk', 'gallery']
        .map(
          id => `<button data-location="${id}" class="menu-row">
      <img width="68" height="44" src="${asset('art/' + id + '-stage.webp')}" alt="">${text(id + 'Long')}${icon('yes')}</button>`
        )
        .join('')}
    </section>
    <section id="tune" class="panel popup" hidden data-label="adjust">
       <div class="tune-title">${text('adjust')}<button id="restore">${text('reset')}</button>${close()}</div>
       ${slider('relief')}${slider('breakout')}${slider('angle')}
       <div id="photo-settings" hidden>
         <label>${text('photoSetting')}<input type="checkbox" id="backdrop" checked></label>
         <label>${text('include')}<input type="checkbox" id="whole"></label>
         <button id="forget">${text('forget')}</button>
       </div>
       <details id="composition"><summary>${text('layout')}${icon('down')}</summary>
       ${slider('scale')}${slider('x')}${slider('y')}${slider('zoom')}
       </details>
    </section>
    <div id="progress" class="panel floating" role="status" aria-live="polite" hidden>
       <div class="info"><strong id="task"></strong><output id="pct"></output><button id="cancel" class="small" ${label('cancel')}>${icon('close')}</button></div>
       <progress max="100" value="0" id="meter"></progress><small id="detail"></small>
    </div>
    <div id="toast" class="panel floating" role="status" hidden><span id="note"></span><button id="follow" hidden></button>${close()}</div>
    <div id="dock" class="panel" role="group" data-label="tools">
     <div class="dock-row">
       <button id="open" ${import.meta.env.MODE === 'pages' ? `aria-describedby="disclosure" ${label('uploadPrompt')}` : label(archive ? 'offlineDrop' : 'uploadPrompt')}>${icon('plus')}${text('open')}</button>
       <div class="samples" role="group" data-label="examples">
       ${['silk', 'frame', 'iris'].map(id => `<button class="thumbnail ${id}" data-art="${id}" ${label(id)}><img alt="" draggable="false" src="${asset('art/' + id + '-sm.webp')}"/></button>`).join('')}
       <button id="personal" hidden class="thumbnail" data-art="photo" ${label('photo')}><canvas aria-hidden="true" width="112" height="88"></canvas></button>
       </div>
       <div class="sep"></div>
       <button id="stage" data-toggle="locations" aria-controls="locations" aria-expanded="false" ${label('stage')}>${icon('stage')}<span id="place"></span>${icon('up')}</button>
       <button id="settings" data-toggle="tune" aria-expanded="false" aria-controls="tune" ${label('adjust')}>${icon('sliders')}${text('adjust')}</button>
     </div>
     <div class="transport">
       <button id="play" class="plain small"></button>
       <time id="clock">0:00</time>
       <input id="seek" type="range" min="0" max="6000" step="1" value="0" data-label="timeline"/>
       <time>0:06</time>
       <button id="reset-view" class="plain small" ${label('resetView')}>${icon('reset')}</button>
     </div>
     ${import.meta.env.MODE === 'pages' ? `<div id="disclosure">${text('firstPhoto')}<button id="got-it" class="plain small" ${label('close')}>${icon('close')}</button></div>` : ''}
    </div>
   </div>
   <input id="file" type="file" hidden accept="image/png,image/jpeg,image/webp,image/avif,image/bmp,.html,.htm${archive ? '' : ',.obj'}">
   <div id="drag" hidden>${icon('upload')}<strong>${text('drop')}</strong>${text(archive ? 'offlineDrop' : 'dropHint')}</div>
   <div id="fatal" class="panel" hidden><p id="reason"></p><button id="reload">${text('reload')}</button></div>
 `
}
export function translate() {
  all('[data-word]').forEach(el => (el.textContent = t(el.dataset.word)))
  all('[data-tip]').forEach(el => {
    el.title = t(el.dataset.tip)
    el.setAttribute('aria-label', el.title)
  })
  all('[data-label]').forEach(el => el.setAttribute('aria-label', t(el.dataset.label)))
}
export function transport(playing) {
  $('play').innerHTML = icon(playing ? 'pause' : 'play')
  $('play').title = t(playing ? 'pause' : 'play')
  $('play').setAttribute('aria-label', $('play').title)
}
export function timeline(phase) {
  $('seek').value = Math.round(phase * 6000)
  $('seek').style.setProperty('--part', phase * 100 + '%')
  $('clock').textContent = '0:0' + Math.floor(phase * 6)
}
export function displayState(state, art, mode) {
  $('place').textContent = t(state.stage)
  $('quick').dataset.tip = mode === 'wide' ? 'hintWide' : 'hintVideo'
  $('quick').title = t($('quick').dataset.tip)
  $('quick').setAttribute('aria-label', $('quick').title)
  $('photo-settings').hidden = art !== 'photo'
  if (!archive) $('refine-mask').hidden = art !== 'photo' || state.whole
  $('backdrop').checked = state.background
  $('whole').checked = state.whole
  all('button[data-mode]').forEach(n => n.setAttribute('aria-pressed', n.dataset.mode === mode))
  all('[data-location]').forEach(n => n.setAttribute('aria-pressed', n.dataset.location === state.stage))
  all('button[data-art]').forEach(n => n.setAttribute('aria-pressed', n.dataset.art === art))
  readSliders(state)
}
