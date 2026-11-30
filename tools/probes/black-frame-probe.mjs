// probes/black-frame-probe.mjs — raycast the M4 black frame and dump its full light chain
// (local scratch; never run by CI). Navigates the app to the M4 rest with lmprobe=1, then:
// raycast from the stop eye toward the audit's canvas_326 position, report the mesh, the
// face's group/material, the sampled atlas (map) and kit-chart (lightMap) texels at the hit.
//
//   node tools/probes/black-frame-probe.mjs [base]   (default http://127.0.0.1:5173)

import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://127.0.0.1:5173';
const AT = '2026-06-22T03:18:00Z'; // the det day instant (the capture battery's own)

const main = async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`${base}/#/1812?at=${AT}&det=1&stop=M4&hud=1&lmprobe=1`);
  // the settled rest: the HUD's hold-ms reads 0 at the exit
  await page
    .locator('#hud')
    .getAttribute('data-hold-ms')
    .catch(() => null);
  await page.waitForFunction(
    () => document.querySelector('#hud')?.getAttribute('data-hold-ms') === '0',
    { timeout: 45000 },
  );
  await page.waitForTimeout(1200); // the slice tail + the first applyWeights frames land

  const report = await page.evaluate(async () => {
    const probe = window.__lmProbe;
    if (!probe) return { error: 'no __lmProbe — lmprobe=1 did not register' };
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { contract } = await import('/rooms/1812/contract.ts');
    const { scene, renderer } = probe;
    const m4 = contract.rail.stops.find((s) => s.id === 'M4');
    if (!m4) return { error: 'no M4 row' };
    const eye = new THREE.Vector3(m4.position[0], m4.position[1], m4.position[2]);
    const subject = new THREE.Vector3(m4.subject[0], m4.subject[1], m4.subject[2]);
    const fwd = subject.sub(eye).normalize();
    const raycaster = new THREE.Raycaster();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const xAxis = new THREE.Vector3(1, 0, 0);
    const hits = [];
    const sweeps = [];
    for (let dy = 2; dy <= 22; dy += 4) {
      for (const dx of [-18, -14, -10, -6, -3, 0, 3, 6, 10, 14, 18]) {
        sweeps.push([dx, dy]);
      }
    }
    for (const [dxDeg, dyDeg] of sweeps) {
      const dir = fwd
        .clone()
        .applyAxisAngle(yAxis, (dxDeg * Math.PI) / 180)
        .applyAxisAngle(xAxis, (dyDeg * Math.PI) / 180)
        .normalize();
      raycaster.set(eye, dir);
      const hit = raycaster.intersectObjects(scene.children, true)[0];
      if (!hit) {
        hits.push({ dxDeg, dyDeg, hit: null });
        continue;
      }
      const mesh = hit.object;
      const mat = Array.isArray(mesh.material)
        ? mesh.material[hit.face.materialIndex]
        : mesh.material;
      const geom = mesh.geometry;
      const uv1 = geom.getAttribute('uv1') ?? null;
      const uv0 = geom.getAttribute('uv') ?? null;
      const face = hit.face;
      const verts = face ? [face.a, face.b, face.c] : [];
      const readUV = (attr) => {
        if (!attr || !face) return null;
        return verts.map((v) => [+attr.getX(v).toFixed(4), +attr.getY(v).toFixed(4)]);
      };
      hits.push({
        dxDeg,
        dyDeg,
        mesh: mesh.name,
        group: face ? face.materialIndex : null,
        matName: mat?.name ?? null,
        mapName: mat?.map?.name ?? `${mat?.map?.image?.width ?? '?'}px`,
        lmName: mat?.lightMap?.name ?? null,
        lmSize: mat?.lightMap ? `${mat.lightMap.image?.width}x${mat.lightMap.image?.height}` : null,
        lmIntensity: mat?.lightMapIntensity ?? null,
        uv0: readUV(uv0),
        uv1: readUV(uv1),
        point: hit.point.toArray().map((v) => +v.toFixed(2)),
      });
    }
    return { eye: eye.toArray(), hits };
  });
  console.log(JSON.stringify(report, null, 1));
  await browser.close();
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
