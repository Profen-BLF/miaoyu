/* ===== 喵语：手机网页版（给长辈用：字大、按钮少）=====
   用到 core.js（音高、声纹、意思打分）和 yamnet.js（谷歌 YAMNet 声音模型）。
   录音、模型和记录都只在这台手机上，不上传。 */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad2 = n => String(n).padStart(2, '0');
const hhmm = d => pad2(d.getHours()) + ':' + pad2(d.getMinutes());
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const frame = () => new Promise(r => { let done = false; const go = () => { if (!done) { done = true; setTimeout(r, 0); } }; requestAnimationFrame(go); setTimeout(go, 150); });
const clone = o => JSON.parse(JSON.stringify(o));
const b64e = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const argmax = a => a.reduce((b, v, i) => v > a[b] ? i : b, 0);
const PLACE_N = Object.fromEntries(PLACES), BEH_N = Object.fromEntries(BEHAV);
const IDESC = Object.fromEntries(INTENTS.map(i => [i.k, i.d]));

/* quick choices shown under a result (keys are the ones core.js understands) */
const QPLACE = [['kitchen', '饭盆旁'], ['door', '门口、窗边'], ['litter', '猫砂盆旁'], ['bed', '床上、沙发'], ['vet', '航空箱、医院']];
const QBEH = [['stare', '盯着饭盆'], ['rub', '蹭腿'], ['ears', '炸毛、耳朵往后'], ['hide', '躲着不动'], ['litter', '老进出猫砂盆'], ['knead', '踩奶、眯眼']];

const LINES = {
  food: ['饭呢？我的碗都见底了！', '开饭开饭，我等好久了！', '闻到好吃的了，分我一口嘛。', '到点了，该喂我啦！'],
  attention: ['看我看我，陪我一会儿嘛。', '你回来啦！快摸摸我。', '门那边有什么？帮我开开门。', '别光看手机，理理我嘛。'],
  content: ['好舒服，就这样别停。', '有你在，我很安心。', '呼噜呼噜，今天也是好日子。', '再摸摸下巴，对，就是这里。'],
  annoyed: ['别碰我，我现在不想被打扰。', '离我远点，我要生气了！', '这个我不喜欢，拿走。', '我害怕，先让我自己待会儿。'],
  distress: ['我有点不舒服，你能看看我吗？', '好难受，陪着我好不好。', '哪里不对劲，帮帮我。', '疼，你快来看看我。'],
  mating: ['外面有谁在吗？我想出去找它！', '春天的心事，你不懂。', '我好想谈恋爱啊。', '让我出去嘛，外面在叫我。']};
const CARE = {
  food: '按时定量喂就好，别一叫就加餐，不然它会越叫越多。', attention: '花几分钟陪它玩一会儿或摸摸它，它就会安静下来。',
  content: '它现在很放松，保持现在这样就好。', annoyed: '先别抱它、别摸它，给它一点自己的空间。',
  distress: '先看看它精神和吃饭怎么样。如果一直叫、躲着不动或不吃东西，尽快带去看兽医。', mating: '发情会持续几天，可以和兽医商量绝育的时间。'};
const FAM_ZH = {cat: '猫', meow: '喵叫', purr: '呼噜', hiss: '哈气', caterwaul: '猫嚎叫', growl: '低吼'};
const YNAME_ZH = {'Speech': '人说话', 'Child speech, kid speaking': '小孩说话', 'Conversation': '聊天', 'Narration, monologue': '讲话', 'Babbling': '咿呀声', 'Laughter': '笑声', 'Crying, sobbing': '哭声', 'Baby cry, infant cry': '婴儿哭', 'Whimper': '呜咽', 'Screaming': '尖叫', 'Singing': '唱歌', 'Music': '音乐', 'Television': '电视', 'Radio': '收音机', 'Silence': '安静', 'Dog': '狗', 'Bark': '狗叫', 'Howl': '嚎叫', 'Bird': '鸟', 'Pig': '猪', 'Livestock, farm animals, working animals': '家畜', 'Squeak': '吱吱声', 'Ding': '叮的一声', 'Beep, bleep': '哔哔声', 'Alarm': '警报', 'Vehicle': '车辆', 'Car': '汽车', 'Door': '门', 'Knock': '敲门', 'Dishes, pots, and pans': '锅碗瓢盆', 'Water': '水声', 'Mechanical fan': '风扇', 'Inside, small room': '屋里的回声', 'Noise': '噪声', 'White noise': '白噪声', 'Static': '杂音', 'Hum': '嗡嗡声', 'Whistling': '口哨', 'Typing': '打字声', 'Wail, moan': '哀嚎', 'Fowl': '禽类', 'Chicken, rooster': '鸡', 'Telephone': '电话', 'Ringtone': '铃声', 'Vacuum cleaner': '吸尘器', 'Rain': '雨声', 'Wind': '风声', 'Engine': '发动机', 'Clock': '钟表', 'Bird vocalization, bird call, bird song': '鸟叫', 'Chirp, tweet': '鸟鸣'};

let toastT = 0;
function toast(msg, ms) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 4500); }

