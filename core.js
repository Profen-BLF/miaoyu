/* ===== core: sound synthesis, analysis, matching. No DOM in this part. ===== */
const SR = 16000, N = 512, HOP = 160, NMEL = 40, FMIN = 60, FMAX = 7000, NCEP = 13, YW = 320, YMAX = 160, YMIN = 10;
const INTENTS = [
  {k: 'food', n: '讨食', d: '饿了，想要吃的'},
  {k: 'attention', n: '求关注', d: '打招呼、想被理、想开门'},
  {k: 'content', n: '满足', d: '放松舒服，常伴呼噜'},
  {k: 'annoyed', n: '不满', d: '别碰我、警告、害怕'},
  {k: 'distress', n: '痛苦不适', d: '疼、难受、焦虑'},
  {k: 'mating', n: '发情', d: '求偶呼唤'}];
const IK = INTENTS.map(i => i.k);
const INAME = Object.fromEntries(INTENTS.map(i => [i.k, i.n]));
const TYPES = {meow: '喵叫', chirp: '短鸣', purr: '呼噜', hiss: '哈气', growl: '低吼', yowl: '长嚎', cry: '尖叫'};
const TK = Object.keys(TYPES);
const sig = (x, c, w) => 1 / (1 + Math.exp(-(x - c) / w));
const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
const median = a => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
const zeroI = () => Object.fromEntries(IK.map(k => [k, 0]));
const softmax = a => { const m = Math.max(...a), e = a.map(v => Math.exp(v - m)), s = e.reduce((p, q) => p + q, 0); return e.map(v => v / s); };
const normalize = a => { const s = a.reduce((p, q) => p + q, 0) || 1; return a.map(v => v / s); };

/* ---------- FFT, mel filters, DCT ---------- */
const HANN = Float32Array.from({length: N}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
const fft = (() => {
  const cs = new Float32Array(N / 2), sn = new Float32Array(N / 2), rev = new Uint16Array(N);
  for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 9; b++) r = (r << 1) | ((i >> b) & 1); rev[i] = r; }
  return (re, im) => {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size *= 2) {
      const half = size / 2, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const l = i + j + half, tr = re[l] * cs[k] + im[l] * sn[k], ti = im[l] * cs[k] - re[l] * sn[k];
        re[l] = re[i + j] - tr; im[l] = im[i + j] - ti; re[i + j] += tr; im[i + j] += ti;
      }
    }
  };
})();
const hz2mel = f => 2595 * Math.log10(1 + f / 700), mel2hz = m => 700 * (10 ** (m / 2595) - 1);
const MELFB = (() => {
  const a = hz2mel(FMIN), b = hz2mel(FMAX), pts = [];
  for (let i = 0; i < NMEL + 2; i++) pts.push(mel2hz(a + (b - a) * i / (NMEL + 1)) * N / SR);
  const fb = [];
  for (let m = 1; m <= NMEL; m++) {
    const lo = pts[m - 1], c = pts[m], hi = pts[m + 1], w = [];
    for (let k = Math.floor(lo); k <= Math.ceil(hi); k++) { const v = k < c ? (k - lo) / (c - lo) : (hi - k) / (hi - c); if (v > 0) w.push([k, v]); }
    fb.push(w);
  }
  return fb;
})();
const DCT = Array.from({length: NCEP}, (_, k) => Float32Array.from({length: NMEL}, (_, m) => Math.cos(Math.PI * k * (m + 0.5) / NMEL) * Math.sqrt((k ? 2 : 1) / NMEL)));

/* ---------- resample any rate to 16 kHz ---------- */
function resample(x, sr) {
  if (Math.abs(sr - SR) < 1) return Float32Array.from(x);
  const ratio = sr / SR, n = Math.floor(x.length / ratio), y = new Float32Array(n), L = x.length;
  let h = null, M = 0;
  if (sr > SR) {
    const fc = 7600 / sr; M = 32; h = new Float32Array(M + 1); let s = 0;
    for (let i = 0; i <= M; i++) { const t = i - M / 2, w = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / M); h[i] = (t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t)) * w; s += h[i]; }
    for (let i = 0; i <= M; i++) h[i] /= s;
  }
  const at = j => { if (!h) return j >= 0 && j < L ? x[j] : 0; let a = 0; for (let i = 0; i <= M; i++) { const q = j + i - M / 2; if (q >= 0 && q < L) a += h[i] * x[q]; } return a; };
  for (let k = 0; k < n; k++) { const p = k * ratio, j = Math.floor(p), f = p - j; y[k] = at(j) * (1 - f) + at(j + 1) * f; }
  return y;
}

