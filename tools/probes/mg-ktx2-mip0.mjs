// tools/probes/mg-ktx2-mip0.mjs — decode a ktx2's mip 0 at FULL texel exactness through the
// app's own KTX2Loader path and write it as an RGBA PNG (a local instrument; never run by CI).
// The 3072² sibling of mg-lm-plate.mjs (that plate renders 2048; the portrait atlas's mip 0
// is 3072², so cell-exact delta work — tools/gallery/import.mjs `paint-missing` — decodes 1:1).
//
//   node tools/probes/mg-ktx2-mip0.mjs <path-or-url-of-ktx2> [out.png] [size]
// e.g. node tools/probes/mg-ktx2-mip0.mjs public/assets/military-gallery/tex/military-gallery-portraits.ktx2 out/military-gallery/delta-mip0-decode.png 3072
//
// Mechanics (mirrored from mg-lm-plate.mjs): Playwright Chromium + the repo's own three +
// KTX2Loader, an orthographic 1:1 quad — one texture texel per framebuffer pixel, so the
// linear filter samples exactly the texel centres. LinearFilter pins every sample to mip 0 —
// the --genmipmap chain is never selected. BOTH colour transforms are disabled (see below):
// the PNG's codes ARE the stored codes, through the ETC1 block decode alone. A throwaway
// localhost server serves the repo's node_modules, the public/basis transcoder and the ktx2
// itself (an import map stands in for the dev server's bare-import rewriting); the probe
// owns its server on a private port and closes everything it opens — it never touches a
// running dev server or its chromium.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.ktx2': 'application/octet-stream',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
};

const [target, outArg, sizeArg] = process.argv.slice(2);
if (!target) {
  console.error('usage: node tools/probes/mg-ktx2-mip0.mjs <ktx2-path-or-url> [out.png] [size]');
  process.exit(2);
}
const OUT = outArg ?? 'probes/ktx2-mip0-decode.png';
const SIZE = Number(sizeArg ?? 3072);
if (!Number.isInteger(SIZE) || SIZE <= 0) throw new Error(`mg-ktx2-mip0: bad size ${sizeArg}`);

/** An http(s) target passes through; a path is served by the probe's own server below. */
const ktxUrl = /^https?:/.test(target)
  ? target
  : `/${relative(ROOT, resolve(ROOT, target)).split('\\').join('/')}`;
if (!/^https?:/.test(target) && !existsSync(resolve(ROOT, target))) {
  throw new Error(`mg-ktx2-mip0: no such file: ${target}`);
}

/** The probe page: the plate's evaluate body lives here so no dev server is needed. */
const PAGE = `<!doctype html><html><head><script type="importmap">
{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}
</script></head><body></body></html>`;

function serve(req, res) {
  const path = new URL(req.url, 'http://localhost').pathname;
  let body;
  if (path === '/__mg-ktx2-mip0') {
    res.writeHead(200, { 'content-type': MIME['.html'] });
    res.end(PAGE);
    return;
  }
  for (const candidate of [join(ROOT, 'public', path), join(ROOT, path)]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      body = readFileSync(candidate);
      break;
    }
  }
  if (body === undefined) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' });
  res.end(body);
}

const main = async () => {
  const server = createServer(serve);
  let port = 0;
  for (const candidate of [5218, 5219, 5220, 5221, 5222]) {
    try {
      await new Promise((ok, fail) => {
        server.once('error', fail);
        server.listen(candidate, '127.0.0.1', ok);
      });
      port = candidate;
      break;
    } catch {
      // port busy — the next candidate
    }
  }
  if (port === 0) throw new Error('mg-ktx2-mip0: no free probe port 5218–5222');
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
    await page.goto(`${base}/__mg-ktx2-mip0`);
    const { dataUrl, info } = await page.evaluate(
      async ({ ktxUrl: texUrl, size }) => {
        const THREE = await import('/node_modules/three/build/three.module.js');
        const { KTX2Loader } = await import(
          '/node_modules/three/examples/jsm/loaders/KTX2Loader.js'
        );
        const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
        // Code-exact law: BOTH colour transforms are disabled — the texture's sRGB DFD tag is
        // dropped (NoColorSpace: no decode at sample) and the output OETF is skipped
        // (LinearSRGB output: no encode at write). The PNG then reads the STORED codes through
        // the ETC1 block decode alone; the encode's own block quantisation is the only thing
        // between these codes and the composed PNG (the delta mode's documented tolerance
        // budgets it: ETC1S clevel-1 moves flat blocks by up to ~8 codes, measured 2026-11-30).
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
        renderer.setSize(size, size);
        document.body.style.margin = '0';
        document.body.appendChild(renderer.domElement);
        const loader = new KTX2Loader()
          .setTranscoderPath('/basis/')
          .setWorkerLimit(1)
          .detectSupport(renderer);
        const texture = await new Promise((res, rej) => {
          loader.load(texUrl, res, undefined, rej);
        });
        texture.colorSpace = THREE.NoColorSpace;
        // Texel-exact law: LinearFilter keeps every sample at mip 0; the 1:1 ortho quad puts
        // each framebuffer pixel on a texel centre, so linear sampling returns the texel.
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        const scene = new THREE.Scene();
        // Vertical-flip law (measured 2026-11-30 against `ktx extract --transcode rgba8`):
        // compressed textures ignore texture.flipY at upload, so the plain ortho quad renders
        // the atlas upside down (texture row 0 at screen bottom — the mg-lm-plate 2048 render
        // carries the same flip). Negating the camera's top/bottom flips the projection; the
        // flipped projection also reverses the quad's winding, so the material must be
        // DoubleSide or backface culling blanks the render. With it, the PNG's pixel (x, y)
        // IS the atlas texel (x, y).
        const camera = new THREE.OrthographicCamera(-0.5, 0.5, -0.5, 0.5, 0, 1);
        scene.add(
          new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
          ),
        );
        renderer.render(scene, camera);
        return {
          dataUrl: renderer.domElement.toDataURL('image/png'),
          info: {
            colorSpace: texture.colorSpace,
            height: texture.image?.height,
            width: texture.image?.width,
          },
        };
      },
      { ktxUrl, size: SIZE },
    );
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log(OUT, JSON.stringify(info));
  } finally {
    await browser.close();
    server.close();
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