/* ---------- font size: 标准 / 大 / 特大, remembered on this phone ---------- */
function setSize(z) {
  document.documentElement.setAttribute('data-size', z);
  try { localStorage.setItem('miaoyu-size', z); } catch (e) {}
  $$('.sizebar button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === z)));
}

/* ---------- storage: this phone only ---------- */
const KEY = 'miaoyu-v1';
const Store = {
  cats: new Map(), logs: [], feed: ['07:30', '18:30'], ok: true,
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d) { (d.cats || []).forEach(c => this.cats.set(c.id, c)); this.logs = d.logs || []; if (Array.isArray(d.feed)) this.feed = d.feed; }
    } catch (e) { this.ok = false; }
  },
  save() {
    const dump = n => JSON.stringify({cats: this.catList(), logs: this.logs.slice(0, n), feed: this.feed});
    try { localStorage.setItem(KEY, dump(150)); }
    catch (e) { try { localStorage.setItem(KEY, dump(40)); toast('手机存储快满了，只保留了最近的记录'); } catch (e2) { toast('这台手机不让保存记录'); } }
  },
  catList() { return [...this.cats.values()].sort((a, b) => a.at - b.at); },
  saveLog(l) { const i = this.logs.findIndex(x => x.id === l.id); if (i >= 0) this.logs[i] = l; else this.logs.unshift(l); this.logs.sort((a, b) => b.at - a.at); this.logs.splice(150); this.save(); },
};
const catById = id => (id && Store.cats.get(id)) || null;
const catColor = c => c ? 'var(--c' + ((c.slot || 0) % 8 + 1) + ')' : 'var(--mute)';
function nextSlot() { const used = new Set(Store.catList().map(c => c.slot)); for (let i = 0; i < 8; i++) if (!used.has(i)) return i; return Store.cats.size % 8; }

/* ---------- state ---------- */
const S = {tab: 'listen', cur: null, fbOpen: false, fbDraft: null, delAsk: null, busy: false, audio: new Map(), ctx: null, rec: null, installEvt: null};
const camHints = [];   // what the camera saw: {beh, place, name, cat, at}
/* 摄像头版的行为 key → [显示名, 地点 key, 行为 key] */
const CAM_KEYS = {eat: ['在吃饭', 'kitchen', null], drink: ['在喝水', 'kitchen', null], litter: ['在猫砂盆', 'litter', null], scratch: ['在磨爪', null, null],
  sleep: ['在睡觉', 'bed', null], rest: ['趴着休息', 'bed', null], groom: ['在舔毛', null, null], walk: ['走来走去', null, null], play: ['在玩', null, 'play'], fight: ['在打闹', null, 'ears']};
function camHint(key, cat, camFirst) {
  let h = null;
  const fromCam = () => { const c = CAM_KEYS[key]; return c ? {name: c[0], place: c[1], beh: c[2]} : null; };
  const fromOurs = () => BEH_N[key] ? {name: BEH_N[key], place: null, beh: key} : null;
  h = camFirst ? fromCam() || fromOurs() : fromOurs() || fromCam();
  if (!h) return false;
  camHints.push({...h, cat: cat && Store.cats.has(cat) ? cat : null, at: Date.now()}); camHints.splice(0, Math.max(0, camHints.length - 20));
  return true;
}
const listeners = [];

function getCtx() { if (!S.ctx) { const AC = window.AudioContext || window.webkitAudioContext; S.ctx = new AC(); } return S.ctx; }
function play(x) {
  try {
    const ctx = getCtx(); if (ctx.resume) ctx.resume();
    let buf; try { buf = ctx.createBuffer(1, x.length, SR); buf.getChannelData(0).set(x); }
    catch (e) { const r = resample(x, SR * SR / ctx.sampleRate); buf = ctx.createBuffer(1, r.length, ctx.sampleRate); buf.getChannelData(0).set(r); }
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
  } catch (e) { toast('这台手机放不出声音'); }
}
function busy(t) { const b = $('#busy'); $('#busyText').textContent = t || ''; b.hidden = !t; S.busy = !!t; }

/* ---------- the sound model (downloaded once, then kept by the app) ---------- */
let yamP = null, yamPct = 0;
const MODEL_BYTES = 3885292;
function modelState() {
  const el = $('#modelState'); if (!el) return;
  el.textContent = {idle: '', loading: 'AI 声音模型下载中' + (yamPct ? ' ' + yamPct + '%' : '') + '（约 4 MB，只下载一次）', ready: 'AI 声音模型已就绪，录音只在这台手机里分析。', failed: 'AI 声音模型没下载成功，先用简单的方法分析。连上网络后重新打开就好。'}[YAM.state] || '';
}
async function fetchModel() {
  const r = await fetch('yamnet.bin'); if (!r.ok) throw new Error('http ' + r.status);
  // GitHub Pages gzips the file, so content-length is the compressed size: count progress against the real size.
  const total = r.headers.get('content-encoding') ? MODEL_BYTES : (+r.headers.get('content-length') || MODEL_BYTES);
  let ab;
  if (r.body && r.body.getReader) {
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; const p = Math.min(99, Math.floor(got / total * 100)); if (p !== yamPct) { yamPct = p; modelState(); } }
    const buf = new Uint8Array(got); let o = 0; for (const v of parts) { buf.set(v, o); o += v.length; }
    ab = buf.buffer;
  } else ab = await r.arrayBuffer();
  const v = new DataView(ab), magic = String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3));
  if (magic !== 'MYN1') throw new Error('format');
  const n = v.getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, n))), start = 8 + n + (4 - (8 + n) % 4) % 4;
  return {meta, buf: ab.slice(start)};
}
function loadYam() {
  if (!yamP) { YAM.state = 'loading'; modelState(); yamP = fetchModel().then(pkg => { yamLoad(pkg); modelState(); return true; }).catch(() => { YAM.state = 'failed'; modelState(); yamP = null; return false; }); }
  return yamP;
}
async function listenYam(A, x, label) {
  if (YAM.state !== 'ready') {
    busy('正在准备 AI 声音模型…');
    const ok = await Promise.race([loadYam(), new Promise(r => setTimeout(() => r(null), 45000))]);
    if (!ok) return ok === null ? 'slow' : 'failed';
  }
  try {
    const plan = yamPlan(A, 12); if (!plan.length) return 'none';
    const say = i => busy((label || '正在仔细听') + '… ' + Math.round(i / plan.length * 100) + '%');
    say(0); await frame();
    const {lm} = yamLogMel(x), res = new Map();
    for (let i = 0; i < plan.length; i++) { res.set(plan[i], yamPatch(lm, plan[i] * 48)); say(i + 1); await frame(); }
    yamFuse(A, res);
    return '';
  } catch (e) { return 'error'; }
}
const unpack = y => { const q = b64d(y.q), v = new Float32Array(q.length); for (let i = 0; i < q.length; i++) v[i] = q[i] * y.s; return v; };
const EMBC = new Map();
const embOf = l => { if (!l.yemb) return null; let v = EMBC.get(l.id); if (!v) { v = unpack(l.yemb); EMBC.set(l.id, v); } return v; };