/* ---------- YIN pitch for one frame ---------- */
function yin(x, s, d) {
  if (s + YW + YMAX > x.length) return [0, 1];
  let run = 0; d[0] = 1;
  for (let t = 1; t <= YMAX; t++) {
    let acc = 0; for (let j = 0; j < YW; j++) { const v = x[s + j] - x[s + j + t]; acc += v * v; }
    run += acc; d[t] = run > 0 ? acc * t / run : 1;
  }
  let best = -1, bv = 1;
  for (let t = YMIN; t < YMAX; t++) if (d[t] < 0.15) { while (t + 1 <= YMAX && d[t + 1] < d[t]) t++; best = t; bv = d[t]; break; }
  if (best < 0) for (let t = YMIN; t <= YMAX; t++) if (d[t] < bv) { bv = d[t]; best = t; }
  if (best < 0) return [0, 1];
  let tt = best;
  if (best > YMIN && best < YMAX) { const a = d[best - 1], b = d[best], c = d[best + 1], den = a - 2 * b + c; if (den > 0) tt = best + 0.5 * (a - c) / den; }
  return [SR / tt, bv];
}

/* ---------- purr pulse periodicity (20-40 pulses per second) ---------- */
function purrR(x, s, e) {
  e = Math.min(x.length, e, s + 6 * SR);
  const n0 = e - s; if (n0 < 0.6 * SR) return 0;
  const sq = new Float32Array(n0); for (let i = 0; i < n0; i++) sq[i] = x[s + i] * x[s + i];
  const box = (a, w) => { const o = new Float32Array(a.length); let acc = 0; for (let i = 0; i < a.length; i++) { acc += a[i]; if (i >= w) acc -= a[i - w]; o[i] = acc / Math.min(i + 1, w); } return o; };
  const sm = box(box(sq, 160), 160), D = 32, n = Math.floor(n0 / D), env = new Float32Array(n);
  for (let i = 0; i < n; i++) env[i] = Math.sqrt(sm[i * D]);
  const m1 = box(env, 3), m2 = box(env, 20), bp = new Float32Array(n);
  for (let i = 0; i < n; i++) bp[i] = m1[i] - m2[i];
  const r = L => { let sxy = 0, sxx = 0, syy = 0; for (let i = 20; i + L < n; i++) { const p = bp[i], q = bp[i + L]; sxy += p * q; sxx += p * p; syy += q * q; } return sxy / Math.sqrt(sxx * syy + 1e-20); };
  let best = 0;
  for (let L = 14; L <= 30; L++) best = Math.max(best, r(L) - 0.6 * Math.max(0, r(Math.round(L / 2))));
  return best;
}

