// 악보 이미지 분석 코어 (순수 계산, 외부 의존 없음)
export function preprocess(gray, w, h) {
  // 1) 배경 밝기 보정: 조명 얼룩·형광펜 제거
  const C = 16, cw = Math.ceil(w / C), ch = Math.ceil(h / C);
  let bg = new Float32Array(cw * ch);
  const hist = new Uint16Array(256);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    hist.fill(0); let n = 0;
    for (let y = cy * C; y < Math.min(h, cy * C + C); y++) for (let x = cx * C; x < Math.min(w, cx * C + C); x++) { hist[gray[y * w + x]]++; n++; }
    let acc = 0, v = 255; for (; v > 0; v--) { acc += hist[v]; if (acc >= n * 0.15) break; }
    bg[cy * cw + cx] = v;
  }
  const mx = new Float32Array(bg.length);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = y + j, b = x + i; if (a >= 0 && b >= 0 && a < ch && b < cw) m = Math.max(m, bg[a * cw + b]); } mx[y * cw + x] = m; }
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let s = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = y + j, b = x + i; if (a >= 0 && b >= 0 && a < ch && b < cw) { s += mx[a * cw + b]; n++; } } bg[y * cw + x] = Math.max(40, s / n); }
  const N = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(ch - 1.001, (y + .5) / C - .5)), y0 = fy | 0, ty = fy - y0, y1 = Math.min(ch - 1, y0 + 1);
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(cw - 1.001, (x + .5) / C - .5)), x0 = fx | 0, tx = fx - x0, x1 = Math.min(cw - 1, x0 + 1);
      const b = (bg[y0 * cw + x0] * (1 - tx) + bg[y0 * cw + x1] * tx) * (1 - ty) + (bg[y1 * cw + x0] * (1 - tx) + bg[y1 * cw + x1] * tx) * ty;
      N[y * w + x] = Math.min(255, gray[y * w + x] * 250 / b);
    }
  }
  return N;
}
export function threshold(N) {
  const H = new Float64Array(256); for (let i = 0; i < N.length; i += 3) H[N[i]]++;
  let tot = 0, sum = 0; for (let i = 0; i < 256; i++) { tot += H[i]; sum += i * H[i]; }
  let wb = 0, sb = 0, best = 0, t = 150;
  for (let i = 0; i < 256; i++) { wb += H[i]; if (!wb || wb === tot) continue; sb += i * H[i]; const mb = sb / wb, mf = (sum - sb) / (tot - wb), v = wb * (tot - wb) * (mb - mf) ** 2; if (v > best) { best = v; t = i; } }
  return Math.max(120, Math.min(190, t + 8));
}
// 2) 기울기 + 원근 보정 (오선이 수평이 되도록)
export function straighten(N, w, h) {
  const t = threshold(N), px = [], py = [];
  const step = Math.max(1, Math.round(w / 700));
  for (let y = 0; y < h; y++) for (let x = (y * 7) % step; x < w; x += step) if (N[y * w + x] < t) { px.push(x - w / 2); py.push(y); }
  const B = new Float64Array(h + 800);
  const score = (a, b) => { B.fill(0); for (let i = 0; i < px.length; i++) { const k = Math.round(py[i] - px[i] * (a + b * (py[i] / h - .5))) + 400; if (k >= 0 && k < B.length) B[k]++; } let s = 0; for (let i = 0; i < B.length; i++) s += B[i] * B[i]; return s; };
  let a = 0, b = 0, best = score(0, 0);
  for (let d = -0.12; d <= 0.12; d += 0.002) { const s = score(d, 0); if (s > best * 1.0001) { best = s; a = d; } }
  for (const [ra, rb, sa, sb] of [[.02, .06, .002, .004], [.002, .004, .0005, .001]]) { const a0 = a, b0 = b; for (let i = a0 - ra; i <= a0 + ra + 1e-9; i += sa) for (let j = b0 - rb; j <= b0 + rb + 1e-9; j += sb) { const s = score(i, j); if (s > best * 1.0001) { best = s; a = i; b = j; } } }
  if (Math.abs(a) < 4e-4 && Math.abs(b) < 8e-4) return { N, map: (x, y) => y };
  const O = new Uint8Array(w * h).fill(255);
  // 출력 y -> 원본 y : y = (Y + dx*(a - b/2)) / (1 - dx*b/h)
  const map = (x, Y) => { const dx = x - w / 2; return (Y + dx * (a - b / 2)) / (1 - dx * b / h); };
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { const s = map(x, y), y0 = Math.floor(s); if (y0 < 0 || y0 >= h - 1) continue; const f = s - y0; O[y * w + x] = N[y0 * w + x] * (1 - f) + N[(y0 + 1) * w + x] * f; }
  return { N: O, map };
}
// 3) 오선 검출
export function findStaves(N, w, h, t) {
  const cnt = new Float32Array(h), L = new Int32Array(h).fill(w), R = new Int32Array(h);
  const minRun = Math.max(30, w * 0.035);
  const T = Math.min(225, t + 35);
  for (let y = 1; y < h - 1; y++) {
    let s = -1, last = -9;
    const flush = () => { if (s >= 0 && last - s >= minRun) { cnt[y] += last - s; L[y] = Math.min(L[y], s); R[y] = Math.max(R[y], last); } };
    for (let x = 0; x < w; x++) if (N[y * w + x] < T) { if (x - last > 4) { flush(); s = x; } last = x; }
    flush();
  }
  const peaks = [];
  for (let y = 1; y < h - 1; y++) if (cnt[y] > w * 0.28) { let e = y, by = y; while (e < h && cnt[e] > w * 0.28) { if (cnt[e] > cnt[by]) by = e; e++; } if (e - y < h * 0.012) peaks.push({ y: by, l: L[by], r: R[by], th: e - y }); y = e; }
  const staves = []; let i = 0;
  while (i < peaks.length) {
    let ok = false;
    for (const n of [5, 4]) {
      if (i + n > peaks.length) continue;
      const g = []; for (let k = 1; k < n; k++) g.push(peaks[i + k].y - peaks[i + k - 1].y);
      const m = [...g].sort((p, q) => p - q)[g.length >> 1];
      if (m < 4 || m > h * 0.03 || g.some(v => Math.abs(v - m) > Math.max(2.2, m * .3))) continue;
      const P = peaks.slice(i, i + n); let top = P[0].y, bot = P[n - 1].y;
      if (n === 4) bot += m; // 한 줄이 흐려 빠진 경우
      staves.push({ top, bottom: bot, s: (bot - top) / 4, left: Math.min(...P.map(p => p.l)), right: Math.max(...P.map(p => p.r)) });
      i += n; ok = true; break;
    }
    if (!ok) i++;
  }
  return staves;
}
export function components(N, w, y0, y1, t, x0 = 0, x1 = w) {
  const H = y1 - y0, W = x1 - x0, lab = new Int32Array(W * H), out = [], st = [];
  for (let i = 0; i < W * H; i++) {
    const yy = (i / W) | 0, xx = i - yy * W;
    if (lab[i] || N[(yy + y0) * w + xx + x0] >= t) continue;
    const id = out.length + 1, c = { x0: xx, x1: xx, y0: yy, y1: yy, n: 0, id }; lab[i] = id; st.push(i);
    while (st.length) {
      const p = st.pop(), py = (p / W) | 0, px = p - py * W; c.n++;
      if (px < c.x0) c.x0 = px; if (px > c.x1) c.x1 = px; if (py < c.y0) c.y0 = py; if (py > c.y1) c.y1 = py;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = px + dx, b = py + dy; if (a < 0 || b < 0 || a >= W || b >= H) continue; const q = b * W + a; if (!lab[q] && N[(b + y0) * w + a + x0] < t) { lab[q] = id; st.push(q); } }
    }
    c.x0 += x0; c.x1 += x0; c.y0 += y0; c.y1 += y0; c.w = c.x1 - c.x0 + 1; c.h = c.y1 - c.y0 + 1; out.push(c);
  }
  return out;
}
// 4) 오선 아래 글자 줄 찾기
export function textRows(N, w, h, t, staves) {
  const bands = staves.map((S, i) => {
    const nx = staves[i + 1], y0 = Math.round(S.bottom + Math.max(3, S.s * .45)), y1 = Math.min(h, Math.round(nx ? nx.top - S.s * .6 : S.bottom + S.s * 16));
    if (y1 - y0 < S.s * 1.5) return { S, rows: [], y0, y1 };
    const all = components(N, w, y0, y1, t, Math.max(0, Math.round(S.left - S.s * 8)), Math.min(w, Math.round(S.right + S.s * 3)));
    const comps = all.filter(c => c.n >= 4 && c.y0 > y0 + 1 && c.y1 < y1 - 1 && c.h < S.s * 4.2 && c.w < S.s * 6 && !(c.w > S.s * 2.5 && c.h < S.s * .5) && !(c.h > S.s * 2.6 && c.w < S.s * .5));
    return { S, comps, y0, y1 };
  });
  for (const b of bands) {
    if (!b.comps) continue;
    const H = b.y1 - b.y0, P = new Float32Array(H);
    for (const c of b.comps) for (let y = c.y0; y <= c.y1; y++) P[y - b.y0] += Math.min(c.w, c.n / c.h * 1.2);
    const Q = P.map((_, i) => (P[i - 1] || 0) * .25 + P[i] * .5 + (P[i + 1] || 0) * .25), m = Math.max(...Q), th = Math.max(3, Math.min(m * .07, b.S.s * 1.2));
    b.seg = []; for (let y = 0; y < H; y++) if (Q[y] > th) { let e = y; while (e < H && Q[e] > th) e++; if (e - y >= b.S.s * .7) b.seg.push([y, e]); y = e; }
    b.Q = Q;
  }
  const hs = bands.flatMap(b => (b.seg || []).map(([a, e]) => (e - a) / b.S.s)).filter(v => v > 1 && v < 3.6).sort((a, b) => a - b);
  const typ = hs.length ? hs[hs.length >> 1] : 2.2;
  for (const b of bands) {
    b.rows = []; if (!b.comps) continue;
    const th = typ * b.S.s, work = [...b.seg], segs = [];
    while (work.length) { // 붙어 있는 두 줄은 골짜기에서 분리
      const [a, e] = work.shift();
      if (e - a > th * 1.55) { let by = -1, bv = 1e9; for (let y = Math.round(a + th * .6); y < e - th * .6; y++) if (b.Q[y] < bv) { bv = b.Q[y]; by = y; } if (by > 0 && bv < Math.max(...b.Q.slice(a, e)) * .5) { work.unshift([a, by], [by + 1, e]); continue; } }
      segs.push([a, e]);
    }
    for (const [a, e] of segs) {
      const r0 = a + b.y0, r1 = e + b.y0, rh = r1 - r0;
      const cs = b.comps.filter(c => { const cy = (c.y0 + c.y1) / 2; return cy >= r0 - 1 && cy <= r1 + 1; });
      const keep = cs.filter(c => !(c.h < rh * .28 && c.w > c.h * 1.2 && !cs.some(o => o !== c && o.x0 <= c.x1 && o.x1 >= c.x0 && o.n > c.n * .5))); // 이음표 '-' 제거
      if (keep.length < 2) continue;
      // 이음줄·음표와 맞닿아 빠진 글자를 줄 높이 안에서 다시 살리기
      const pieces = components(N, w, Math.max(0, r0 - 1), Math.min(h, r1 + 2), t, Math.max(0, Math.round(b.S.left)), Math.min(w, Math.round(b.S.right + 1))).flatMap(c => {
        if (c.w <= rh * 1.5) return [c]; // 이음줄에 꿰인 글자는 얇은 구간을 잘라 분리
        const o = []; let s = -1, n = 0, y0 = h, y1 = 0; const thin = Math.max(5, b.S.s * .55);
        for (let x = c.x0; x <= c.x1 + 1; x++) { let k = 0, a = h, e = 0; if (x <= c.x1) for (let y = c.y0; y <= c.y1; y++) if (N[y * w + x] < t) { k++; a = Math.min(a, y); e = Math.max(e, y); } if (k > 0 && e - a > thin) { if (s < 0) { s = x; n = 0; y0 = h; y1 = 0; } n += k; y0 = Math.min(y0, a); y1 = Math.max(y1, e); } else if (s >= 0 && (x > c.x1 || k === 0 || true)) { o.push({ x0: s, x1: x - 1, y0, y1, n, w: x - s, h: y1 - y0 + 1 }); s = -1; } }
        const m = []; for (const q of o) { const L = m[m.length - 1]; if (L && q.x0 - L.x1 < rh * .25) { L.x1 = q.x1; L.n += q.n; L.y0 = Math.min(L.y0, q.y0); L.y1 = Math.max(L.y1, q.y1); L.w = L.x1 - L.x0 + 1; L.h = L.y1 - L.y0 + 1; } else m.push(q); } return m;
      });
      const drop = pieces.filter(c => c.w >= rh * .42 && c.w <= rh * 1.5 && c.h >= rh * .55 && c.n < c.w * c.h * .7 && !keep.some(o => Math.min(o.x1, c.x1) - Math.max(o.x0, c.x0) > Math.min(o.w, c.w) * .5));
      b.rows.push({ y0: r0, y1: r1, comps: [...keep, ...drop] });
    }
  }
  return { bands, typ };
}
// 5) 넓게 퍼진 음절을 모아 한 줄짜리 글자 띠로 만들기
export function packRow(N, w, h, row) {
  const rh = row.y1 - row.y0, pad = Math.round(rh * .14), iv = row.comps.map(c => [c.x0, c.x1 + 1]).sort((a, b) => a[0] - b[0]), m = [];
  for (const [a, b] of iv) { const L = m[m.length - 1]; if (L && a - L[1] <= Math.max(2, rh * .16)) L[1] = Math.max(L[1], b); else m.push([a, b]); }
  const strips = [], y0 = Math.max(0, row.y0 - pad), y1 = Math.min(h, row.y1 + pad), H = y1 - y0;
  for (let i = 0; i < m.length;) {
    let W = 0, j = i; const gaps = [];
    while (j < m.length) { const g = j === i ? Math.round(rh * .3) : Math.round(Math.min(m[j][0] - m[j - 1][1], rh * .22)); if (j > i && W + g + m[j][1] - m[j][0] > rh * 24) break; gaps.push(g); W += g + m[j][1] - m[j][0]; j++; }
    W += Math.round(rh * .3); const d = new Uint8Array(W * H).fill(250); let X = 0;
    for (let k = i; k < j; k++) { X += gaps[k - i]; for (let y = 0; y < H; y++) for (let x = m[k][0]; x < m[k][1]; x++) d[y * W + X + x - m[k][0]] = N[(y + y0) * w + x]; X += m[k][1] - m[k][0]; }
    strips.push({ d, w: W, h: H }); i = j;
  }
  return strips;
}
export function crop(N, w, h, x0, y0, x1, y1, invert) {
  x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(w, Math.round(x1)); y1 = Math.min(h, Math.round(y1));
  const W = Math.max(1, x1 - x0), H = Math.max(1, y1 - y0), d = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = N[(y + y0) * w + x + x0]; d[y * W + x] = invert ? 250 - Math.min(250, v) : v; } return { d, w: W, h: H };
}
// 6) 네모 테두리 안의 섹션 기호 찾기
export function frames(N, w, y0, y1, t, s) {
  const out = [], all = components(N, w, y0, y1, t);
  for (const c of all) {
    if (c.w < s * 1.5 || c.h < s * 1.5 || c.h > s * 6 || c.w > s * 22) continue;
    const e = Math.max(2, Math.round(s * .35)), cov = (f, n) => { let k = 0; for (let i = 0; i < n; i++) { let hit = false; for (let j = 0; j < e && !hit; j++) hit = f(i, j) < t; if (hit) k++; } return k / n; };
    const A = [cov((i, j) => N[(c.y0 + j) * w + c.x0 + i], c.w), cov((i, j) => N[(c.y1 - j) * w + c.x0 + i], c.w), cov((i, j) => N[(c.y0 + i) * w + c.x0 + j], c.h), cov((i, j) => N[(c.y0 + i) * w + c.x1 - j], c.h)];
    const fill = c.n / (c.w * c.h), circ = c.w / c.h < 1.4 && A.every(v => v > .3) && fill < .4 && fill > .05;
    const inner = fill > .55 || all.some(o => o !== c && o.x0 > c.x0 + 1 && o.x1 < c.x1 - 1 && o.y0 > c.y0 + 1 && o.y1 < c.y1 - 1 && o.h > c.h * .28 && o.n > 12);
    if (inner && (fill < .55 || c.h > s * 2.2) && (A.every(v => v > .8) || (circ && c.h > s * 2.4))) out.push({ ...c, invert: fill > .55, inset: Math.max(3, Math.round(s * (A.every(v => v > .8) ? .4 : .55))) });
  }
  return out;
}
const WORDS = [[/^(pre|프리).{0,2}(chorus|코러스)/i, 'PRE'], [/^(verse|벌스|절)/i, 'VERSE'], [/^(chorus|코러스|후렴)/i, 'CHORUS'], [/^(bridge|브[릿리]지)/i, 'BRIDGE'], [/^(tag|태그)/i, 'TAG'], [/^(ending|엔딩)/i, 'ENDING'], [/^(intro|전주|인트로)/i, 'INTRO'], [/^(interlude|간주)/i, 'INTERLUDE'], [/^(outro|후주)/i, 'OUTRO']];
export function sectionName(s) {
  s = s.replace(/[\s\[\]().:|]/g, '').replace(/[’‘`´′]/g, "'");
  let m = s.match(/^([A-Ha-h])('{0,2})(\d?)('{0,2})$/); if (m) return { name: m[1].toUpperCase() + m[3] + (m[2] || m[4]), letter: true };
  for (const [re, n] of WORDS) if (re.test(s)) return { name: n + (s.match(/([1-9])$/)?.[1] || ''), letter: false };
  m = s.match(/^([1-4])절$/); return m ? { name: 'VERSE' + m[1], letter: false } : null;
}
export function parseForm(s) {
  const c = s.replace(/pre-?chorus/gi, 'PRE').replace(/[–—−~→➔>]/g, '-').replace(/[×✕*]/g, 'x').replace(/[’‘`´′]/g, "'").replace(/(\d)\s*[.·]\s*(?=\d)/g, '$1,').replace(/\s*x\s*(\d)/gi, 'x$1');
  const tk = c.split('-').map(v => v.trim()).filter(Boolean);
  const ok = tk.filter(v => /^([A-H]'{0,2}(\d('|,\d)*)?'?|V\d?(,\d)*|PC|PRE|C\d|Br?|(pre-?)?chorus|verse ?\d?|bridge|tag|ending|intro|inter(lude)?|outro|\d절|후렴|전주|간주|후주|브릿지|엔딩|태그)\s*(x\d+)?\s*(\([^)]*\))?\s*(x\d+)?$/i.test(v));
  return tk.length >= 2 && ok.length >= Math.ceil(tk.length * .7) ? tk.map(v => v.replace(/x(\d)/i, ' x$1').replace(/\s+/g, ' ')).join(' - ') : null;
}
export const isChordRow = s => { const k = s.replace(/\s/g, ''); if (!k) return true; const r = k.replace(/(maj|min|dim|aug|sus|add|no|[A-Ga-gmM]|[0-9#b♯♭/()+°ø|.,])/g, ''); return r.length <= k.length * .34; };
// 7) 줄들을 파트(A, B, C…)와 절로 정리
export function assemble(systems, spacer) {
  const secs = [], seen = {}; let cur = null;
  for (const sy of systems) {
    if (sy.section || !cur) {
      let n = sy.section || 'A'; if (seen[n]) { while (seen[n]) n += "'"; } seen[n] = 1; cur = { name: n, sys: [] }; secs.push(cur);
    }
    if (sy.rows.length) cur.sys.push(sy.rows);
  }
  const parts = {}, review = {};
  for (const s of secs) {
    if (!s.sys.length) continue;
    const V = Math.max(...s.sys.flatMap(r => [r.length, ...r.map(x => x.num || 1)]).filter(v => v <= 6));
    for (let v = 1; v <= V; v++) {
      const lines = []; for (const rows of s.sys) { const nums = rows.some(r => r.num); let r; if (rows.length === 1 && !rows[0].num) r = rows[0]; else r = (nums && rows.find(x => x.num === v)) || (rows[v - 1] && (!rows[v - 1].num || rows[v - 1].num === v) ? rows[v - 1] : null); if (r) lines.push(r); }
      if (!lines.length) continue;
      const key = V > 1 ? (/\d$/.test(s.name) ? `${s.name}_${v}` : s.name.replace(/('*)$/, v + '$1')) : s.name;
      parts[key] = layout(lines.map(l => l.text), spacer); review[key] = lines;
    }
  }
  return { parts, review };
}
const HG = /[가-힣]/;
export function layout(lines, spacer) {
  const raw = lines.map(l => l.replace(/\s+/g, ' ').trim()), hang = raw.every(l => HG.test(l) || !l);
  if (!spacer || !hang) return raw.join('\n');
  const L = raw.map(l => l.replace(/\s/g, '')), all = L.join(''), p = spacer(all); let o = [], i = 0;
  for (const l of L) { let s = ''; for (let k = 0; k < l.length; k++, i++) { s += l[k]; if (k < l.length - 1 && p[i] > .5) s += ' '; } o.push({ s, end: p[i - 1] }); }
  for (let k = 0; k < o.length - 1; k++) if (o[k].end < .12) { const m = o[k + 1].s.match(/^(\S{1,3}) (.+)$/); if (m) { o[k].s += m[1]; o[k + 1].s = m[2]; } } // 단어 중간에서 끊긴 줄 이어 주기
  return o.flatMap(({ s }) => { const n = s.replace(/\s/g, '').length; if (n <= 16) return [s]; let b = -1, d = 1e9, c = 0; for (let k = 0; k < s.length; k++) if (s[k] === ' ') { const e = Math.abs(c - n / 2); if (e < d) { d = e; b = k; } } else c++; return b > 0 ? [s.slice(0, b), s.slice(b + 1)] : [s]; }).join('\n');
}

// 한 글자짜리 기호를 여백에 맞춰 잘라내기
export function tight(c, t = 150) { let x0 = c.w, x1 = -1, y0 = c.h, y1 = -1; for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) if (c.d[y * c.w + x] < t) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (x1 - x0 < 4 || y1 - y0 < 6) return null; const p = Math.round((y1 - y0) * .22), q = Math.round((y1 - y0) * .5), W = x1 - x0 + 1 + 2 * q, H = y1 - y0 + 1 + 2 * p, d = new Uint8Array(W * H).fill(250); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) d[(y - y0 + p) * W + x - x0 + q] = c.d[y * c.w + x]; return { d, w: W, h: H }; }