/* ---------- reading audio ---------- */
function pickMono(buf) {
  const sr = buf.sampleRate, n = buf.length, ch = buf.numberOfChannels, maxN = Math.round(20 * sr);
  let start = 0;
  if (n > maxN) {
    const blk = Math.round(sr / 2), nb = Math.floor(n / blk), en = new Float64Array(nb), d0 = buf.getChannelData(0);
    for (let b = 0; b < nb; b++) { let e = 0; for (let i = b * blk; i < (b + 1) * blk; i += 4) e += d0[i] * d0[i]; en[b] = e; }
    let best = -1, acc = 0; const w = 40;
    for (let b = 0; b < nb; b++) { acc += en[b]; if (b >= w) acc -= en[b - w]; if (b >= w - 1 && acc > best) { best = acc; start = (b - w + 1) * blk; } }
  }
  const len = Math.min(n - start, maxN), out = new Float32Array(len);
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) out[i] += d[start + i] / ch; }
  return {x: out, sr, cut: n > maxN};
}
async function decodeFile(file) {
  if (file.size > 250e6) throw {msg: '文件太大了，请剪短一点再选'};
  const ab = await file.arrayBuffer();
  let buf;
  try { buf = await new Promise((ok, no) => { const p = getCtx().decodeAudioData(ab, ok, no); if (p && p.catch) p.catch(no); }); }
  catch (e) { throw {msg: '这个文件读不出声音，换一段录音或视频试试'}; }
  const m = pickMono(buf);
  return {x: resample(m.x, m.sr), cut: m.cut};
}
function parseWav(ab) {
  const v = new DataView(ab); let o = 12, ch = 1, sr = 16000, d0 = 0, n = 0;
  while (o + 8 <= v.byteLength) { const id = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)), sz = v.getUint32(o + 4, true); if (id === 'fmt ') { ch = v.getUint16(o + 10, true); sr = v.getUint32(o + 12, true); } if (id === 'data') { d0 = o + 8; n = Math.floor(Math.min(sz, v.byteLength - d0) / 2 / ch); break; } o += 8 + sz + (sz & 1); }
  const x = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < ch; c++) s += v.getInt16(d0 + (i * ch + c) * 2, true); x[i] = s / ch / 32768; }
  return sr === SR ? x : resample(x, sr);
}

/* ---------- recording: raw samples straight from the microphone (same on iPhone and Android) ---------- */
async function recStart(mode) {
  if (S.rec || S.busy) return;
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('这个浏览器不能录音。请用手机自带的浏览器、Chrome 或 Safari 打开。', 7000); return; }
  let ctx, stream;
  try { ctx = getCtx(); if (ctx.resume) await ctx.resume(); }
  catch (e) { toast('这台手机的浏览器不能录音'); return; }
  try { stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false}}); }
  catch (e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') toast(/iPhone|iPad/.test(navigator.userAgent) ? '没有拿到麦克风权限。请到 设置 → Safari → 麦克风，选“允许”，再试一次。' : '没有拿到麦克风权限。请在浏览器弹出的提示里点“允许”，或到手机设置里给浏览器打开麦克风权限。', 9000);
    else if (n === 'NotFoundError') toast('没找到麦克风');
    else toast('麦克风打不开，请关掉其他在用麦克风的应用再试');
    return;
  }
  const src = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(4096, 1, 1), chunks = [];
  let level = 0;
  node.onaudioprocess = e => {
    const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d));
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * d[i]; level = Math.sqrt(s / (d.length / 4));
    const o = e.outputBuffer.getChannelData(0); o.fill(0);
  };
  src.connect(node); node.connect(ctx.destination);
  const t0 = Date.now(), bars = $$('#meter i'), hist = new Array(bars.length).fill(0);
  S.rec = {mode, stream, src, node, chunks, sr: ctx.sampleRate, t0};
  $('#recTitle').textContent = mode.kind === 'enroll' ? '正在录' + (catById(mode.catId) || {name: '猫咪'}).name + '的叫声…' : '正在听猫咪叫…';
  $('#recSheet').hidden = false;
  const tick = () => {
    if (!S.rec) return;
    const s = Math.floor((Date.now() - t0) / 1000); $('#recTime').textContent = '0:' + pad2(s);
    hist.shift(); hist.push(Math.min(1, Math.max(0.06, (20 * Math.log10(level + 1e-6) + 60) / 50)));
    bars.forEach((b, i) => { b.style.height = Math.round(hist[i] * 100) + '%'; });
    if (s >= 20) recStop(false); else S.rec.raf = setTimeout(tick, 100);
  };
  tick();
}
function recStop(cancel) {
  const R = S.rec; if (!R) return;
  S.rec = null; clearTimeout(R.raf);
  try { R.src.disconnect(); R.node.disconnect(); } catch (e) {}
  R.stream.getTracks().forEach(t => t.stop());
  $('#recSheet').hidden = true;
  if (cancel) return;
  const n = R.chunks.reduce((a, c) => a + c.length, 0);
  if (n < R.sr * 0.6) { toast('录得太短了，等猫叫的时候再点一次'); return; }
  const x = new Float32Array(n); let o = 0; for (const c of R.chunks) { x.set(c, o); o += c.length; }
  const y = resample(x, R.sr);
  if (R.mode.kind === 'enroll') enrollClips(R.mode.catId, [y]); else runClip(y, {src: 'record'});
}