/* ---------- the analysis of one clip ---------- */
function analyze(raw) {
  const x = new Float32Array(raw.length); let py = 0, px = 0;
  for (let i = 0; i < raw.length; i++) { const v = raw[i]; py = v - px + 0.995 * py; px = v; x[i] = py; }
  const nF = Math.max(1, Math.floor((x.length - N) / HOP) + 1);
  const db = new Float32Array(nF), cent = new Float32Array(nF), flat = new Float32Array(nF), low = new Float32Array(nF);
  const lm = new Array(nF), cc = new Array(nF);
  const re = new Float32Array(N), im = new Float32Array(N), P = new Float32Array(N / 2 + 1);
  const kLo = Math.round(300 * N / SR), kHi = Math.round(FMAX * N / SR), k500 = Math.round(500 * N / SR);
  for (let f = 0; f < nF; f++) {
    const s = f * HOP; let e = 0;
    for (let i = 0; i < N; i++) { const v = x[s + i] || 0; e += v * v; re[i] = v * HANN[i]; im[i] = 0; }
    db[f] = 10 * Math.log10(e / N + 1e-12);
    fft(re, im);
    for (let k = 0; k <= N / 2; k++) P[k] = re[k] * re[k] + im[k] * im[k];
    let sp = 0, sw = 0, lg = 0, cnt = 0, le = 0, tot = 0;
    for (let k = 2; k <= kHi; k++) { const p = P[k] + 1e-12; tot += p; if (k < k500) le += p; if (k >= kLo) { sp += p; sw += p * k; lg += Math.log(p); cnt++; } }
    cent[f] = sw / sp * SR / N; flat[f] = Math.exp(lg / cnt) / (sp / cnt); low[f] = le / tot;
    const m = new Float32Array(NMEL);
    for (let j = 0; j < NMEL; j++) { let a = 0; for (const [k, w] of MELFB[j]) a += P[k] * w; m[j] = 10 * Math.log10(a + 1e-10); }
    lm[f] = m;
    const c = new Float32Array(NCEP);
    for (let k = 0; k < NCEP; k++) { let a = 0; const d = DCT[k]; for (let j = 0; j < NMEL; j++) a += d[j] * m[j]; c[k] = a; }
    cc[f] = c;
  }
  const srt = Float32Array.from(db).sort(), q = p => srt[Math.min(nF - 1, Math.max(0, Math.floor(p * (nF - 1))))];
  const floor = q(0.15), peak = q(0.995);
  const A = {dur: x.length / SR, nF, db, lm, floor, peak, events: [], f0: new Float32Array(nF), per: new Float32Array(nF)};
  if (peak < -72) { A.tooQuiet = true; return A; }
  let thr = Math.max(floor + 8, peak - 30);
  if (peak - floor < 12) thr = Math.max(peak - 20, -74);
  const act = Uint8Array.from(db, v => v > thr ? 1 : 0);
  const runs = [];
  for (let f = 0; f < nF;) { if (!act[f]) { f++; continue; } let g = f; while (g < nF && act[g]) g++; runs.push([f, g]); f = g; }
  const merged = [];
  for (const r of runs) { const L = merged[merged.length - 1]; if (L && r[0] - L[1] <= 15) L[1] = r[1]; else merged.push([...r]); }
  let evs = merged.filter(r => r[1] - r[0] >= 6).map(([a, b]) => [Math.max(0, a - 2), Math.min(nF, b + 2)]);
  if (evs.length > 12) evs = evs.sort((p, r) => (r[1] - r[0]) - (p[1] - p[0])).slice(0, 12).sort((p, r) => p[0] - r[0]);
  if (!evs.length) { A.noEvents = true; return A; }
  const yb = new Float32Array(YMAX + 1);
  for (const [a, b] of evs) for (let f = a; f < b; f++) {
    if (db[f] < thr - 6) continue;
    const [hz, ap] = yin(x, f * HOP, yb);
    A.per[f] = 1 - ap; A.f0[f] = ap < 0.3 && hz >= 100 && hz <= 1600 ? hz : 0;
  }
  A.events = evs.map(([a, b]) => eventFeats(A, x, a, b, {cent, flat, low, cc, thr}));
  A.ivec = intentVec(A.events);
  return A;
}

