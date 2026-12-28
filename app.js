/* ══════════════════════════════════════════════════
   ConvertX — Fast Local Video / Audio / Image Converter
   Powered by FFmpeg.wasm (single-thread, GitHub Pages ready) + HTML5 Canvas
══════════════════════════════════════════════════ */

const CORE_BASE_URL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';

const VIDEO_FMTS = ['mp4', 'webm', 'mov', 'mkv'];
const AUDIO_FMTS = ['mp3', 'wav', 'm4a', 'ogg', 'flac'];
const IMAGE_FMTS = ['png', 'jpg', 'webp', 'bmp'];
const ALL_TARGET_FMTS = [...VIDEO_FMTS, 'gif', ...AUDIO_FMTS, ...IMAGE_FMTS];

const MIME_MAP = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  bmp: 'image/bmp',
};

const $ = id => document.getElementById(id);

const state = {
  items: [],
  ffmpeg: null,
  ffmpegLoading: null,
  activeItemId: null,
  editingOptId: null,
};

// ── Utility Helpers ────────────────────────────────
function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
function getExt(name) {
  const m = /\.([^.]+)$/.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}
function baseName(name) {
  return (name || 'file').replace(/\.[^.]+$/, '');
}
function kindOfExt(ext) {
  if (ext === 'gif') return 'video';
  if (['mp4', 'webm', 'mov', 'mkv', 'avi', 'flv', 'wmv', 'm4v', '3gp'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'wma', 'opus'].includes(ext)) return 'audio';
  if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'avif'].includes(ext)) return 'image';
  return 'video';
}
function formatBytes(bytes) {
  if (!bytes || bytes < 1) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0, val = bytes;
  while (val >= 1024 && idx < units.length - 1) { val /= 1024; idx++; }
  return `${val.toFixed(val >= 10 || idx === 0 ? 1 : 2)} ${units[idx]}`;
}
function defaultOptions() {
  return {
    // Video
    speed: 'ultrafast', // 'copy' | 'ultrafast' | 'veryfast' | 'medium'
    resolution: 'orig', // 'orig' | '1080' | '720' | '480' | '360'
    crf: 23,
    fps: 'orig',
    audioMode: 'aac192', // 'aac192' | 'aac128' | 'copy' | 'mute'
    trimStart: '',
    trimEnd: '',
    // Audio
    audioBitrate: '192k',
    sampleRate: '48000',
    channels: '2',
    // GIF
    gifWidth: '480',
    gifFps: '12',
    // Image
    imgQuality: 90,
    imgMaxWidth: 'orig',
  };
}
function targetChoicesFor(fromExt) {
  const kind = kindOfExt(fromExt);
  if (kind === 'image') return [...IMAGE_FMTS];
  if (kind === 'audio') return [...AUDIO_FMTS];
  return [...VIDEO_FMTS, 'gif', ...AUDIO_FMTS];
}
function pickDefaultTarget(fromExt) {
  const preferred = $('toFormat').value;
  const choices = targetChoicesFor(fromExt);
  if (preferred && choices.includes(preferred) && preferred !== fromExt) return preferred;
  if (fromExt === 'webm') return 'mp4';
  if (fromExt === 'mp4') return 'webm';
  if (fromExt === 'png') return 'webp';
  if (fromExt === 'webp') return 'jpg';
  if (fromExt === 'jpg' || fromExt === 'jpeg') return 'png';
  if (fromExt === 'mp3') return 'wav';
  return choices.find(c => c !== fromExt) || choices[0];
}

// ── Engine Status & Lazy Preload ───────────────────
function setEnginePill(cls, text) {
  const el = $('engineStatus');
  el.className = `pill engine-pill ${cls}`;
  el.innerHTML = `<i class="dot"></i> ${text}`;
}