/* ---------- one clip, start to finish ---------- */
const evC = e => ({type: e.type, tp: Object.fromEntries(TK.map(k => [k, +e.tp[k].toFixed(3)])), dur: +e.dur.toFixed(2), t0: +e.t0.toFixed(2), f0med: Math.round(e.f0med), slope: +e.slope.toFixed(2), mid: +e.mid.toFixed(2), mods: e.mods, vr: +e.vr.toFixed(2), hv: +e.hv.toFixed(2), rough: +e.rough.toFixed(2), rangeSt: +e.rangeSt.toFixed(1), purr: +e.purr.toFixed(2), vp: e.vp, ya: e.ya || null});

async function runClip(x, meta) {
  busy('正在分析…'); await frame();
  let A;
  try { A = analyze(x); } catch (e) { busy(''); toast('分析出错了，再录一次试试'); return; }
  if (A.tooQuiet || A.noEvents) { busy(''); toast('没听到明显的叫声。靠近一点，等它叫的时候再录', 6000); return; }
  const yamOff = await listenYam(A, x);
  busy('');
  const now = new Date(), recent = camHints.filter(h => Date.now() - h.at < 3 * 60000);
  const scene = meta.scene ? clone(meta.scene) : {time: hhmm(now), place: null, beh: []};
  if (recent.length) {
    scene.cam = [...new Set(recent.map(h => h.name))];
    scene.beh = [...new Set([...scene.beh, ...recent.map(h => h.beh).filter(Boolean)])];
    const hp = recent.filter(h => h.place).pop(); if (hp && !scene.place) scene.place = hp.place;
    const hc = recent.filter(h => h.cat && Store.cats.has(h.cat)).pop(); if (hc) scene.cat = hc.cat;
  }
  const log = {id: newId('l'), at: Date.now(), src: meta.src, demo: meta.demo || null, scene, ev: A.events.map(evC), ivec: A.ivec, yam: A.yam || null, yamOff: yamOff || null};
  if (A.yemb) { const pk = packEmb(A.yemb); log.yemb = {s: pk.s, q: b64e(pk.q)}; EMBC.set(log.id, A.yemb); }
  compute(log); log.say = templateSay(log);
  S.audio.set(log.id, x); if (S.audio.size > 6) S.audio.delete(S.audio.keys().next().value);
  S.cur = log; S.fbOpen = false; S.delAsk = null;
  Store.saveLog(log);
  go('listen'); renderResult(); renderHistory();
  setTimeout(() => { const r = $('#result'); if (r && r.scrollIntoView) r.scrollIntoView({behavior: 'smooth', block: 'start'}); }, 60);
  listeners.forEach(fn => { try { fn(publicResult(log)); } catch (e) {} });
  sendToCamera(log);
}
/* 摄像头版接口：同页有 window.CatVision 就直接交给它，否则用 postMessage 发给外层/打开本页的页面 */
const EMO = {food: '着急', attention: '期待', content: '放松', annoyed: '不安', distress: '难受', mating: '躁动'};
function audioEvent(l) {
  const cnt = {}; (l.ev || []).forEach(e => { cnt[e.type] = (cnt[e.type] || 0) + 1; });
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  return {type: 'cat-audio-event', source: 'cat-voice', catName: (catById(l.cat) || {}).name || null, label: top ? TYPES[top[0]] : '叫声',
    intent: INAME[l.top], emotion: EMO[l.top] || null, confidence: +Math.max(...l.p).toFixed(2), notCat: !!notCat(l), at: l.at};
}
function sendToCamera(l) {
  if (l.src === 'demo') return;
  const ev = audioEvent(l);
  try { if (window.CatVision && typeof window.CatVision.pushAudioEvent === 'function') { window.CatVision.pushAudioEvent(ev); return; } } catch (e) {}
  try { if (window.parent && window.parent !== window) window.parent.postMessage(ev, '*'); } catch (e) {}
  try { if (window.opener) window.opener.postMessage(ev, '*'); } catch (e) {}
}
function examplesFor(catId, skipId) {
  return Store.logs.filter(l => l.fb && l.fb.intent && l.id !== skipId && l.ivec).map(l => ({v: l.ivec, e: embOf(l), k: l.fb.intent, w: catId && (l.fb.cat || l.cat) === catId ? 1 : 0.4}));
}
function compute(log) {
  const M = matchCats(log.ev, Store.catList());
  log.match = M ? {list: M.list.map(r => ({id: r.id, p: +r.p.toFixed(3)})), unknown: +M.unknown.toFixed(3), low: M.low} : null;
  const manual = log.scene.cat && Store.cats.has(log.scene.cat) ? log.scene.cat : null, best = M && M.list[0];
  const auto = best && best.p >= 0.45 && best.p > M.unknown ? best.id : null;
  log.cat = manual || auto; log.catBy = manual ? 'camera' : auto ? 'voice' : null;
  const I = inferIntent({events: log.ev, ivec: log.ivec, yemb: embOf(log)}, log.scene, catById(log.cat), Store.feed, examplesFor(log.cat, log.id));
  log.p = I.p.map(v => +v.toFixed(3)); log.pa = softmax(IK.map(k => I.ac[k])).map(v => +v.toFixed(3));
  log.alpha = +I.alpha.toFixed(2); log.top = IK[argmax(log.p)];
}
const notCat = l => l.yam && l.yam.catness < 0.3;
function templateSay(log) {
  const k = log.top; let h = 0; for (const ch of log.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const sc = log.scene, m = toMin(sc.time), night = m != null && (m >= 23 * 60 || m < 5 * 60);
  let line = LINES[k][h % LINES[k].length], care = CARE[k];
  if (k === 'attention' && night) line = '大半夜的，陪我玩嘛！';
  if ((sc.beh || []).includes('litter') || sc.place === 'litter') care = '在猫砂盆反复进出还叫，可能是尿路问题，公猫尤其危险，请尽快带去看兽医。';
  else if (k === 'mating' && catById(log.cat) && catById(log.cat).neutered === 'yes') care = '已经绝育还这样叫，可能是别的原因，留意它是不是不舒服。';
  return {line, intent: k, care};
}
function whyText(log) {
  const cnt = {}; log.ev.forEach(e => { cnt[e.type] = (cnt[e.type] || 0) + 1; });
  const sound = Object.entries(cnt).map(([t, n]) => (n > 1 ? n + ' 声' : '') + TYPES[t]).join('、');
  const e0 = log.ev.find(e => e.f0med && (e.type === 'meow' || e.type === 'chirp' || e.type === 'yowl'));
  const tone = e0 ? (e0.mods >= 2 ? '，声音一起一伏' : e0.slope > 1.5 ? '，尾音往上扬' : e0.slope < -1.5 ? '，尾音往下沉' : '') : '';
  const QP = Object.fromEntries(QPLACE), QB = Object.fromEntries(QBEH), pl = log.scene.place ? QP[log.scene.place] || PLACE_N[log.scene.place] : '';
  const bh = (log.scene.beh || []).map(b => QB[b] || BEH_N[b]).join('、');
  const sc = pl && bh ? '；当时在' + pl + '，' + bh : pl ? '；当时在' + pl : bh ? '；当时它' + bh : '';
  const fb = log.alpha > 0 ? '；也参考了你以前的纠正' : '';
  return '听到' + (/^\d/.test(sound) ? ' ' : '') + sound + tone + sc + fb + '。';
}
function healthFlag(log) {
  return log.top === 'distress' || log.p[IK.indexOf('distress')] > 0.35 || (log.scene.beh || []).includes('litter') || log.scene.place === 'litter' || log.ev.some(e => e.type === 'cry');
}
function confWord(p) { return p >= 0.6 ? '把握比较大' : p >= 0.4 ? '有点把握' : '不太确定'; }

/* ---------- feedback ---------- */
function attachClips(log, catId) {
  for (const c of Store.catList()) { const before = c.clips.length; c.clips = c.clips.filter(s => s.logId !== log.id); if (c.clips.length !== before) Store.cats.set(c.id, c); }
  const c = catById(catId); if (!c) return;
  log.ev.filter(vpUsable).forEach(e => c.clips.push({v: e.vp, src: 'fb', at: Date.now(), t: e.type, d: e.dur, logId: log.id}));
  trimClips(c);
}
function trimClips(c) { while (c.clips.length > 40) { const i = c.clips.findIndex(s => s.src === 'fb'); c.clips.splice(i >= 0 ? i : 0, 1); } }
function giveFeedback(log, intent, cat) {
  const pred = log.fb ? log.fb.pred : log.top, predCat = log.fb ? log.fb.predCat : log.cat;
  log.fb = {intent, cat: cat || null, pred, predCat: predCat || null, ok: intent === pred, at: Date.now()};
  attachClips(log, cat);
  Store.saveLog(log);
  S.fbOpen = false; renderResult(); renderHistory(); renderCats();
  toast(log.fb.ok ? '记下了，猜对了！' : '记下了，以后听到差不多的叫声会往这个意思猜');
}

/* ---------- pages ---------- */
function go(tab) {
  S.tab = tab;
  $$('.tab').forEach(s => { s.hidden = s.dataset.tab !== tab; });
  $$('nav.tabs button').forEach(b => { if (b.dataset.go === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  window.scrollTo(0, 0);
}
function renderResult() {
  const el = $('#result'), log = S.cur;
  $('#demoCard').hidden = !!(log && Store.logs.length > 2);
  if (!log) { el.innerHTML = ''; return; }
  const c = catById(log.cat), cats = Store.catList(), pTop = Math.max(...log.p);
  let h = '<div class="card result">';
  h += '<div class="who">' + (c ? '<span class="dot" style="--c:' + catColor(c) + '"></span>' + (log.catBy === 'camera' ? '摄像头看到是 ' : '听着像是 ') + esc(c.name) : cats.length ? '认不出是哪只猫' : '猫咪说') + '<span class="tag">猜的</span></div>';
  h += '<p class="say">' + esc(log.say.line) + '</p>';
  h += '<p class="intent">它可能在：<b>' + INAME[log.top] + '</b>（' + confWord(pTop) + '）</p>';
  if (notCat(log)) h += '<div class="box notcat"><b>这段可能不是猫叫</b>AI 只有 ' + Math.round(log.yam.catness * 100) + '% 把握是猫' + (log.yam.other && log.yam.other.p >= 0.2 ? '，听着更像' + esc(YNAME_ZH[log.yam.other.n] || '别的声音') : '') + '。如果确实是猫，可以不用管这条。</div>';
  if (healthFlag(log)) h += '<div class="box warn"><b>要留意</b>' + esc(log.say.care) + '</div>';
  else h += '<div class="box tip"><b>建议</b>' + esc(log.say.care) + '</div>';
  h += '<p class="why">' + esc(whyText(log)) + '</p>';
  if (S.audio.has(log.id)) h += '<button class="link" data-act="play">▶ 再听一遍刚才的声音</button>';
  /* feedback */
  if (S.fbOpen) {
    const d = S.fbDraft;
    h += '<p class="ask">它其实是在…</p><div class="choices">';
    INTENTS.forEach(it => { h += '<button class="choice" data-act="fb-int" data-v="' + it.k + '" aria-pressed="' + (d.intent === it.k) + '">' + it.n + '<small>' + esc(it.d) + '</small></button>'; });
    h += '</div>';
    if (cats.length) {
      h += '<p class="sub">是哪只猫？</p><div class="chips">';
      cats.forEach(k => { h += '<button class="chip" data-act="fb-cat" data-v="' + esc(k.id) + '" aria-pressed="' + (d.cat === k.id) + '"><span class="dot" style="--c:' + catColor(k) + '"></span>' + esc(k.name) + '</button>'; });
      h += '<button class="chip" data-act="fb-cat" data-v="" aria-pressed="' + (!d.cat) + '">不知道</button></div>';
    }
    h += '<div class="row2"><button class="btn pri" data-act="fb-save">保存</button><button class="btn" data-act="fb-cancel">算了</button></div>';
  } else if (log.fb) {
    const fc = catById(log.fb.cat);
    h += '<div class="done"><span class="' + (log.fb.ok ? 'ok' : 'no') + '">' + (log.fb.ok ? '✓ 你说猜对了' : '✗ 你说其实是：' + INAME[log.fb.intent]) + (fc ? '（' + esc(fc.name) + '）' : '') + '</span><button class="link" data-act="fb-no">改一下</button></div>';
  } else {
    h += '<p class="ask">猜对了吗？</p><div class="row2"><button class="btn good" data-act="fb-ok">✓ 猜对了</button><button class="btn" data-act="fb-no">✗ 不对</button></div>';
  }
  /* optional context */
  h += '<div class="more"><p class="sub">补充一下当时的情况，猜得更准（可以不填）</p>';
  h += '<p class="hint" style="margin:0 0 6px">它在哪儿？</p><div class="chips">' + QPLACE.map(([k, n]) => '<button class="chip" data-act="sc-place" data-v="' + k + '" aria-pressed="' + (log.scene.place === k) + '">' + n + '</button>').join('') + '</div>';
  h += '<p class="hint" style="margin:0 0 6px">它在做什么？</p><div class="chips">' + QBEH.map(([k, n]) => '<button class="chip" data-act="sc-beh" data-v="' + k + '" aria-pressed="' + (log.scene.beh || []).includes(k) + '">' + n + '</button>').join('') + '</div>';
  if (log.scene.cam && log.scene.cam.length) h += '<p class="hint">摄像头看到：' + log.scene.cam.map(b => BEH_N[b] || b).join('、') + '</p>';
  h += '</div>';
  h += '<button class="btn pri wide" data-act="listen" style="margin-top:6px">再听一次</button>';
  h += '<p class="hint" style="margin-top:10px">这是根据叫声和当时情况做的推测，不是真正的翻译。</p>';
  h += '</div>';
  el.innerHTML = h;
}
function renderHistory() {
  const logs = Store.logs, fbs = logs.filter(l => l.fb), ok = fbs.filter(l => l.fb.ok).length;
  let h = '<h2>听过的记录</h2>';
  if (!logs.length) h += '<p class="hint">还没有记录。每听一次都会记在这里。</p>';
  else {
    h += '<div class="stats"><span>一共 ' + logs.length + ' 次</span><span>你说猜对 ' + ok + ' 次</span><span>纠正 ' + (fbs.length - ok) + ' 次</span></div>';
    logs.slice(0, 80).forEach(l => {
      const c = catById((l.fb && l.fb.cat) || l.cat), it = l.fb ? l.fb.intent : l.top, d = new Date(l.at);
      const st = l.fb ? (l.fb.ok ? '<span class="st-ok">✓ 猜对</span>' : '<span class="st-no">✗ 已纠正</span>') : '<span class="st-wait">没说对不对</span>';
      h += '<button class="hrow" data-act="open" data-id="' + esc(l.id) + '"><span class="t"><span>' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hhmm(d) + ' · ' + (c ? esc(c.name) : '猫咪') + ' · ' + INAME[it] + '</span>' + st + '</span><span class="l">' + esc(l.say ? l.say.line : '') + '</span></button>';
    });
  }
  $('#history').innerHTML = h;
}
function renderCats() {
  const cats = Store.catList();
  let h = '';
  if (cats.length) h += '<h2 style="margin:4px 0 10px">我家的猫</h2>';
  cats.forEach(c => {
    const n = c.clips.length;
    h += '<div class="card cat"><h3><span class="dot" style="--c:' + catColor(c) + '"></span>' + esc(c.name) + '</h3>';
    h += '<p class="hint" style="margin:0">' + ({adult: '成年', kitten: '小猫', senior: '老猫'}[c.age] || '') + ' · ' + ({yes: '已绝育', no: '没绝育', u: '绝育不清楚'}[c.neutered] || '') + ' · 已录 ' + n + ' 段叫声' + (n < 3 ? '，最好录 3 段以上' : '') + '</p>';
    h += '<div class="acts"><button class="btn pri" data-act="enroll-rec" data-id="' + esc(c.id) + '">🎙 录它的叫声</button><button class="btn" data-act="enroll-file" data-id="' + esc(c.id) + '">选手机里的录音</button></div>';
    h += '<div class="acts">' + (S.delAsk === c.id ? '<span>确定删掉' + esc(c.name) + '？</span><button class="btn" data-act="del-cat-yes" data-id="' + esc(c.id) + '">删掉</button><button class="link" data-act="del-no">不删</button>' : '<button class="link" data-act="del-cat" data-id="' + esc(c.id) + '">删掉这只猫</button>') + '</div></div>';
  });
  $('#catList').innerHTML = h;
  const f = Store.feed; ['#feed1', '#feed2', '#feed3'].forEach((s, i) => { if (document.activeElement !== $(s)) $(s).value = f[i] || ''; });
  $('#wipeRow').innerHTML = S.delAsk === 'wipe' ? '<span>记录和登记的猫都会删掉，确定吗？</span><button class="btn" data-act="wipe-yes">确定清空</button><button class="link" data-act="del-no">不清空</button>' : '<button class="btn" data-act="wipe">清空所有记录</button>';
}
function renderDemos() {
  $('#demoRow').innerHTML = DEMOS.map(d => '<button class="chip" data-act="demo" data-k="' + d.k + '">▶ ' + d.label + '</button>').join('');
}

/* ---------- cats: enrol voiceprints ---------- */
async function enrollClips(catId, xs) {
  const c = catById(catId); if (!c) return;
  let added = 0, bad = 0;
  for (let i = 0; i < xs.length; i++) {
    try {
      busy('正在记住' + c.name + '的声音…'); await frame();
      const x = xs[i], A = analyze(x);
      if (A.events && A.events.length) await listenYam(A, x, '正在记住' + c.name + '的声音');
      const evs = (A.events || []).filter(vpUsable);
      evs.forEach(e => c.clips.push({v: e.vp, src: 'enroll', at: Date.now(), t: e.type, d: +e.dur.toFixed(2)}));
      added += evs.length; if (!evs.length) bad++;
    } catch (e) { bad++; }
  }
  busy(''); trimClips(c); Store.cats.set(c.id, c); Store.save(); renderCats();
  toast(added ? '记住了' + c.name + '的 ' + added + ' 声叫声' + (bad ? '；有一段没听到清楚的喵叫' : '') : '没听到清楚的喵叫。等它“喵”的时候再录一次', 6000);
}
async function enrollFiles(catId, files) {
  const xs = [];
  busy('正在读取…');
  for (const f of files) { try { xs.push((await decodeFile(f)).x); } catch (e) {} }
  busy('');
  if (!xs.length) { toast('这些文件读不出声音'); return; }
  enrollClips(catId, xs);
}

/* ---------- demos: real cat recordings released as CC0 on Freesound (clips from ESC-50) ---------- */
const DEMOS = [
  {k: 'want', f: '4-149940-B', label: '饭点在饭盆旁叫', scene: {time: '18:25', place: 'kitchen', beh: ['stare']}},
  {k: 'door', f: '5-214759-A', label: '在门口叫', scene: {time: '16:00', place: 'door', beh: []}},
  {k: 'fight', f: '3-146972-A', label: '炸毛低吼', scene: {time: '21:40', place: null, beh: ['ears']}}];
async function runDemo(k) {
  const d = DEMOS.find(x => x.k === k); if (!d || S.busy) return;
  busy('正在读取例子…');
  let x; try { const r = await fetch('demo/' + d.f + '.wav'); if (!r.ok) throw 0; x = parseWav(await r.arrayBuffer()); } catch (e) { busy(''); toast('例子没读取成功，检查一下网络'); return; }
  play(x);
  await runClip(x, {src: 'demo', demo: d.label, scene: {...d.scene, beh: [...d.scene.beh]}});
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],[data-go],[data-size]'); if (!t) return;
  if (t.dataset.go) { go(t.dataset.go); return; }
  if (t.dataset.size && t.closest('.sizebar')) { setSize(t.dataset.size); return; }
  const a = t.dataset.act, log = S.cur;
  if (a === 'listen') recStart({kind: 'listen'});
  else if (a === 'rec-stop') recStop(false);
  else if (a === 'rec-cancel') recStop(true);
  else if (a === 'upload') $('#file').click();
  else if (a === 'demo') runDemo(t.dataset.k);
  else if (a === 'play' && log) { const x = S.audio.get(log.id); if (x) play(x); }
  else if (a === 'open') { const l = Store.logs.find(x => x.id === t.dataset.id); if (l) { S.cur = l; S.fbOpen = false; go('listen'); renderResult(); setTimeout(() => $('#result').scrollIntoView({block: 'start'}), 30); } }
  else if (a === 'fb-ok' && log) giveFeedback(log, log.top, log.cat);
  else if (a === 'fb-no' && log) { S.fbOpen = true; S.fbDraft = {intent: log.fb ? log.fb.intent : null, cat: log.fb ? log.fb.cat : log.cat}; renderResult(); }
  else if (a === 'fb-int') { S.fbDraft.intent = t.dataset.v; renderResult(); }
  else if (a === 'fb-cat') { S.fbDraft.cat = t.dataset.v || null; renderResult(); }
  else if (a === 'fb-save' && log) { if (!S.fbDraft.intent) { toast('先点一下它其实是在做什么'); return; } giveFeedback(log, S.fbDraft.intent, S.fbDraft.cat); }
  else if (a === 'fb-cancel') { S.fbOpen = false; renderResult(); }
  else if ((a === 'sc-place' || a === 'sc-beh') && log) {
    const v = t.dataset.v, sc = log.scene;
    if (a === 'sc-place') sc.place = sc.place === v ? null : v;
    else sc.beh = (sc.beh || []).includes(v) ? sc.beh.filter(x => x !== v) : [...(sc.beh || []), v];
    const before = log.top; compute(log); if (log.top !== before || !log.say) log.say = templateSay(log); else log.say.care = templateSay(log).care;
    Store.saveLog(log); renderResult(); renderHistory();
    if (log.top !== before) toast('改猜成「' + INAME[log.top] + '」了');
  }
  else if (a === 'enroll-rec') recStart({kind: 'enroll', catId: t.dataset.id});
  else if (a === 'enroll-file') { S.enrollFor = t.dataset.id; $('#enrollFile').click(); }
  else if (a === 'del-cat') { S.delAsk = t.dataset.id; renderCats(); }
  else if (a === 'del-cat-yes') { Store.cats.delete(t.dataset.id); Store.save(); S.delAsk = null; renderCats(); if (S.cur) renderResult(); }
  else if (a === 'del-no') { S.delAsk = null; renderCats(); }
  else if (a === 'wipe') { S.delAsk = 'wipe'; renderCats(); }
  else if (a === 'wipe-yes') { Store.cats.clear(); Store.logs = []; Store.save(); S.cur = null; S.delAsk = null; renderAll(); toast('都清空了'); }
  else if (a === 'install') { go('cats'); setTimeout(() => $('#installHelp').scrollIntoView({behavior: 'smooth', block: 'start'}), 50); }
  else if (a === 'install-now' && S.installEvt) { S.installEvt.prompt(); S.installEvt.userChoice.finally(() => { S.installEvt = null; $('#installNow').hidden = true; }); }
});
$('#addForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#nName').value.trim(); if (!name) return;
  const c = {id: newId('c'), name, age: $('#nAge').value, sex: 'u', neutered: $('#nNeu').value, note: '', slot: nextSlot(), at: Date.now(), clips: []};
  Store.cats.set(c.id, c); Store.save(); $('#nName').value = '';
  renderCats(); toast('登记好了。点“录它的叫声”，等' + name + '叫的时候录几次', 6000);
});
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || S.busy) return;
  busy('正在读取…');
  try { const {x, cut} = await decodeFile(f); if (cut) toast('录音超过 20 秒，只分析了声音最响的 20 秒'); await runClip(x, {src: 'upload'}); }
  catch (err) { busy(''); toast(err && err.msg ? err.msg : '读取失败了，换个文件试试'); }
});
$('#enrollFile').addEventListener('change', e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length && S.enrollFor) enrollFiles(S.enrollFor, fs.slice(0, 8)); });
['#feed1', '#feed2', '#feed3'].forEach(s => $(s).addEventListener('change', () => {
  Store.feed = ['#feed1', '#feed2', '#feed3'].map(q => $(q).value).filter(v => /^\d{2}:\d{2}$/.test(v));
  Store.save(); toast(Store.feed.length ? '记住了，饭点是 ' + Store.feed.join('、') : '饭点清空了');
}));
document.addEventListener('visibilitychange', () => { if (document.hidden && S.rec) recStop(true); });