function eventFeats(A, x, a, b, F) {
  const len = b - a, dur = len * HOP / SR;
  const fz = []; for (let f = a; f < b; f++) if (A.f0[f] > 0) fz.push(f);
  const m0 = median(fz.map(f => A.f0[f]));
  for (const f of fz) { const r = A.f0[f] / m0; if (r > 1.8 && r < 2.25) A.f0[f] /= 2; else if (r > 0.44 && r < 0.56) A.f0[f] *= 2; }
  let rs = 0, rn = 0;
  for (let i = 1; i < fz.length; i++) if (fz[i] - fz[i - 1] === 1) { rs += Math.abs(12 * Math.log2(A.f0[fz[i]] / A.f0[fz[i - 1]])); rn++; }
  const sm = fz.map((f, i) => median(fz.slice(Math.max(0, i - 2), i + 3).map(g => A.f0[g])));
  fz.forEach((f, i) => { A.f0[f] = sm[i]; });
  const Fv = fz.map(f => A.f0[f]);
  const e = {a, b, t0: a * HOP / SR, dur, vr: fz.length / len, rough: rn ? rs / rn : 0, f0med: 0, p10: 0, p90: 0, rangeSt: 0, slope: 0, mid: 0, mods: 0};
  if (Fv.length >= 4) {
    const s = [...Fv].sort((p, q) => p - q);
    e.f0med = s[s.length >> 1]; e.p10 = s[Math.floor(0.1 * (s.length - 1))]; e.p90 = s[Math.ceil(0.9 * (s.length - 1))];
    e.rangeSt = 12 * Math.log2(e.p90 / e.p10);
    const st = Fv.map(v => 12 * Math.log2(v / e.f0med)), t3 = Math.max(1, Math.floor(st.length / 3));
    const m1 = mean(st.slice(0, t3)), m3 = mean(st.slice(st.length - t3)), midPart = st.slice(t3, st.length - t3);
    const m2 = midPart.length ? mean(midPart) : (m1 + m3) / 2;
    e.slope = m3 - m1; e.mid = m2 - Math.max(m1, m3);
    let dir = 0, ext = st[0];
    for (const v of st) {
      if (dir === 0) { if (v > ext + 1.5) { dir = 1; ext = v; } else if (v < ext - 1.5) { dir = -1; ext = v; } }
      else if (dir === 1) { if (v > ext) ext = v; else if (v < ext - 1.5) { dir = -1; ext = v; e.mods++; } }
      else { if (v < ext) ext = v; else if (v > ext + 1.5) { dir = 1; ext = v; e.mods++; } }
    }
  } else e.vr = Math.min(e.vr, 0.1);
  const loud = []; for (let f = a; f < b; f++) if (A.db[f] > F.thr - 6) loud.push(f);
  const fr = loud.length ? loud : Array.from({length: len}, (_, i) => a + i);
  e.cent = mean(fr.map(f => F.cent[f])); e.flat = mean(fr.map(f => F.flat[f])); e.low = mean(fr.map(f => F.low[f]));
  e.hv = fz.length ? mean(fz.map(f => A.per[f])) : mean(fr.map(f => A.per[f]));
  e.loud = Math.max(...fr.map(f => A.db[f])) - A.floor;
  e.mm = []; e.ms = [];
  for (let k = 0; k < NCEP; k++) { const v = fr.map(f => F.cc[f][k]), m = mean(v); e.mm.push(m); e.ms.push(Math.sqrt(mean(v.map(u => (u - m) ** 2)))); }
  e.purr = purrR(x, a * HOP, b * HOP + N);
  e.tp = typeScores(e);
  e.type = TK.reduce((p, q) => e.tp[q] > e.tp[p] ? q : p, 'meow');
  e.vp = vpVec(e);
  return e;
}

function typeScores(e) {
  const v = e.vr, d = e.dur, f = e.f0med, purr = sig(e.purr, 0.42, 0.06);
  const S = {
    purr: purr * sig(-e.cent, -1400, 180) * sig(d, 1.0, 0.25) * (1 - 0.7 * v),
    hiss: sig(e.flat, 0.28, 0.05) * sig(e.cent, 2200, 300) * (1 - v) * sig(d, 0.25, 0.08),
    growl: (f ? sig(-f, -260, 25) : 0.3 * (1 - purr)) * sig(d, 0.5, 0.12) * sig(-e.cent, -2200, 300) * (1 - 0.7 * purr),
    chirp: v * sig(-d, -0.42, 0.06) * (0.4 + 0.6 * sig(e.slope, 0.3, 0.6)) * (f ? sig(f, 280, 40) : 0),
    yowl: v * sig(d, 1.25, 0.15) * sig(e.rangeSt + 2.5 * e.mods, 7, 1.5) * (f ? sig(f, 260, 40) : 0),
    cry: sig(v, 0.3, 0.08) * (f ? sig(f, 820, 60) : 0) * sig(d, 0.35, 0.08),
    meow: v * sig(d, 0.3, 0.06) * sig(-d, -1.5, 0.2) * (f ? sig(f, 270, 40) * sig(-f, -880, 60) : 0),
  };
  const tot = TK.reduce((s, k) => s + S[k], 0);
  const out = {}; for (const k of TK) out[k] = tot > 1e-6 ? S[k] / tot : 1 / TK.length;
  out._conf = Math.min(1, tot * 1.5);
  return out;
}

