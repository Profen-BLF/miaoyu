/* ===== YAMNet (Google, Apache-2.0), run in plain JS. Weights: BN folded into convs, int8 per channel. ===== */
const YAM = {net: null, names: null, state: 'idle'};
const YC = {cat: 76, purr: 77, meow: 78, hiss: 79, caterwaul: 80, growl: 74, speech: 0, music: 132, silence: 494, tv: 518, dog: 69};
const YAM_ZH = {0: '人说话', 1: '小孩说话', 132: '音乐', 494: '安静', 518: '电视', 69: '狗', 70: '狗叫', 111: '鸟', 500: '噪声', 513: '室内声音', 300: '车', 367: '敲打声', 383: '打字', 74: '低吼', 76: '猫', 77: '呼噜', 78: '喵叫', 79: '哈气', 80: '猫嚎叫'};
function yamLoad(pkg) {
  const raw = pkg.buf || Uint8Array.from(atob(pkg.data), c => c.charCodeAt(0)).buffer, m = pkg.meta; const FL = pkg.float;
  const f32 = (o, n) => new Float32Array(raw.slice(o, o + n * 4));
  const deq = (L) => { if (FL) return f32(L.q, L.qn); const q = new Int8Array(raw, L.q, L.qn), s = f32(L.sc, L.cout), w = new Float32Array(L.qn), per = L.qn / L.cout; for (let o = 0; o < L.cout; o++) for (let i = 0; i < per; i++) w[o * per + i] = q[o * per + i] * s[o]; return w; };
  const tr = (w, n) => { const t = new Float32Array(w.length); for (let o = 0; o < n; o++) for (let k = 0; k < 9; k++) t[k * n + o] = w[o * 9 + k]; return t; };
  YAM.net = {layers: m.layers.map(L => { const w = deq(L); return {...L, w, wt: L.t === 'dw' ? tr(w, L.cout) : null, bias: f32(L.b, L.cout)}; }), dense: {...m.dense, w: deq(m.dense), bias: f32(m.dense.b, m.dense.cout)}, mel: f32(m.mel, 257 * 64)};
  YAM.names = m.names; YAM.state = 'ready';
}
function yamLogMel(x) {
  const minN = 15600, hop = 7680;
  let n = Math.max(x.length, minN); n = minN + Math.ceil((n - minN) / hop) * hop;
  const w = new Float32Array(n); w.set(x.subarray(0, Math.min(x.length, n)));
  const nF = 1 + Math.floor((n - 400) / 160), out = new Float32Array(nF * 64), mel = YAM.net.mel;
  const re = new Float32Array(512), im = new Float32Array(512), mag = new Float32Array(257);
  for (let f = 0; f < nF; f++) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < 400; i++) re[i] = w[f * 160 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / 400));
    fft(re, im);
    for (let k = 0; k < 257; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    for (let j = 0; j < 64; j++) { let a = 0; for (let k = 0; k < 257; k++) { const m = mel[k * 64 + j]; if (m) a += mag[k] * m; } out[f * 64 + j] = Math.log(a + 0.001); }
  }
  return {lm: out, nF};
}
function yamPatch(lm, start) {
  let H = 96, W = 64, C = 1, x = lm.subarray(start * 64, (start + 96) * 64);
  for (const L of YAM.net.layers) {
    const oH = L.s === 2 ? Math.ceil(H / 2) : H, oW = L.s === 2 ? Math.ceil(W / 2) : W;
    if (L.t === 'pw') {
      const Ci = C, Co = L.cout, P = H * W, y = new Float32Array(P * Co), wt = L.w, b = L.bias;
      for (let p = 0; p < P; p++) {
        const xo = p * Ci, yo = p * Co;
        for (let o = 0; o < Co; o += 4) {
          let a0 = b[o], a1 = b[o + 1], a2 = b[o + 2], a3 = b[o + 3];
          const w0 = o * Ci, w1 = w0 + Ci, w2 = w1 + Ci, w3 = w2 + Ci;
          for (let c = 0; c < Ci; c++) { const v = x[xo + c]; a0 += v * wt[w0 + c]; a1 += v * wt[w1 + c]; a2 += v * wt[w2 + c]; a3 += v * wt[w3 + c]; }
          y[yo + o] = a0 > 0 ? a0 : 0; y[yo + o + 1] = a1 > 0 ? a1 : 0; y[yo + o + 2] = a2 > 0 ? a2 : 0; y[yo + o + 3] = a3 > 0 ? a3 : 0;
        }
      }
      x = y; C = Co; continue;
    }
    const pT = Math.floor(Math.max((oH - 1) * L.s + 3 - H, 0) / 2), pL = Math.floor(Math.max((oW - 1) * L.s + 3 - W, 0) / 2);
    const Co = L.cout, y = new Float32Array(oH * oW * Co), wt = L.w, b = L.bias;
    for (let i = 0; i < oH; i++) for (let j = 0; j < oW; j++) {
      const yo = (i * oW + j) * Co;
      for (let o = 0; o < Co; o++) y[yo + o] = b[o];
      for (let di = 0; di < 3; di++) { const r = i * L.s + di - pT; if (r < 0 || r >= H) continue;
        for (let dj = 0; dj < 3; dj++) { const c = j * L.s + dj - pL; if (c < 0 || c >= W) continue;
          const xo = (r * W + c) * C, kk = di * 3 + dj;
          if (L.t === 'dw') { const wk = L.wt, ko = kk * Co; for (let o = 0; o < Co; o++) y[yo + o] += x[xo + o] * wk[ko + o]; }
          else for (let o = 0; o < Co; o++) { let a = 0; for (let ci = 0; ci < C; ci++) a += x[xo + ci] * wt[o * 9 * C + kk * C + ci]; y[yo + o] += a; }
        } }
      for (let o = 0; o < Co; o++) if (y[yo + o] < 0) y[yo + o] = 0;
    }
    x = y; H = oH; W = oW; C = Co;
  }
  const emb = new Float32Array(C), P = H * W;
  for (let p = 0; p < P; p++) for (let c = 0; c < C; c++) emb[c] += x[p * C + c] / P;
  const D = YAM.net.dense, sc = new Float32Array(D.cout);
  for (let o = 0; o < D.cout; o++) { let a = D.bias[o]; const wo = o * 1024; for (let c = 0; c < 1024; c++) a += emb[c] * D.w[wo + c]; sc[o] = 1 / (1 + Math.exp(-a)); }
  return {sc, emb};
}
/* ---------- combine YAMNet with the pitch analysis ---------- */
const YFAM = ['cat', 'meow', 'purr', 'hiss', 'caterwaul', 'growl'];
const patchSpan = p => [p * 0.48, p * 0.48 + 0.975];
function yamPlan(A, maxP) {
  const nF = 1 + Math.floor((Math.max(A.dur * SR, 15600) - 400) / 160), nP = Math.max(1, 1 + Math.floor((nF - 96) / 48));
  const want = new Map();
  for (const e of A.events) for (let p = 0; p < nP; p++) { const [s, t] = patchSpan(p); const ov = Math.min(t, e.t0 + e.dur) - Math.max(s, e.t0); if (ov > 0.05) want.set(p, (want.get(p) || 0) + ov); }
  return [...want.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxP).map(x => x[0]).sort((a, b) => a - b);
}
function yamFuse(A, res) {
  const names = YAM.names, skip = new Set([...Object.values(YC).filter((v, i) => i < 6), names.indexOf('Animal'), names.indexOf('Domestic animals, pets'), names.indexOf('Roaring cats (lions, tigers)')]);
  const pick = sc => { const o = {}; for (const k in YC) o[k] = sc[YC[k]]; return o; };
  const fam = o => Math.max(...YFAM.map(k => o[k]));
  const all = [...res.entries()];
  if (!all.length) return;
  const clipMax = new Float32Array(521);
  all.forEach(([, r]) => { for (let i = 0; i < 521; i++) clipMax[i] = Math.max(clipMax[i], r.sc[i]); });
  let oi = -1; for (let i = 0; i < 521; i++) if (!skip.has(i) && (oi < 0 || clipMax[i] > clipMax[oi])) oi = i;
  const cm = pick(clipMax);
  A.yam = {...Object.fromEntries(Object.entries(cm).map(([k, v]) => [k, +v.toFixed(3)])), catness: +fam(cm).toFixed(3), other: {i: oi, n: names[oi], zh: YAM_ZH[oi] || '', p: +clipMax[oi].toFixed(3)}};
  const embs = [];
  for (const e of A.events) {
    const mine = all.filter(([p]) => { const [s, t] = patchSpan(p); return Math.min(t, e.t0 + e.dur) - Math.max(s, e.t0) > 0.05; });
    if (!mine.length) continue;
    const mx = new Float32Array(521); mine.forEach(([, r]) => { for (let i = 0; i < 521; i++) mx[i] = Math.max(mx[i], r.sc[i]); });
    const y = pick(mx), cn = fam(y); e.ya = {cat: +y.cat.toFixed(2), meow: +y.meow.toFixed(2), purr: +y.purr.toFixed(2), hiss: +y.hiss.toFixed(2), caterwaul: +y.caterwaul.toFixed(2), growl: +y.growl.toFixed(2), catness: +cn.toFixed(2)};
    const em = new Float32Array(1024); mine.forEach(([, r]) => { for (let i = 0; i < 1024; i++) em[i] += r.emb[i] / mine.length; });
    if (cn >= 0.25) {
      embs.push(em);
      const mw = Math.max(y.meow, y.cat * 0.6);
      const prior = {meow: mw, chirp: mw, cry: mw * 0.8 + y.caterwaul * 0.3, yowl: y.caterwaul + mw * 0.3, purr: y.purr, hiss: y.hiss, growl: y.growl + y.caterwaul * 0.2};
      const f = {}; let tot = 0;
      for (const t of TK) { f[t] = Math.sqrt(e.tp[t] + 0.05) * (0.08 + prior[t]); tot += f[t]; }
      for (const t of TK) e.tp[t] = f[t] / tot;
      e.type = TK.reduce((p, q) => e.tp[q] > e.tp[p] ? q : p, 'meow');
    }
  }
  if (!embs.length) all.forEach(([, r]) => embs.push(r.emb));
  const m = new Float32Array(1024); embs.forEach(v => { for (let i = 0; i < 1024; i++) m[i] += v[i] / embs.length; });
  A.yemb = m;
  A.ivec = intentVec(A.events);
}
const packEmb = v => { let mx = 0; for (const u of v) mx = Math.max(mx, u); const s = mx / 255 || 1, q = new Uint8Array(v.length); for (let i = 0; i < v.length; i++) q[i] = Math.round(v[i] / s); return {s: +s.toPrecision(6), q: q}; };
const cosSim = (a, b) => { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return d / Math.sqrt(na * nb + 1e-12); };