async function ensureFFmpeg() {
  if (state.ffmpeg) return state.ffmpeg;
  if (state.ffmpegLoading) return state.ffmpegLoading;

  state.ffmpegLoading = (async () => {
    setEnginePill('loading', 'Loading FFmpeg…');
    try {
      const { FFmpeg } = window.FFmpegWASM;
      const { toBlobURL } = window.FFmpegUtil;
      const ffmpeg = new FFmpeg();

      ffmpeg.on('progress', ({ progress }) => {
        const item = state.items.find(x => x.id === state.activeItemId);
        if (!item) return;
        const pct = Math.max(2, Math.min(99, Math.round((progress || 0) * 100)));
        item.progress = pct;
        item.statusMsg = `Converting… ${pct}%`;
        updateRowProgress(item);
      });

      const coreURL = await toBlobURL(`${CORE_BASE_URL}/ffmpeg-core.js`, 'text/javascript');
      const wasmURL = await toBlobURL(`${CORE_BASE_URL}/ffmpeg-core.wasm`, 'application/wasm');

      await ffmpeg.load({ coreURL, wasmURL });
      state.ffmpeg = ffmpeg;
      setEnginePill('ready', 'FFmpeg Ready');
      return ffmpeg;
    } catch (err) {
      state.ffmpegLoading = null;
      setEnginePill('', 'Engine Error');
      throw err;
    }
  })();

  return state.ffmpegLoading;
}

// Warm up FFmpeg silently in the background shortly after page settles
setTimeout(() => {
  if (window.FFmpegWASM && window.FFmpegUtil && !state.ffmpegLoading) {
    ensureFFmpeg().catch(() => {});
  }
}, 2200);

// ── Hero Format Switcher ───────────────────────────
function syncHeroTitle() {
  const f = $('fromFormat').value.toUpperCase();
  const t = $('toFormat').value.toUpperCase();
  $('heroTitle').textContent = `${f} to ${t} Converter`;
}
$('fromFormat').onchange = syncHeroTitle;
$('toFormat').onchange = syncHeroTitle;
$('swapBtn').onclick = () => {
  const a = $('fromFormat').value;
  const b = $('toFormat').value;
  if ([...$('fromFormat').options].some(o => o.value === b) &&
      [...$('toFormat').options].some(o => o.value === a)) {
    $('fromFormat').value = b;
    $('toFormat').value = a;
    syncHeroTitle();
  }
};
document.querySelectorAll('#quickChips .chip').forEach(btn => {
  btn.onclick = () => {
    $('fromFormat').value = btn.dataset.from;
    $('toFormat').value = btn.dataset.to;
    syncHeroTitle();
    $('fileInput').click();
  };
});

// ── File Intake & Dropzone ─────────────────────────
const dropzone = $('dropzone');
dropzone.onclick = () => $('fileInput').click();
dropzone.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); } };
$('addMoreBtn').onclick = () => $('fileInput').click();
$('fileInput').onchange = e => {
  addFiles(Array.from(e.target.files || []));
  e.target.value = '';
};
['dragenter', 'dragover'].forEach(ev => {
  dropzone.addEventListener(ev, e => { e.preventDefault(); dropzone.classList.add('drag'); });
});
['dragleave', 'drop'].forEach(ev => {
  dropzone.addEventListener(ev, e => { e.preventDefault(); dropzone.classList.remove('drag'); });
});
dropzone.addEventListener('drop', e => {
  addFiles(Array.from(e.dataTransfer.files || []));
});

function addFiles(files) {
  if (!files.length) return;
  for (const file of files) {
    const ext = getExt(file.name) || 'bin';
    const to = pickDefaultTarget(ext);
    state.items.push({
      id: uid(),
      file,
      fromExt: ext,
      kind: kindOfExt(ext),
      toExt: to,
      options: defaultOptions(),
      status: 'ready', // ready | working | done | error
      progress: 0,
      statusMsg: '',
      outBlob: null,
      outUrl: null,
      outName: '',
      note: '',
    });
  }
  renderQueue();
}