/* ---------- intent: acoustic evidence ---------- */
const TYPE_INT = {
  meow: {food: .9, attention: 1, content: .1, annoyed: .2, distress: .3, mating: .1},
  chirp: {food: .5, attention: 1.6, content: .6},
  purr: {content: 2.2, food: .2, attention: .2, distress: .3},
  hiss: {annoyed: 2.6, distress: .6},
  growl: {annoyed: 2.3, distress: .7},
  yowl: {mating: 1.9, distress: .9, attention: .4},
  cry: {distress: 2.4, annoyed: .7},
};
function acoustic(evs) {
  const L = zeroI(); let W = 0;
  for (const e of evs) {
    const w = Math.min(2.5, 0.4 + e.dur); W += w;
    for (const t of TK) { const p = e.tp[t]; if (p < 0.02) continue; for (const k in TYPE_INT[t]) L[k] += w * p * TYPE_INT[t][k]; }
    const pm = e.tp.meow + e.tp.chirp * 0.5;
    if (pm > 0.05 && e.f0med) {
      if (e.mid > 1.2) L.food += w * pm * 0.6;
      else if (e.slope > 1.5) { L.food += w * pm * 0.45; L.attention += w * pm * 0.35; }
      else if (e.slope < -1.5) { L.annoyed += w * pm * 0.5; L.distress += w * pm * 0.5; }
      if (e.dur > 1.1) { L.distress += w * pm * 0.4; L.food += w * pm * 0.3; L.mating += w * pm * 0.2; }
      else if (e.dur < 0.5) L.attention += w * pm * 0.4;
      if (e.f0med > 750) { L.distress += w * pm * 0.3; L.food += w * pm * 0.2; } else if (e.f0med < 350) L.annoyed += w * pm * 0.3;
      if (e.hv < 0.62 || e.rough > 0.9) { L.distress += w * pm * 0.5; L.annoyed += w * pm * 0.3; }
    }
    if (e.tp.purr > 0.3 && e.vr > 0.12 && e.f0med >= 220 && e.f0med <= 650) L.food += w * e.tp.purr * 1.1;
  }
  for (const k of IK) L[k] /= Math.max(W, 1e-6);
  const calls = evs.filter(e => e.tp.meow + e.tp.chirp > 0.5);
  if (calls.length >= 3 && (calls[calls.length - 1].t0 - calls[0].t0) / (calls.length - 1) < 2.5) { L.food += 0.6; L.attention += 0.45; }
  return L;
}

/* ---------- intent: scene evidence ---------- */
const PLACES = [['living', '客厅'], ['kitchen', '厨房/饭盆旁'], ['door', '门口/窗边'], ['bed', '卧室/沙发'], ['litter', '猫砂盆旁'], ['vet', '航空箱/医院'], ['out', '户外/其他']];
const BEHAV = [['rub', '蹭腿/绕脚'], ['tailup', '尾巴竖直'], ['stare', '盯着饭盆'], ['paw', '扒门/扒窗'], ['ears', '飞机耳/炸毛'], ['hide', '躲起来/弓背不动'], ['roll', '打滚/翘屁股'], ['litter', '频繁进出猫砂盆'], ['knead', '踩奶/眯眼'], ['play', '刚玩过/很兴奋']];
const PLACE_MOD = {kitchen: {food: 1.1}, door: {attention: .8, mating: .15}, bed: {content: .5, attention: .3}, litter: {distress: 1.1}, vet: {annoyed: .9, distress: .7}};
const BEH_MOD = {rub: {attention: .6, food: .4, content: .2}, tailup: {attention: .5, food: .3, content: .3}, stare: {food: 1.3}, paw: {attention: .9}, ears: {annoyed: 1.4, distress: .3}, hide: {distress: 1.1, annoyed: .3}, roll: {mating: 1.2, content: .2}, litter: {distress: 1.6}, knead: {content: 1.2}, play: {attention: .4, content: .2}};
const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim()); return m ? (+m[1]) * 60 + (+m[2]) : null; };
function sceneLogits(sc, cat, feed) {
  const L = zeroI(), add = o => { for (const k in o || {}) L[k] += o[k]; };
  add(PLACE_MOD[sc.place]);
  for (const b of sc.beh || []) add(BEH_MOD[b]);
  const m = toMin(sc.time);
  if (m != null) {
    let best = 1e9; for (const t of feed || []) { const ft = toMin(t); if (ft != null) best = Math.min(best, Math.abs(ft - m), 1440 - Math.abs(ft - m)); }
    if (best <= 45) L.food += 1; else if (best <= 90) L.food += 0.4;
    const h = Math.floor(m / 60); if (h >= 23 || h < 5) { L.attention += 0.25; L.mating += 0.35; }
  }
  if (cat) {
    if (cat.neutered === 'yes') L.mating -= 1.8;
    if (cat.age === 'kitten') { L.attention += 0.2; L.mating -= 1; }
    if (cat.age === 'senior') L.distress += 0.2;
  }
  return L;
}

