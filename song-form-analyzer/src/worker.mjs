import * as ort from 'onnxruntime-web/wasm';
import { createEngine } from './engine.mjs';
import { crop } from './core.mjs';
const base = new URL('.', self.location.href).href;
ort.env.wasm.wasmPaths = base + 'ort/'; ort.env.wasm.numThreads = 1;
const FILES = [['det', 'det.onnx', 9929594], ['rec', 'rec-ko.onnx', 13488748], ['spacer', 'spacer.bin', 2447081], ['dict', 'dict-ko.txt', 47452], ['vocab', 'spacer-vocab.txt', 16980]];
const TOTAL = FILES.reduce((a, f) => a + f[2], 0); let ready = null;
async function load() {
  let cache = null; try { cache = await caches.open('song-form-analyzer-v1'); } catch (_) {}
  let got = 0; const out = {};
  for (const [k, f] of FILES) {
    const url = base + 'models/' + f; let r = cache && await cache.match(url).catch(() => null), hit = !!r;
    if (!r) { r = await fetch(url); if (!r.ok) throw new Error(`인식 모델을 내려받지 못했습니다 (${r.status})`); }
    const rd = r.body.getReader(), ch = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); n += value.length; got += value.length; postMessage({ type: 'load', pct: Math.min(99, Math.round(got / TOTAL * 100)), cached: hit }); }
    const b = new Uint8Array(n); let o = 0; for (const c of ch) { b.set(c, o); o += c.length; }
    if (!hit && cache) await cache.put(url, new Response(b)).catch(() => {});
    out[k] = /txt$/.test(f) ? new TextDecoder().decode(b) : b.buffer;
  }
  postMessage({ type: 'load', pct: 100 });
  return createEngine(ort, out, { executionProviders: ['wasm'] });
}
self.onmessage = async ({ data: { id, rgba, w, h } }) => {
  try {
    ready ||= load().catch(e => { ready = null; throw e; }); const E = await ready;
    const p = new Uint8ClampedArray(rgba), g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = p[i * 4] * .299 + p[i * 4 + 1] * .587 + p[i * 4 + 2] * .114;
    const r = await E.analyze(g, w, h, (msg, pct) => postMessage({ type: 'progress', id, msg, pct }));
    const review = {}; for (const [k, L] of Object.entries(r.review)) review[k] = L.map(l => { const [a, b, c, d] = l.box, q = (d - b) * .25; return { text: l.text, conf: l.conf, imgs: l.strips || [crop(r.N, w, h, a - q, b - q, c + q, d + q)] }; });
    postMessage({ type: 'done', id, result: { title: r.title, artist: r.artist, songForm: r.songForm, parts: r.parts, review, staves: r.staves } });
  } catch (e) { postMessage({ type: 'error', id, message: e?.message || String(e) }); }
};