$('clearAllBtn').onclick = () => {
  for (const it of state.items) {
    if (it.outUrl) URL.revokeObjectURL(it.outUrl);
  }
  state.items = [];
  renderQueue();
};

// ── Queue Rendering ────────────────────────────────
function renderQueue() {
  const sec = $('queueSection');
  const list = $('queueList');
  if (!state.items.length) {
    sec.hidden = true;
    list.innerHTML = '';
    return;
  }
  sec.hidden = false;

  const doneCount = state.items.filter(x => x.status === 'done').length;
  $('queueSummary').textContent = `${state.items.length} file${state.items.length > 1 ? 's' : ''} • ${doneCount} completed`;

  list.innerHTML = state.items.map(it => {
    const choices = targetChoicesFor(it.fromExt);
    const selectOpts = choices.map(c =>
      `<option value="${c}" ${c === it.toExt ? 'selected' : ''}>${c.toUpperCase()}</option>`
    ).join('');

    let sizeHtml = `<span>${formatBytes(it.file.size)}</span>`;
    if (it.outBlob) {
      const diff = it.outBlob.size - it.file.size;
      const pct = Math.round((Math.abs(diff) / Math.max(1, it.file.size)) * 100);
      const cls = diff <= 0 ? 'saved-pill' : 'saved-pill warn';
      const label = diff <= 0 ? `-${pct}% smaller` : `+${pct}%`;
      sizeHtml += `<span>→ <strong>${formatBytes(it.outBlob.size)}</strong></span><span class="${cls}">${label}</span>`;
    }
    if (it.note) sizeHtml += `<span style="color:var(--cyan)">${it.note}</span>`;

    const actionHtml = it.status === 'done'
      ? `<button type="button" class="btn ghost sm" data-preview="${it.id}">Preview</button>
         <a class="btn success sm" href="${it.outUrl}" download="${it.outName}">Download</a>`
      : `<button type="button" class="btn primary sm" data-convert="${it.id}" ${it.status === 'working' ? 'disabled' : ''}>${it.status === 'working' ? 'Working…' : 'Convert'}</button>`;

    const showProg = it.status === 'working' || it.status === 'done' || it.status === 'error';
    const barCls = it.status === 'done' ? 'done' : it.status === 'error' ? 'err' : '';

    return `
      <div class="file-row" data-id="${it.id}">
        <div class="file-main">
          <div class="file-badge ${it.kind}">${it.fromExt.slice(0, 4)}</div>
          <div class="file-meta">
            <div class="file-name" title="${it.file.name}">${it.file.name}</div>
            <div class="file-sub">${sizeHtml}</div>
          </div>
        </div>
        <div class="file-controls">
          <span style="font-size:12px;color:var(--muted);">to</span>
          <select class="to-select" data-to="${it.id}" ${it.status === 'working' ? 'disabled' : ''}>${selectOpts}</select>
          <button type="button" class="icon-btn" data-opt="${it.id}" title="Conversion Options" ${it.status === 'working' ? 'disabled' : ''}>⚙</button>
          ${actionHtml}
          <button type="button" class="icon-btn del" data-del="${it.id}" title="Remove">×</button>
        </div>
        ${showProg ? `
          <div class="row-progress">
            <div class="bar-bg"><div class="bar-fill ${barCls}" style="width:${it.progress}%"></div></div>
            <div class="prog-line ${it.status === 'error' ? 'err' : ''}">
              <span class="prog-msg">${it.statusMsg || ''}</span>
              <span class="prog-pct">${it.progress}%</span>
            </div>
          </div>` : ''}
      </div>`;
  }).join('');

  // Bind row events
  list.querySelectorAll('[data-to]').forEach(sel => {
    sel.onchange = () => {
      const it = state.items.find(x => x.id === sel.dataset.to);
      if (it) { it.toExt = sel.value; it.status = 'ready'; it.progress = 0; it.note = ''; }
    };
  });
  list.querySelectorAll('[data-opt]').forEach(btn => {
    btn.onclick = () => openOptions(btn.dataset.opt);
  });
  list.querySelectorAll('[data-del]').forEach(btn => {
    btn.onclick = () => {
      const idx = state.items.findIndex(x => x.id === btn.dataset.del);
      if (idx !== -1) {
        if (state.items[idx].outUrl) URL.revokeObjectURL(state.items[idx].outUrl);
        state.items.splice(idx, 1);
        renderQueue();
      }
    };
  });
  list.querySelectorAll('[data-convert]').forEach(btn => {
    btn.onclick = () => convertOne(btn.dataset.convert);
  });
  list.querySelectorAll('[data-preview]').forEach(btn => {
    btn.onclick = () => openPreview(btn.dataset.preview);
  });
}