/* ---------- intent: features for learning from corrections ---------- */
function intentVec(evs) {
  let W = 0; const v = new Array(14).fill(0);
  for (const e of evs) {
    const w = Math.min(2.5, 0.4 + e.dur); W += w;
    TK.forEach((t, i) => v[i] += w * e.tp[t]);
    v[7] += w * Math.max(-1.5, Math.min(1.5, e.slope / 6)); v[8] += w * Math.max(-1.5, Math.min(1.5, e.mid / 6));
    v[9] += w * Math.log2(e.dur + 0.1) / 2; v[10] += w * (e.f0med ? Math.log2(e.f0med / 500) : 0);
    v[11] += w * e.hv; v[12] += w * e.vr;
  }
  for (let i = 0; i < 13; i++) v[i] /= W || 1;
  v[13] = Math.min(evs.length, 6) / 4;
  return v.map(u => +u.toFixed(3));
}
function inferIntent(A, sc, cat, feed, examples) {
  const ac = acoustic(A.events), sl = sceneLogits(sc, cat, feed);
  let p = softmax(IK.map(k => ac[k] + sl[k]));
  const prior = p.slice();
  let M = 0; const m = IK.map(() => 0);
  for (const ex of examples || []) {
    if (!ex.v || IK.indexOf(ex.k) < 0) continue;
    let k;
    if (ex.e && A.yemb) k = Math.exp(-(1 - cosSim(ex.e, A.yemb)) / 0.05);
    else { let d = 0; for (let i = 0; i < ex.v.length; i++) d += (ex.v[i] - A.ivec[i]) ** 2; k = Math.exp(-d / (2 * 0.5 * 0.5)); }
    k *= ex.w; m[IK.indexOf(ex.k)] += k; M += k;
  }
  let alpha = 0;
  if (M > 0.05) { alpha = Math.min(1.2, M / (M + 1.5) * 1.4); const pk = m.map(x => (x + 0.15) / (M + 0.9)); p = normalize(p.map((x, i) => x * Math.pow(pk[i], alpha))); }
  return {p, prior, ac, sl, alpha, M};
}