/* ---------- install to home screen ---------- */
const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvt = e; $('#installNow').hidden = false; });
window.addEventListener('appinstalled', () => { $('#installCard').hidden = true; toast('放好了，以后点桌面上的“喵语”图标就能用'); });

/* ---------- for the camera module that will plug in later ---------- */
function publicResult(l) { return {id: l.id, at: l.at, cat: l.cat, catName: (catById(l.cat) || {}).name || null, intent: l.top, intentName: INAME[l.top], p: Object.fromEntries(IK.map((k, i) => [k, l.p[i]])), line: l.say && l.say.line, notCat: !!notCat(l)}; }
window.miaoyu = {
  version: 1,
  behaviours: BEHAV.map(([k, n]) => ({key: k, name: n})),
  cats: () => Store.catList().map(c => ({id: c.id, name: c.name})),
  /** 摄像头看到的行为（behaviours 里的 key），3 分钟内的会自动当作下一次听叫声的“当时情况” */
  reportBehavior(beh, catId) { return camHint(beh, catId, false); },
  /** 每次听完都会把结果交给 fn */
  onResult(fn) { if (typeof fn === 'function') listeners.push(fn); },
  lastResult: () => S.cur ? publicResult(S.cur) : null,
  /** 摄像头版要的格式：{type:'cat-audio-event', catName, label, intent, emotion, confidence, source} */
  lastAudioEvent: () => S.cur ? audioEvent(S.cur) : null,
  mount: () => document.getElementById('cameraMount'),
};

/* 摄像头页面（打开本页的窗口或外层 iframe）发来的行为：{type:'cat-behavior-event', behavior, catId, catName} */
window.addEventListener('message', e => {
  if (!e.source || e.source === window || (e.source !== window.opener && e.source !== window.parent)) return;
  const d = e.data; if (!d || d.type !== 'cat-behavior-event' || typeof d.behavior !== 'string') return;
  let cat = d.catId && Store.cats.has(d.catId) ? d.catId : null;
  if (!cat && d.catName) { const c = Store.catList().find(x => x.name === String(d.catName).trim()); if (c) cat = c.id; }
  camHint(d.behavior, cat, true);
});

function renderAll() { renderResult(); renderHistory(); renderCats(); renderDemos(); }

/* ---------- boot ---------- */
setSize(document.documentElement.getAttribute('data-size') || 'l');
Store.load();
if (Store.logs.length) S.cur = Store.logs[0];
renderAll();
if (!Store.ok) toast('这个浏览器不让保存记录，关掉页面记录就没了', 7000);
$('#installCard').hidden = standalone();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(r => r.update && r.update()).catch(() => {});
setTimeout(loadYam, 400);
})();