function updateRowProgress(item) {
  const row = document.querySelector(`.file-row[data-id="${item.id}"]`);
  if (!row) return;
  const fill = row.querySelector('.bar-fill');
  const msg = row.querySelector('.prog-msg');
  const pct = row.querySelector('.prog-pct');
  if (fill) fill.style.width = `${item.progress}%`;
  if (msg) msg.textContent = item.statusMsg || '';
  if (pct) pct.textContent = `${item.progress}%`;
}

// ── Conversion Engines ─────────────────────────────
// 1) Ultra-fast Image Converter via HTML5 Canvas (< 0.05s, no WASM!)
async function convertImageCanvas(item) {
  item.statusMsg = 'Converting instantly via Canvas…';
  item.progress = 40;
  updateRowProgress(item);

  const imgUrl = URL.createObjectURL(item.file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image in browser.'));
      el.src = imgUrl;
    });

    let w = img.naturalWidth, h = img.naturalHeight;
    const maxW = item.options.imgMaxWidth === 'orig' ? 0 : Number(item.options.imgMaxWidth);
    if (maxW > 0 && w > maxW) {
      h = Math.round(h * (maxW / w));
      w = maxW;
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (item.toExt === 'jpg' || item.toExt === 'bmp') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    const mime = MIME_MAP[item.toExt] || 'image/png';
    const q = Math.max(0.1, Math.min(1, Number(item.options.imgQuality) / 100));
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('Canvas encode failed')), mime, q);
    });
    item.note = 'Instant Canvas';
    return blob;
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