/* ---------- voiceprint: which cat ---------- */
const VPW = [...Array(12).fill(1), ...Array(12).fill(0.4), 2.2, 0.4, 0.6, 0.4];
const VPF = [...Array(12).fill(2.5), ...Array(12).fill(1.2), 0.1, 1.5, 0.12, 0.06];
function vpVec(e) {
  const v = [];
  for (let k = 1; k < NCEP; k++) v.push(e.mm[k]);
  for (let k = 1; k < NCEP; k++) v.push(e.ms[k]);
  v.push(e.f0med ? Math.log2(e.f0med) : null, e.f0med ? e.rangeSt : null, Math.log2(e.cent + 1), e.hv);
  return v.map(u => u == null || !isFinite(u) ? null : +u.toFixed(3));
}
const vpUsable = e => e.vr >= 0.3 && (e.tp.meow + e.tp.chirp + e.tp.yowl + e.tp.cry) > 0.4;
function matchCats(evs, cats) {
  cats = cats.filter(c => c.clips && c.clips.length);
  if (!cats.length) return null;
  const Q = evs.filter(vpUsable), low = !Q.length, use = low ? evs : Q;
  const all = cats.flatMap(c => c.clips.map(s => s.v)).concat(use.map(e => e.vp));
  const D = VPW.length, sd = [];
  for (let d = 0; d < D; d++) {
    const vals = all.map(v => v[d]).filter(u => u != null), m = mean(vals);
    sd.push(Math.max(VPF[d], Math.sqrt(mean(vals.map(u => (u - m) ** 2)))));
  }
  const dist = (a, b) => { let s = 0, ws = 0; for (let d = 0; d < D; d++) { if (a[d] == null || b[d] == null) continue; const z = (a[d] - b[d]) / sd[d]; s += VPW[d] * z * z; ws += VPW[d]; } return ws ? Math.sqrt(s / ws) : 9; };
  const loo = [];
  for (const c of cats) if (c.clips.length >= 2) for (const s of c.clips) loo.push(Math.min(...c.clips.filter(o => o !== s).map(o => dist(s.v, o.v))));
  const wt = Math.min(1, loo.length / 12), tau = wt * Math.min(1.6, Math.max(0.7, median(loo.length ? loo : [0.75]) * 1.3)) + (1 - wt) * 1.0;
  const res = cats.map(c => {
    let acc = 0, ws = 0;
    for (const e of use) {
      const ds = c.clips.map(s => dist(e.vp, s.v)).sort((p, q) => p - q), k = Math.min(3, ds.length);
      const w = Math.min(2, 0.4 + e.dur); acc += w * mean(ds.slice(0, k)); ws += w;
    }
    return {id: c.id, D: acc / ws};
  });
  /* B, U and the tau blend were set on real recordings: 11 cats from ESC-50, paired into 2-cat households, clips
     from the same recording matched against each other. Own cat named right 64%, named as the other cat 5%,
     rest "not sure"; a stranger's call is still pinned on one of the cats 36% of the time. */
  const B = 3, U = 1.25, sc = res.map(r => Math.exp(-0.5 * B * (r.D / tau) ** 2)), unk = Math.exp(-0.5 * B * U * U);
  const tot = sc.reduce((p, q) => p + q, 0) + unk;
  let P = sc.map(s => s / tot), Pu = unk / tot;
  if (low) { const u = 1 / (cats.length + 1); P = P.map(p => 0.35 * p + 0.65 * u); Pu = 0.35 * Pu + 0.65 * u; }
  return {list: res.map((r, i) => ({id: r.id, p: P[i], D: r.D})).sort((p, q) => q.p - p.p), unknown: Pu, low, tau};
}

/* ---------- compact picture of a clip (for drawing and for the diary) ---------- */
function makeViz(A, cols) {
  cols = Math.max(1, Math.min(cols, A.nF));
  const vals = []; for (let f = 0; f < A.nF; f += 3) for (let j = 0; j < NMEL; j += 2) vals.push(A.lm[f][j]);
  vals.sort((p, q) => p - q);
  const hi = vals[Math.floor(vals.length * 0.995)] || 0, lo = hi - 56;
  const img = new Uint8Array(cols * NMEL), f0 = new Array(cols).fill(0);
  for (let c = 0; c < cols; c++) {
    const a = Math.floor(c * A.nF / cols), b = Math.max(a + 1, Math.floor((c + 1) * A.nF / cols));
    for (let j = 0; j < NMEL; j++) { let m = -1e9; for (let f = a; f < b; f++) m = Math.max(m, A.lm[f][j]); img[c * NMEL + j] = Math.max(0, Math.min(255, Math.round((m - lo) / (hi - lo) * 255))); }
    const fs = []; for (let f = a; f < b; f++) if (A.f0[f] > 0) fs.push(A.f0[f]);
    if (fs.length * 2 >= b - a) f0[c] = Math.round(median(fs));
  }
  const ev = A.events.map(e => ({a: +(e.a / A.nF).toFixed(4), b: +(e.b / A.nF).toFixed(4), t: e.type}));
  return {cols, img, f0, ev, dur: +A.dur.toFixed(2)};
}

/* ===== end core ===== */
