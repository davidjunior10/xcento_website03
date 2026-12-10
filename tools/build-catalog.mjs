#!/usr/bin/env node
// Gera as versões de apresentação do catálogo a partir dos masters
// transparentes (assets-src/products/transparent/*.png):
//   - fundo pérola da marca com luz radial suave e sombra de contacto
//   - produto centrado, mesma altura visual e mesma linha de base
//   - WebP 1200x1500 (4:5) + 600x750 + recorte transparente WebP 900px
import { spawnSync } from 'node:child_process';
import { readdirSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';

const SRC = 'assets-src/products/transparent';
const OUT_CAT = 'public/assets/products/catalog';
const OUT_TR = 'public/assets/products/transparent';
mkdirSync(OUT_CAT, { recursive: true });
mkdirSync(OUT_TR, { recursive: true });

const W = 1200, H = 1500;
const MAX_H = 1120, MAX_W = 860, BASELINE = 1330;

function ff(argv) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...argv]);
  if (r.status !== 0) throw new Error(r.stderr.toString());
}

// Fundo: pérola (#F3ECE6) com centro mais claro e cantos ligeiramente rosados.
const bg = `color=c=0xF3ECE6:s=${W}x${H},format=rgb24,geq=` +
  `r='243+8*exp(-((X-${W / 2})^2+(Y-${H * 0.42})^2)/(2*380^2))-6*((X-${W / 2})^2+(Y-${H / 2})^2)/(${W}^2)':` +
  `g='236+9*exp(-((X-${W / 2})^2+(Y-${H * 0.42})^2)/(2*380^2))-9*((X-${W / 2})^2+(Y-${H / 2})^2)/(${W}^2)':` +
  `b='230+9*exp(-((X-${W / 2})^2+(Y-${H * 0.42})^2)/(2*380^2))-9*((X-${W / 2})^2+(Y-${H / 2})^2)/(${W}^2)'`;

for (const file of readdirSync(SRC).filter((f) => f.endsWith('.png'))) {
  const slug = basename(file, '.png');
  const src = join(SRC, file);
  const fit = `scale=w=${MAX_W}:h=${MAX_H}:force_original_aspect_ratio=decrease:flags=lanczos`;
  // Sombra de contacto: elipse escura desfocada sob a base do frasco.
  const shadow = `color=c=black@0:s=${W}x${H},format=rgba,geq=r=40:g=8:b=14:` +
    `a='90*exp(-((X-${W / 2})^2/(2*230^2)+(Y-${BASELINE})^2/(2*16^2)))'`;
  const graph =
    `${bg}[bg];${shadow}[sh];[0:v]${fit},format=rgba[p];` +
    `[bg][sh]overlay=0:0[b2];[b2][p]overlay=x=(W-w)/2:y=${BASELINE}-h,format=yuv420p[v]`;
  ff(['-i', src, '-filter_complex', graph, '-map', '[v]', '-frames:v', '1', '-c:v', 'libwebp', '-q:v', '84', join(OUT_CAT, `${slug}.webp`)]);
  ff(['-i', join(OUT_CAT, `${slug}.webp`), '-vf', 'scale=600:-2:flags=lanczos', '-c:v', 'libwebp', '-q:v', '80', join(OUT_CAT, `${slug}-600.webp`)]);
  ff(['-i', src, '-vf', 'scale=w=900:h=1200:force_original_aspect_ratio=decrease:flags=lanczos', '-c:v', 'libwebp', '-q:v', '88', '-pix_fmt', 'yuva420p', join(OUT_TR, `${slug}.webp`)]);
  console.log('ok', slug);
}