// 2) Build FFmpeg command args based on target format + options
function buildFFmpegArgs(inName, outName, item, forceCopy = false) {
  const o = item.options;
  const to = item.toExt;
  const args = [];

  if (o.trimStart !== '' && Number(o.trimStart) > 0) {
    args.push('-ss', String(Number(o.trimStart)));
  }
  args.push('-i', inName);
  if (o.trimEnd !== '' && Number(o.trimEnd) > 0) {
    args.push('-to', String(Number(o.trimEnd)));
  }

  // Turbo stream copy attempt
  if (forceCopy && VIDEO_FMTS.includes(to)) {
    args.push('-c', 'copy');
    if (to === 'mp4' || to === 'mov') args.push('-movflags', '+faststart');
    args.push(outName);
    return args;
  }

  if (to === 'gif') {
    const fps = Number(o.gifFps) || 12;
    const gw = o.gifWidth === 'orig' ? '-1' : String(Number(o.gifWidth) || 480);
    args.push('-vf', `fps=${fps},scale=${gw}:-1:flags=lanczos`, '-loop', '0', outName);
    return args;
  }

  if (AUDIO_FMTS.includes(to)) {
    args.push('-vn');
    if (to === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', o.audioBitrate);
    else if (to === 'm4a') args.push('-c:a', 'aac', '-b:a', o.audioBitrate);
    else if (to === 'ogg') args.push('-c:a', 'libvorbis', '-b:a', o.audioBitrate);
    else if (to === 'flac') args.push('-c:a', 'flac');
    else if (to === 'wav') args.push('-c:a', 'pcm_s16le');
    if (o.sampleRate) args.push('-ar', String(o.sampleRate));
    if (o.channels) args.push('-ac', String(o.channels));
    args.push(outName);
    return args;
  }

  // Video output
  const filters = [];
  if (o.resolution !== 'orig') {
    filters.push(`scale=-2:${Number(o.resolution)}`);
  }
  if (filters.length) args.push('-vf', filters.join(','));
  if (o.fps !== 'orig') args.push('-r', String(Number(o.fps)));

  if (to === 'webm') {
    args.push('-c:v', 'libvpx-vp9', '-crf', String(Math.max(18, Number(o.crf) + 6)), '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '8');
    if (o.audioMode === 'mute') args.push('-an');
    else args.push('-c:a', 'libopus', '-b:a', o.audioMode === 'aac128' ? '128k' : '160k');
  } else {
    // MP4 / MOV / MKV -> super compatible H.264 + AAC
    const preset = o.speed === 'copy' ? 'ultrafast' : o.speed;
    args.push('-c:v', 'libx264', '-preset', preset, '-crf', String(o.crf), '-pix_fmt', 'yuv420p');
    if (o.audioMode === 'mute') args.push('-an');
    else if (o.audioMode === 'copy') args.push('-c:a', 'copy');
    else args.push('-c:a', 'aac', '-b:a', o.audioMode === 'aac128' ? '128k' : '192k');
    if (to === 'mp4' || to === 'mov') args.push('-movflags', '+faststart');
  }

  args.push(outName);
  return args;
}

async function convertWithFFmpeg(item) {
  const { fetchFile } = window.FFmpegUtil;
  const ffmpeg = await ensureFFmpeg();
  const inName = `in_${item.id}.${item.fromExt}`;
  const outName = `out_${item.id}.${item.toExt}`;

  state.activeItemId = item.id;
  item.statusMsg = 'Reading file into local engine…';
  item.progress = 5;
  updateRowProgress(item);

  await ffmpeg.writeFile(inName, await fetchFile(item.file));

  const tryTurbo = item.options.speed === 'copy' && VIDEO_FMTS.includes(item.toExt) &&
    item.options.resolution === 'orig' && item.options.fps === 'orig';

  let exitCode = 1;
  if (tryTurbo) {
    item.statusMsg = 'Trying Turbo Stream Copy (~1s, lossless)…';
    updateRowProgress(item);
    exitCode = await ffmpeg.exec(buildFFmpegArgs(inName, outName, item, true));
    if (exitCode === 0) {
      item.note = 'Turbo Copy (Lossless)';
    } else {
      item.statusMsg = 'Codec requires re-encode — switching to Fast H.264…';
      updateRowProgress(item);
      await ffmpeg.deleteFile(outName).catch(() => {});
    }
  }

  if (exitCode !== 0) {
    const args = buildFFmpegArgs(inName, outName, item, false);
    item.statusMsg = 'Converting locally…';
    updateRowProgress(item);
    exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      await ffmpeg.deleteFile(inName).catch(() => {});
      await ffmpeg.deleteFile(outName).catch(() => {});
      throw new Error(`Conversion failed (FFmpeg exit ${exitCode}). Try a different preset or smaller resolution.`);
    }
    if (!item.note) item.note = VIDEO_FMTS.includes(item.toExt) ? `x264 ${item.options.speed}` : 'FFmpeg local';
  }

  const data = await ffmpeg.readFile(outName);
  await ffmpeg.deleteFile(inName).catch(() => {});
  await ffmpeg.deleteFile(outName).catch(() => {});
  state.activeItemId = null;

  return new Blob([data.buffer], { type: MIME_MAP[item.toExt] || 'application/octet-stream' });
}

async function convertOne(id) {
  const item = state.items.find(x => x.id === id);
  if (!item || item.status === 'working') return;

  if (item.outUrl) URL.revokeObjectURL(item.outUrl);
  item.status = 'working';
  item.progress = 2;
  item.note = '';
  item.statusMsg = 'Starting…';
  renderQueue();

  const t0 = performance.now();
  try {
    const useCanvas = item.kind === 'image' && IMAGE_FMTS.includes(item.toExt) &&
      item.fromExt !== 'gif';
    const blob = useCanvas ? await convertImageCanvas(item) : await convertWithFFmpeg(item);
    const secs = ((performance.now() - t0) / 1000).toFixed(1);

    item.outBlob = blob;
    item.outUrl = URL.createObjectURL(blob);
    item.outName = `${baseName(item.file.name)}.${item.toExt}`;
    item.status = 'done';
    item.progress = 100;
    item.statusMsg = `Completed in ${secs}s`;
  } catch (err) {
    console.error(err);
    item.status = 'error';
    item.progress = 100;
    item.statusMsg = err.message || 'Conversion failed';
  }
  renderQueue();
}

$('convertAllBtn').onclick = async () => {
  const pending = state.items.filter(x => x.status !== 'done' && x.status !== 'working');
  if (!pending.length) return;
  $('convertAllBtn').disabled = true;
  for (const it of pending) {
    await convertOne(it.id);
  }
  $('convertAllBtn').disabled = false;
};

// ── Options Modal ──────────────────────────────────
function openOptions(id) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  state.editingOptId = id;
  const o = item.options;
  const to = item.toExt;
  $('optTitle').textContent = `${item.fromExt.toUpperCase()} → ${to.toUpperCase()} Options`;

  let html = '';
  if (IMAGE_FMTS.includes(to)) {
    html = `
      <div class="field">
        <label>Quality <span id="oQVal">${o.imgQuality}%</span></label>
        <input type="range" id="oImgQ" min="10" max="100" value="${o.imgQuality}" />
      </div>
      <div class="field">
        <label>Max Width</label>
        <select id="oImgW">
          <option value="orig" ${o.imgMaxWidth === 'orig' ? 'selected' : ''}>Original</option>
          <option value="1920" ${o.imgMaxWidth === '1920' ? 'selected' : ''}>1920 px (Full HD)</option>
          <option value="1280" ${o.imgMaxWidth === '1280' ? 'selected' : ''}>1280 px (HD)</option>
          <option value="800" ${o.imgMaxWidth === '800' ? 'selected' : ''}>800 px (Web)</option>
        </select>
      </div>`;
  } else if (to === 'gif') {
    html = `
      <div class="opt-grid">
        <div class="field">
          <label>Width</label>
          <select id="oGifW">
            <option value="480" ${o.gifWidth === '480' ? 'selected' : ''}>480 px (Recommended)</option>
            <option value="640" ${o.gifWidth === '640' ? 'selected' : ''}>640 px</option>
            <option value="360" ${o.gifWidth === '360' ? 'selected' : ''}>360 px (Small)</option>
            <option value="orig" ${o.gifWidth === 'orig' ? 'selected' : ''}>Original</option>
          </select>
        </div>
        <div class="field">
          <label>Frame Rate (FPS)</label>
          <select id="oGifFps">
            <option value="10" ${o.gifFps === '10' ? 'selected' : ''}>10 FPS</option>
            <option value="12" ${o.gifFps === '12' ? 'selected' : ''}>12 FPS</option>
            <option value="15" ${o.gifFps === '15' ? 'selected' : ''}>15 FPS (Smooth)</option>
          </select>
        </div>
      </div>
      <div class="opt-grid">
        <div class="field"><label>Trim Start (sec)</label><input type="number" id="oStart" min="0" step="0.5" placeholder="0" value="${o.trimStart}" /></div>
        <div class="field"><label>Trim End (sec)</label><input type="number" id="oEnd" min="0" step="0.5" placeholder="Full" value="${o.trimEnd}" /></div>
      </div>`;
  } else if (AUDIO_FMTS.includes(to)) {
    html = `
      <div class="opt-grid">
        <div class="field">
          <label>Audio Bitrate</label>
          <select id="oABit">
            <option value="320k" ${o.audioBitrate === '320k' ? 'selected' : ''}>320 kbps (Best)</option>
            <option value="192k" ${o.audioBitrate === '192k' ? 'selected' : ''}>192 kbps (High)</option>
            <option value="128k" ${o.audioBitrate === '128k' ? 'selected' : ''}>128 kbps (Standard)</option>
            <option value="96k" ${o.audioBitrate === '96k' ? 'selected' : ''}>96 kbps (Small)</option>
          </select>
        </div>
        <div class="field">
          <label>Sample Rate</label>
          <select id="oSR">
            <option value="48000" ${o.sampleRate === '48000' ? 'selected' : ''}>48000 Hz</option>
            <option value="44100" ${o.sampleRate === '44100' ? 'selected' : ''}>44100 Hz</option>
            <option value="22050" ${o.sampleRate === '22050' ? 'selected' : ''}>22050 Hz</option>
          </select>
        </div>
      </div>
      <div class="opt-grid">
        <div class="field">
          <label>Channels</label>
          <select id="oCh">
            <option value="2" ${o.channels === '2' ? 'selected' : ''}>Stereo (2)</option>
            <option value="1" ${o.channels === '1' ? 'selected' : ''}>Mono (1)</option>
          </select>
        </div>
        <div class="field"><label>Trim Start (sec)</label><input type="number" id="oStart" min="0" step="0.5" placeholder="0" value="${o.trimStart}" /></div>
      </div>`;
  } else {
    html = `
      <div class="opt-grid">
        <div class="field">
          <label>Speed Mode</label>
          <select id="oSpeed">
            <option value="copy" ${o.speed === 'copy' ? 'selected' : ''}>⚡ Turbo Stream Copy (~1s)</option>
            <option value="ultrafast" ${o.speed === 'ultrafast' ? 'selected' : ''}>🚀 Ultra Fast (x264)</option>
            <option value="veryfast" ${o.speed === 'veryfast' ? 'selected' : ''}>⚖ Balanced (veryfast)</option>
            <option value="medium" ${o.speed === 'medium' ? 'selected' : ''}>🎬 High Quality (medium)</option>
          </select>
          <div class="field-hint">Auto-switches to fast H.264 if copy isn't compatible.</div>
        </div>
        <div class="field">
          <label>Resolution</label>
          <select id="oRes">
            <option value="orig" ${o.resolution === 'orig' ? 'selected' : ''}>Original</option>
            <option value="1080" ${o.resolution === '1080' ? 'selected' : ''}>1080p Full HD</option>
            <option value="720" ${o.resolution === '720' ? 'selected' : ''}>720p HD</option>
            <option value="480" ${o.resolution === '480' ? 'selected' : ''}>480p SD</option>
            <option value="360" ${o.resolution === '360' ? 'selected' : ''}>360p Small</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>Quality (CRF — lower is sharper) <span id="oCrfVal">${o.crf}</span></label>
        <input type="range" id="oCrf" min="16" max="34" value="${o.crf}" />
      </div>
      <div class="opt-grid">
        <div class="field">
          <label>FPS</label>
          <select id="oFps">
            <option value="orig" ${o.fps === 'orig' ? 'selected' : ''}>Original</option>
            <option value="60" ${o.fps === '60' ? 'selected' : ''}>60 FPS</option>
            <option value="30" ${o.fps === '30' ? 'selected' : ''}>30 FPS</option>
            <option value="24" ${o.fps === '24' ? 'selected' : ''}>24 FPS</option>
          </select>
        </div>
        <div class="field">
          <label>Audio</label>
          <select id="oAudio">
            <option value="aac192" ${o.audioMode === 'aac192' ? 'selected' : ''}>AAC 192 kbps</option>
            <option value="aac128" ${o.audioMode === 'aac128' ? 'selected' : ''}>AAC 128 kbps</option>
            <option value="copy" ${o.audioMode === 'copy' ? 'selected' : ''}>Keep Original (Copy)</option>
            <option value="mute" ${o.audioMode === 'mute' ? 'selected' : ''}>No Audio (Mute)</option>
          </select>
        </div>
      </div>
      <div class="opt-grid">
        <div class="field"><label>Trim Start (sec)</label><input type="number" id="oStart" min="0" step="0.5" placeholder="0" value="${o.trimStart}" /></div>
        <div class="field"><label>Trim End (sec)</label><input type="number" id="oEnd" min="0" step="0.5" placeholder="Full" value="${o.trimEnd}" /></div>
      </div>`;
  }

  $('optBody').innerHTML = html;
  if ($('oImgQ')) $('oImgQ').oninput = () => { $('oQVal').textContent = `${$('oImgQ').value}%`; };
  if ($('oCrf')) $('oCrf').oninput = () => { $('oCrfVal').textContent = $('oCrf').value; };
  $('optionsModal').hidden = false;
}

