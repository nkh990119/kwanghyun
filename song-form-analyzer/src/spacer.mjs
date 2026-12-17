// QuickSpacer (MIT, ParkSangJun) 모델 3의 순수 JS 추론. 가중치는 8비트로 압축.
export function makeSpacer(buf, vocabText) {
  const dv = new DataView(buf), hl = dv.getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))); let off = 4 + hl; const W = {};
  for (const m of meta) { const n = m.shape.reduce((a, b) => a * b, 1), q = new Int8Array(buf, off, n), f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = q[i] * m.scale; off += n; W[m.name] = { d: f, s: m.shape }; }
  const V = new Map(); vocabText.split('\n').forEach((c, i) => { if (!V.has(c)) V.set(c, i); });
  const conv = (X, n, K, B, relu) => { const [k, ci, co] = K.s, O = new Float32Array(n * co), pl = (k - 1) >> 1; for (let i = 0; i < n; i++) { const o = i * co; for (let c = 0; c < co; c++) O[o + c] = B.d[c]; for (let j = 0; j < k; j++) { const p = i + j - pl; if (p < 0 || p >= n) continue; for (let a = 0; a < ci; a++) { const v = X[p * ci + a]; if (!v) continue; const b = (j * ci + a) * co; for (let c = 0; c < co; c++) O[o + c] += v * K.d[b + c]; } } if (relu) for (let c = 0; c < co; c++) if (O[o + c] < 0) O[o + c] = 0; } return O; };
  return text => { const T = [...text], n = T.length; if (!n) return []; const E = W.emb, D = E.s[1], X = new Float32Array(n * D); T.forEach((c, i) => X.set(E.d.subarray((V.get(c) ?? 1) * D, (V.get(c) ?? 1) * D + D), i * D));
    const A = [1, 2, 3].map(i => conv(X, n, W['k' + i], W['b' + i], true)), C = D + 768, Y = new Float32Array(n * C); for (let i = 0; i < n; i++) { Y.set(X.subarray(i * D, i * D + D), i * C); A.forEach((a, j) => Y.set(a.subarray(i * 256, i * 256 + 256), i * C + D + j * 256)); }
    const Z = conv(conv(Y, n, W.k4, W.b4, true), n, W.k5, W.b5, false); return Array.from(Z, v => 1 / (1 + Math.exp(-v))); };
}
