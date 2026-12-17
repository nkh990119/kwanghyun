import * as C from './core.mjs';
import { makeSpacer } from './spacer.mjs';
export async function createEngine(ort, files, opt) {
  const det = await ort.InferenceSession.create(files.det, opt), rec = await ort.InferenceSession.create(files.rec, opt);
  const dl = files.dict.replace(/\r/g, '').replace(/\n$/, '').split('\n'); if (dl[0] === '') dl.shift(); const chars = ['', ...dl, ' '];
  const spacer = makeSpacer(files.spacer, files.vocab);
  const resize = (s, W, H) => { // 면적 평균 축소 / 선형 확대
    const o = new Float32Array(W * H), fx = s.w / W, fy = s.h / H;
    if (fx > 1 || fy > 1) { const tmp = new Float32Array(W * s.h); for (let x = 0; x < W; x++) { const a = x * fx, b = Math.min(s.w, Math.max(a + 1, a + fx)); for (let y = 0; y < s.h; y++) { let v = 0, n = 0; for (let i = a | 0; i < b; i++) { const q = Math.min(i + 1, b) - Math.max(i, a); v += s.d[y * s.w + i] * q; n += q; } tmp[y * W + x] = v / n; } } for (let y = 0; y < H; y++) { const a = Math.min(y * fy, s.h - 1), b = Math.min(s.h, Math.max(a + 1, a + fy)); for (let x = 0; x < W; x++) { let v = 0, n = 0; for (let i = a | 0; i < b; i++) { const q = Math.min(i + 1, b) - Math.max(i, a); v += tmp[i * W + x] * q; n += q; } o[y * W + x] = v / n; } } return o; }
    for (let y = 0; y < H; y++) { const sy = Math.max(0, Math.min(s.h - 1, (y + .5) * fy - .5)), y0 = sy | 0, y1 = Math.min(s.h - 1, y0 + 1), ty = sy - y0; for (let x = 0; x < W; x++) { const sx = Math.max(0, Math.min(s.w - 1, (x + .5) * fx - .5)), x0 = sx | 0, x1 = Math.min(s.w - 1, x0 + 1), tx = sx - x0; o[y * W + x] = (s.d[y0 * s.w + x0] * (1 - tx) + s.d[y0 * s.w + x1] * tx) * (1 - ty) + (s.d[y1 * s.w + x0] * (1 - tx) + s.d[y1 * s.w + x1] * tx) * ty; } } return o;
  };
  async function read(s) {
    const H = 48, rw = Math.max(16, Math.round(s.w * H / s.h)), W = Math.max(rw, 160), g = resize(s, rw, H), T = new Float32Array(3 * H * W).fill(.96);
    for (let y = 0; y < H; y++) for (let x = 0; x < rw; x++) T[y * W + x] = g[y * rw + x] / 127.5 - 1;
    T.copyWithin(H * W, 0, H * W); T.copyWithin(2 * H * W, 0, H * W);
    const r = (await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', T, [1, 3, H, W]) }))[rec.outputNames[0]], [, n, c] = r.dims, D = r.data;
    let text = '', prev = 0, cs = []; for (let i = 0; i < n; i++) { let b = 0, v = -1; for (let k = 0; k < c; k++) if (D[i * c + k] > v) { v = D[i * c + k]; b = k; } if (b && b !== prev) { text += chars[b] ?? ''; cs.push(v); } prev = b; }
    return { text, conf: cs.length ? cs.reduce((a, b) => a + b) / cs.length : 0, min: cs.length ? Math.min(...cs) : 0 };
  }
  async function detect(N, w, h, max = 1280) {
    const k = Math.min(1, max / Math.max(w, h)), W = Math.max(32, Math.round(w * k / 32) * 32), H = Math.max(32, Math.round(h * k / 32) * 32), g = resize({ d: N, w, h }, W, H), T = new Float32Array(3 * W * H), M = [.485, .456, .406], S = [.229, .224, .225];
    for (let c = 0; c < 3; c++) for (let i = 0; i < W * H; i++) T[c * W * H + i] = (g[i] / 255 - M[c]) / S[c];
    const p = (await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', T, [1, 3, H, W]) }))[det.outputNames[0]].data, q = new Uint8Array(W * H); for (let i = 0; i < q.length; i++) q[i] = 255 - Math.round(p[i] * 255);
    return C.components(q, W, 0, H, 255 - 64).filter(c => c.w >= 4 && c.h >= 3).map(c => { const e = Math.max(2, Math.min(c.w, c.h) * .42); return { x0: (c.x0 - e) * w / W, x1: (c.x1 + 1 + e) * w / W, y0: (c.y0 - e) * h / H, y1: (c.y1 + 1 + e) * h / H }; });
  }
  async function analyze(gray, w, h, progress = () => {}) {
    progress('악보 기울기·밝기 보정', .05);
    let N = C.preprocess(gray, w, h); const st = C.straighten(N, w, h); N = st.N;
    const t = C.threshold(N), staves = C.findStaves(N, w, h, t);
    progress('글자 위치 찾는 중', .15);
    const boxes = await detect(N, w, h), rd = async b => ({ ...b, ...(await read(C.crop(N, w, h, b.x0, b.y0, b.x1, b.y1))) });
    boxes.sort((a, b) => a.y0 - b.y0);
    let songForm = '', title = '', artist = '';
    const header = [], headEnd = staves.length ? staves[0].top - staves[0].s * .5 : h * .18;
    for (const b of boxes) { const c = (b.y0 + b.y1) / 2; if (c < headEnd) header.push(await rd(b)); else if (staves.length && (b.x1 - b.x0) > (b.y1 - b.y0) * 5 && !songForm && !staves.some(s => c > s.top - s.s && c < s.bottom + s.s)) { const r = await rd(b), f = C.parseForm(r.text); if (f) songForm = f; } }
    // 같은 줄에 나뉘어 잡힌 송폼 조각도 이어서 확인
    const lines = []; for (const b of header) { const c = (b.y0 + b.y1) / 2, L = lines.find(l => Math.abs((l[0].y0 + l[0].y1) / 2 - c) < (b.y1 - b.y0) * .4); L ? L.push(b) : lines.push([b]); }
    const used = new Set(); for (const L of lines) { L.sort((a, b) => a.x0 - b.x0); const solo = L.find(b => C.parseForm(b.text)), lat = L.filter(b => !/[가-힣]{3}/.test(b.text)), j = C.parseForm(lat.map(b => b.text).join(' - ').replace(/-\s*-/g, '-')); if (solo) { songForm = C.parseForm(solo.text); used.add(solo); } else if (j && /-/.test(lat.map(b => b.text).join(''))) { songForm = j; lat.forEach(b => used.add(b)); } if (solo || j) break; }
    const rest = header.filter(b => !used.has(b) && b.conf > .5 && b.text.replace(/\s/g, '').length > 1), credit = /작사|작곡|편곡|글\s*[·.,&]?\s*곡|곡\s*[:：]|사\s*[:：]|words|music|lyrics|arr/i;
    const tl = rest.filter(b => !credit.test(b.text) && !C.isChordRow(b.text) && !C.sectionName(b.text)).sort((a, b) => (b.y1 - b.y0) * (/[가-힣]/.test(b.text) ? 1.15 : 1) - (a.y1 - a.y0) * (/[가-힣]/.test(a.text) ? 1.15 : 1))[0];
    if (tl) title = tl.text.trim(); const ar = rest.find(b => b !== tl && credit.test(b.text)) || rest.find(b => b !== tl && b.x0 > w * .55 && /[가-힣A-Za-z]{2}/.test(b.text) && !C.isChordRow(b.text)); if (ar) artist = ar.text.trim();
    const systems = []; let lastY = 0;
    if (staves.length) {
      const { bands } = C.textRows(N, w, h, t, staves);
      for (let i = 0; i < bands.length; i++) {
        progress(`가사 인식 중 (${i + 1}/${bands.length}줄)`, .3 + .65 * i / bands.length);
        const b = bands[i], S = b.S, prev = i ? Math.max(bands[i - 1].S.bottom + S.s, lastY) : Math.max(0, S.top - S.s * 8); let section = null;
        const mark = async crops => { let best = null; for (const c of crops) { const q = C.tight(c); if (!q) continue; const r = await read(q), n = C.sectionName(r.text) || (/^8$/.test(r.text.trim()) ? { name: 'B', letter: true } : null); if (n && (!best || r.conf > best.conf)) best = { ...n, conf: r.conf }; if (best && best.conf > .85) break; } return best && best.conf >= (best.letter ? .4 : .6) ? best : null; };
        for (const f of C.frames(N, w, Math.round(Math.max(prev, S.top - S.s * 9)), Math.round(S.top - 1), t, S.s).sort((a, c) => a.x0 - c.x0)) { const n = await mark([f.inset / S.s, .7, .9, 1.1].map(m => { const k = m * S.s; return C.crop(N, w, h, f.x0 + k, f.y0 + k, f.x1 - k + 1, f.y1 - k + 1, f.invert); })); if (n) { section = n.name; break; } }
        if (!section) {
          const zone = boxes.filter(q => { const c = (q.y0 + q.y1) / 2; return c < S.top - S.s * .3 && c > Math.max(prev, S.top - S.s * 9); });
          for (const q of zone.filter(q => q.x0 < S.left + w * .12)) {
            const r = await rd(q); let n = C.sectionName(r.text); if (!n || n.letter) { if (r.text.trim().length > 2) continue; n = await mark([C.crop(N, w, h, q.x0, q.y0, q.x1, q.y1)]); } if (!n) continue;
            const ch = zone.filter(o => o !== q && o.x0 > q.x1 && o.y1 > S.top - S.s * 5), med = f => ch.map(f).sort((a, b) => a - b)[ch.length >> 1], qc = (q.y0 + q.y1) / 2, qh = q.y1 - q.y0;
            // 코드(A, B, C…)와 구별: 왼쪽 끝에 있으면서 더 크거나 코드 줄보다 위에 있을 때만 섹션으로 인정
            if (!n.letter || (q.x0 < S.left + S.s * 1.5 && (ch.length ? qh > med(o => o.y1 - o.y0) * 1.18 || qc < med(o => (o.y0 + o.y1) / 2) - qh * .28 : qh > S.s * 4))) { section = n.name; break; }
          }
        }
        const rows = [];
        for (const row of b.rows) {
          const rs = []; const strips = C.packRow(N, w, h, row); for (const s of strips) rs.push(await read(s));
          let text = rs.map(r => r.text).join(''), conf = rs.reduce((a, r) => a + r.conf, 0) / rs.length, num = 0;
          const m = text.match(/^\s*[(\[]?([1-6])\s*[.,)\]절:]*\s*(?=\S)/); if (m) { num = +m[1]; text = text.slice(m[0].length); }
          const hg = (text.match(/[가-힣]/g) || []).length, la = (text.match(/[A-Za-z]/g) || []).length;
          const good = (hg >= 2 && hg >= text.replace(/[\s\d.,'"-]/g, '').length * .5) || (la >= 10 && !C.isChordRow(text) && conf > .75);
          if (!good || conf < .45) continue;
          if (hg) text = text.replace(/[|_~^=<>\[\]{}\\\/*#@·•°`"-]/g, '').replace(/\d(?=\s|$)/g, '');
          if (C.parseForm(text)) continue;
          lastY = Math.max(lastY, row.y1 + 2);
          rows.push({ text: text.trim(), conf, num, strips, box: [Math.min(...row.comps.map(c => c.x0)), row.y0, Math.max(...row.comps.map(c => c.x1)), row.y1] });
        }
        if (rows.length || section) systems.push({ section, rows });
      }
    } else { // 오선이 없으면 일반 가사지로 처리
      const L = []; for (const b of boxes) { const c = (b.y0 + b.y1) / 2; const k = L.find(l => Math.abs(l.c - c) < (b.y1 - b.y0) * .35); k ? k.b.push(b) : L.push({ c, b: [b] }); }
      for (const l of L) { const r = []; for (const b of l.b.sort((a, c) => a.x0 - c.x0)) r.push(await rd(b)); const text = r.map(x => x.text).join(' ').trim(), f = C.parseForm(text), sec = C.sectionName(text); if (f) songForm = songForm || f; else if (sec) systems.push({ section: sec.name, rows: [] }); else if (text !== title && text !== artist && /[가-힣]{2}/.test(text)) systems.push({ section: null, rows: [{ text, conf: r.reduce((a, x) => a + x.conf, 0) / r.length, num: 0, box: [Math.min(...l.b.map(b => b.x0)), Math.min(...l.b.map(b => b.y0)), Math.max(...l.b.map(b => b.x1)), Math.max(...l.b.map(b => b.y1))] }] }); }
    }
    const { parts, review } = C.assemble(systems, staves.length ? spacer : null);
    progress('정리 중', .98);
    return { title, artist, songForm, formDetected: !!songForm, parts, review, staves: staves.length, N };
  }
  return { analyze, read, detect };
}