$('optCloseBtn').onclick = () => { $('optionsModal').hidden = true; };
$('optResetBtn').onclick = () => {
  const it = state.items.find(x => x.id === state.editingOptId);
  if (it) { it.options = defaultOptions(); openOptions(it.id); }
};
$('optSaveBtn').onclick = () => {
  const it = state.items.find(x => x.id === state.editingOptId);
  if (!it) return;
  const o = it.options;
  if ($('oImgQ')) o.imgQuality = Number($('oImgQ').value);
  if ($('oImgW')) o.imgMaxWidth = $('oImgW').value;
  if ($('oGifW')) o.gifWidth = $('oGifW').value;
  if ($('oGifFps')) o.gifFps = $('oGifFps').value;
  if ($('oABit')) o.audioBitrate = $('oABit').value;
  if ($('oSR')) o.sampleRate = $('oSR').value;
  if ($('oCh')) o.channels = $('oCh').value;
  if ($('oSpeed')) o.speed = $('oSpeed').value;
  if ($('oRes')) o.resolution = $('oRes').value;
  if ($('oCrf')) o.crf = Number($('oCrf').value);
  if ($('oFps')) o.fps = $('oFps').value;
  if ($('oAudio')) o.audioMode = $('oAudio').value;
  if ($('oStart')) o.trimStart = $('oStart').value;
  if ($('oEnd')) o.trimEnd = $('oEnd').value;
  it.status = 'ready';
  it.progress = 0;
  $('optionsModal').hidden = true;
  renderQueue();
};

