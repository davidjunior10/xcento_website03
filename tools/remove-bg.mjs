#!/usr/bin/env node
// Remoção de fundo sem dependências: ffmpeg descodifica para RGBA cru, um
// preenchimento (flood fill) a partir das margens marca o fundo, a orla recebe
// alfa suave e o resultado é recortado à caixa do produto e gravado em PNG.
//
// Uso:
//   node tools/remove-bg.mjs <entrada> <saida.png> --mode white|gradient
//        [--crop w:h:x:y] [--tol N] [--edge N]
//
// mode white:    fundo liso claro (fotografias de estúdio em branco).
// mode gradient: fundo escuro/gradiente (cartazes); compara cada píxel com o
//                vizinho que o alcançou, para seguir gradientes suaves.
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const [input, output] = args;
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
if (!input || !output) {
  console.error('uso: remove-bg.mjs <entrada> <saida.png> --mode white|gradient [--crop w:h:x:y]');
  process.exit(2);
}
const mode = opt('mode', 'white');
const crop = opt('crop', null);
const tol = Number(opt('tol', mode === 'white' ? 28 : 14));
const edge = Number(opt('edge', mode === 'white' ? 60 : 30));

// spawnSync com array de argumentos: sem shell, sem interpolação.
function run(cmd, argv, input) {
  const r = spawnSync(cmd, argv, { input, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`${cmd} falhou: ${r.stderr?.toString().slice(-400)}`);
  return r.stdout;
}

const vf = crop ? ['-vf', `crop=${crop}`] : [];
const probe = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', input]).toString().trim();
let [W, H] = probe.split(',').map(Number);
if (crop) [W, H] = crop.split(':').slice(0, 2).map(Number);
const px = run('ffmpeg', ['-v', 'error', '-i', input, ...vf, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
if (px.length !== W * H * 4) throw new Error(`tamanho inesperado ${px.length} != ${W * H * 4}`);

const N = W * H;
const bg = new Uint8Array(N); // 1 = fundo
const dist = (a, b) => {
  const dr = px[a] - px[b], dg = px[a + 1] - px[b + 1], db = px[a + 2] - px[b + 2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
};
const distWhite = (a) => {
  const dr = 255 - px[a], dg = 255 - px[a + 1], db = 255 - px[a + 2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
};

// Flood fill iterativo (pilha), semeado por todas as margens.
const stack = new Int32Array(N);
let sp = 0;
const seed = (i) => {
  if (bg[i]) return;
  if (mode === 'white' && distWhite(i * 4) > tol) return;
  bg[i] = 1; stack[sp++] = i;
};
for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
while (sp > 0) {
  const i = stack[--sp];
  const x = i % W, y = (i / W) | 0;
  const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
  for (const j of nb) {
    if (j < 0 || bg[j]) continue;
    const ok = mode === 'white' ? distWhite(j * 4) <= tol : dist(i * 4, j * 4) <= tol;
    if (ok) { bg[j] = 1; stack[sp++] = j; }
  }
}

// --hole-rows y0:y1 — fundo encerrado (ex.: entre varetas): nessas linhas, um
// píxel próximo da cor de fundo da própria linha (coluna 0) também é fundo.
const holeRows = opt('hole-rows', null);
if (holeRows) {
  const [y0, y1] = holeRows.split(':').map(Number);
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) {
    const ref = y * W * 4;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!bg[i] && dist(i * 4, ref) <= tol * 2.5) bg[i] = 1;
    }
  }
}

// Alfa: fundo 0, primeiro plano 255; a orla (vizinha do fundo) recebe alfa
// proporcional à diferença de cor para o fundo, o que preserva vidro e reflexos.
const alpha = new Float32Array(N);
for (let i = 0; i < N; i++) alpha[i] = bg[i] ? 0 : 1;
for (let i = 0; i < N; i++) {
  if (bg[i]) continue;
  const x = i % W, y = (i / W) | 0;
  let border = null;
  for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
    if (j >= 0 && bg[j]) { border = j; break; }
  }
  if (border === null) continue;
  const d = mode === 'white' ? distWhite(i * 4) : dist(i * 4, border * 4);
  alpha[i] = Math.min(1, Math.max(0.15, d / edge));
}
// Desfoque 3x3 apenas do alfa, para anti-serrilhado.
const a2 = new Float32Array(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let s = 0, c = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    s += alpha[yy * W + xx]; c++;
  }
  const i = y * W + x;
  a2[i] = alpha[i] === 1 && s / c > 0.99 ? 1 : Math.min(alpha[i] === 0 ? 0.5 * s / c : 1, s / c);
}

// Remoção da franja branca (modo white): retira a contribuição do branco.
const out = Buffer.alloc(N * 4);
let minX = W, minY = H, maxX = 0, maxY = 0;
for (let i = 0; i < N; i++) {
  const a = a2[i], o = i * 4;
  for (let k = 0; k < 3; k++) {
    let c = px[o + k];
    if (mode === 'white' && a > 0 && a < 1) c = Math.round((c - (1 - a) * 255) / a);
    out[o + k] = Math.max(0, Math.min(255, c));
  }
  out[o + 3] = Math.round(a * 255);
  if (a > 0.05) {
    const x = i % W, y = (i / W) | 0;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
}
const cw = maxX - minX + 1, ch = maxY - minY + 1;
run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-i', '-',
  '-vf', `crop=${cw}:${ch}:${minX}:${minY}`, '-frames:v', '1', output], out);
console.log(`${output}: ${cw}x${ch} (fundo ${(100 * bg.reduce((s, v) => s + v, 0) / N).toFixed(1)}%)`);