// ── Preview Modal ──────────────────────────────────
function openPreview(id) {
  const it = state.items.find(x => x.id === id);
  if (!it || !it.outUrl) return;
  $('prevTitle').textContent = it.outName;
  $('prevDownloadBtn').href = it.outUrl;
  $('prevDownloadBtn').setAttribute('download', it.outName);
  const body = $('prevBody');
  if (VIDEO_FMTS.includes(it.toExt)) {
    body.innerHTML = `<video controls autoplay playsinline src="${it.outUrl}"></video>`;
  } else if (AUDIO_FMTS.includes(it.toExt)) {
    body.innerHTML = `<audio controls autoplay src="${it.outUrl}"></audio>`;
  } else {
    body.innerHTML = `<img src="${it.outUrl}" alt="${it.outName}" />`;
  }
  $('previewModal').hidden = false;
}
$('prevCloseBtn').onclick = () => {
  $('prevBody').innerHTML = '';
  $('previewModal').hidden = true;
};
document.querySelectorAll('.modal-backdrop').forEach(bd => {
  bd.addEventListener('click', e => {
    if (e.target === bd) {
      bd.hidden = true;
      if (bd.id === 'previewModal') $('prevBody').innerHTML = '';
    }
  });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    $('optionsModal').hidden = true;
    $('previewModal').hidden = true;
    $('prevBody').innerHTML = '';
  }
});

syncHeroTitle();
