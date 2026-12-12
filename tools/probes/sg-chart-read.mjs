const check = (v, why) => {
  if (!v) throw new Error(`138: ${why}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function readSpec(layout, law, table) {
  const c = law.lighting.lmChart,
    boxes = layout.hosts.map((h) => h.domain);
  check(
    layout.source &&
      layout.size === 2048 &&
      c.finalRes === 2048 &&
      c.shellRes === 1024 &&
      c.padPx === 2 &&
      boxes.length === 1259,
    'pack',
  );
  // Admission only: pad number in final pixels plus half a shell step about the snapped centres.
  const e = c.padPx + c.finalRes / (2 * c.shellRes);
  boxes.forEach(([l, t, r, b], i) => {
    check(
      boxes[i].length === 4 &&
        boxes[i].every(Number.isInteger) &&
        l >= 0 &&
        t >= 0 &&
        r >= l &&
        b >= t &&
        r < 2048 &&
        b < 1900,
      `cell ${i}`,
    );
    for (let j = 0; j < i; j++) {
      const [x, y, u, v] = boxes[j];
      check(Math.max(l - u, x - r, t - v, y - b) > 2 * e, `admission collision ${i}/${j}`);
    }
  });
  for (const row of table.rows)
    check(
      same(
        layout.hosts.find((h) => h.id === row.id)?.domain,
        [...row.lo, ...row.hi].map((n) => n - 0.5),
      ),
      `anchor ${row.id}`,
    );
  return { boxes, e };
}
// Inclusive indices in, normalized linear RGB out. Split both fractional bilinears, never round a tap.
export function chartTap(rgba, box, x, y) {
  function axis(p, k) {
    const clip = (v) => Math.min(box[k + 2], Math.max(box[k], v));
    const t = clip(p - 0.5),
      i = Math.floor(t),
      f = t - i;
    const a = (1 - f) ** 3 / 6,
      b = (3 * f ** 3 - 6 * f * f + 4) / 6,
      c = (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6,
      d = f ** 3 / 6;
    return [
      [clip(i - 1 + b / (a + b)), a + b],
      [clip(i + 1 + d / (c + d)), c + d],
    ].flatMap(([q, g]) => {
      const j = Math.floor(q),
        s = q - j;
      return [
        [j, g * (1 - s)],
        [Math.ceil(q), g * s],
      ];
    });
  }
  const ax = axis(x, 0),
    ay = axis(y, 1),
    rgb = [0, 0, 0];
  for (const [u, w] of ax)
    for (const [v, h] of ay)
      for (let k = 0; k < 3; k++) rgb[k] += (rgba[4 * (2048 * v + u) + k] * w * h) / 255;
  return rgb;
}
function proof(r, T, stage, { boxes, e }, pins, rt, ref) {
  const gl = r.getContext(),
    W = 1024,
    pos = [],
    cells = [],
    tex = [...stage.values()];
  check(rt && gl.getExtension('EXT_color_buffer_float'), 'float proof target');
  const add = (b, x, y) => {
    pos.push(x, y, 0);
    cells.push(...b);
  };
  const extra = [
    [2, 1900, 2, 1900],
    [12, 1900, 12, 1906],
    [24, 1900, 30, 1900],
    [40, 1900, 41, 1901],
  ];
  const dark = new Uint8Array(2048 * 2048 * 4),
    bright = new Uint8Array(dark.length).fill(255);
  const axis = (a, b) => [
    a - e,
    a - 1,
    a - 0.125,
    a,
    a + 0.125,
    a + 0.5,
    a + 0.875,
    (a + b) / 2,
    b - 0.875,
    b - 0.5,
    b - 0.125,
    b,
    b + 0.125,
    b + 1,
    b + e,
  ];
  [...boxes, ...extra].forEach((box, i) => {
    const [l, t, u, v] = box;
    for (const x of axis(l + 0.5, u + 0.5)) for (const y of axis(t + 0.5, v + 0.5)) add(box, x, y);
    for (let y = t; y <= v; y++)
      for (let x = l; x <= u; x++) {
        const j = 4 * (2048 * y + x),
          z = ((37 * i) % 180) + 64 * ((x ^ y) & 1);
        for (let k = 0; k < 4; k++) dark[j + k] = bright[j + k] = k === 3 ? 255 : z;
      }
  });
  for (const [i, x, y] of pins) add(boxes[i], x, y);
  for (const bytes of [dark, bright]) {
    const t = new T.DataTexture(bytes, 2048, 2048);
    t.minFilter = t.magFilter = T.LinearFilter;
    t.needsUpdate = true;
    tex.push(t);
  }
  const xyz = Float32Array.from(pos),
    n = xyz.length / 3,
    H = Math.ceil(n / W),
    buf = new Float32Array(4 * W * H);
  const g = new T.BufferGeometry(),
    scene = new T.Scene(),
    camera = new T.Camera();
  g.setAttribute('position', new T.BufferAttribute(xyz, 3));
  g.setAttribute('sgBox', new T.BufferAttribute(Uint16Array.from(cells), 4));
  const target = new T.WebGLRenderTarget(W, H, {
    type: T.FloatType,
    depthBuffer: false,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
    generateMipmaps: false,
  });
  const states = [...stage.keys()],
    ia = states.indexOf(ref.samplers.lightMap.state),
    ib = states.indexOf(ref.samplers.lmB?.state ?? states[ia]);
  const [a, b] = ref.scales,
    sum = a + b,
    report = { bar: 1e-3, n, vertices: pins.length, extra, guard: 0, max: 0, cases: [] };
  let baseline;
  try {
    for (const [id, i, j, u, v] of [
      ['day', 0, 1, 1, 0],
      ['discrete', 1, 1, 1, 0],
      ['night', 2, 0, 1, 0],
      ['mix', 0, 1, 0.63, 0.37],
      ['late', 1, 2, 0.63, 0.37],
      ['black', 3, 3, 0.63, 0.37],
      ['white', 4, 4, 0.63, 0.37],
      ['rt', ia, ib, a / sum, b / sum],
    ]) {
      const pre = id === 'rt',
        s = r.sg138.source(!pre && id !== 'discrete');
      const m = new T.RawShaderMaterial({
        name: 'sg138-proof',
        glslVersion: T.GLSL3,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          lightMap: { value: pre ? rt : tex[i] },
          lightMapIntensity: { value: pre ? 1 / sum : u },
          lmB: { value: tex[j] },
          lmScale: { value: v },
        },
        vertexShader: `precision highp float; precision highp int; in vec3 position; out vec2 vLightMapUv; ${s.vs}
void main(){ ${s.set} vLightMapUv=position.xy/2048.0; gl_PointSize=1.0;
gl_Position=vec4((vec2(gl_VertexID%1024,gl_VertexID/1024)+0.5)*2.0/vec2(1024.0,${H}.0)-1.0,0.,1.); }`,
        fragmentShader: `precision highp float; precision highp sampler2D; in vec2 vLightMapUv; out vec4 o;
uniform sampler2D lightMap; uniform float lightMapIntensity; ${s.fs}
void main(){ ${s.body} o=vec4(lightMapIrradiance,1.0); }`,
      });
      const points = new T.Points(g, m);
      points.frustumCulled = false;
      scene.add(points);
      try {
        r.setRenderTarget(target);
        r.render(scene, camera);
        buf.fill(NaN);
        r.readRenderTargetPixels(target, 0, 0, W, H, buf);
      } finally {
        r.setRenderTarget(null);
        scene.remove(points);
        m.dispose();
      }
      check(gl.getError() === gl.NO_ERROR, `GL ${id}`);
      let max = -1,
        worst;
      for (let p = 0; p < n; p++) {
        const k = 4 * p,
          cell = cells.slice(k, k + 4),
          x = xyz[3 * p],
          y = xyz[3 * p + 1];
        const A = chartTap(tex[i].image.data, cell, x, y),
          B = v ? chartTap(tex[j].image.data, cell, x, y) : A;
        for (let c = 0; c < 3; c++) {
          const got = buf[k + c],
            want = u * A[c] + v * B[c],
            err = Math.abs(got - want);
          check(buf[k + 3] === 1 && Number.isFinite(err), `missing sample ${id}/${p}`);
          if (err > max) {
            max = err;
            worst = { cell, x, y, c, got, want };
          }
          if (id === 'white')
            report.guard = Math.max(report.guard, Math.abs(got - baseline[k + c]));
        }
      }
      if (id === 'black') baseline = buf.slice();
      report.max = Math.max(report.max, max);
      report.cases.push({ id, max, worst });
    }
    return report;
  } finally {
    g.dispose();
    target.dispose();
    tex[3].dispose();
    tex[4].dispose();
  }
}
export function captureC(r, T, meshes, base, stage, spec, quads, take, shots) {
  const old = new Map(),
    copies = new Map(),
    pins = [],
    locks = {},
    { boxes, e } = spec;
  const chart = base.draws.filter((d) => !d.nonChart),
    ref = chart.find((d) => d.plate);
  const copy = (m) => {
    if (!copies.has(m)) copies.set(m, m.clone());
    return copies.get(m);
  };
  const shape = ({ draws, ...common }) => [
    common,
    draws
      .map((d) => [
        d.mesh,
        d.group,
        d.start,
        d.count,
        d.name,
        d.model,
        d.modelView,
        d.projection,
        d.exposure,
        d.channel,
        d.matrix,
        d.nonChart,
      ])
      .sort(),
  ];
  let gpu;
  try {
    for (const d of chart) {
      const o = meshes[d.mesh],
        m = d.matrix;
      check(
        !o.isInstancedMesh &&
          !o.isSkinnedMesh &&
          !o.morphTargetInfluences?.length &&
          same(m, ref.matrix),
        'unproved mesh/transform',
      );
      if (!old.has(o)) {
        const n = o.geometry.getAttribute('uv1').count;
        old.set(o, { g: o.geometry, m: o.material, homes: new Uint16Array(n) });
        o.geometry = o.geometry.clone();
        o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
        o.geometry.setAttribute('sgBox', new T.BufferAttribute(new Uint16Array(n * 4), 4));
      }
      const g = o.geometry,
        uv = g.getAttribute('uv1'),
        homes = old.get(o).homes;
      let face;
      for (let j = d.start; j < d.start + d.count; j++) {
        const v = g.index ? g.index.getX(j) : j;
        if (!homes[v]) {
          const u = uv.getX(v),
            w = uv.getY(v),
            x = 2048 * (m[0] * u + m[3] * w + m[6]),
            y = 2048 * (m[1] * u + m[4] * w + m[7]);
          const i = boxes.findIndex(
            ([l, t, a, b]) =>
              x >= l + 0.5 - e && x <= a + 0.5 + e && y >= t + 0.5 - e && y <= b + 0.5 + e,
          );
          check(i >= 0, `outside ${d.mesh}/${j} ${x},${y}`);
          homes[v] = i + 1;
          pins.push([i, x, y]);
          g.getAttribute('sgBox').array.set(boxes[i], 4 * v);
        }
        if (j % 3 === 0) face = homes[v];
        check(face === homes[v], `crossing ${d.mesh}/${j}`);
      }
    }
    for (const mode of ['a', 'b-discrete', 'b-rt']) {
      for (const t of stage.values()) {
        t.matrixAutoUpdate = false;
        t.matrix.identity();
      }
      r.sg138.run(mode, stage, (iso, gain, rt) => {
        for (const m of copies.values()) {
          m.lightMap.matrixAutoUpdate = false;
          m.lightMap.matrix.fromArray(ref.matrix);
        }
        const id = mode === 'a' ? 'C' : `C-${mode}`,
          s = take(id);
        shots[id] = s.png;
        locks[id] = s.lock;
        check(same(shape(base), shape(s.lock)), `frame drift ${id}`);
        for (const d of s.lock.draws.filter((t) => !t.nonChart)) {
          const pair = [d.samplers.lightMap.state, d.samplers.lmB?.state ?? null];
          const want = [
            rt ? 'preblend' : ref.samplers.lightMap.state,
            mode === 'a' ? (ref.samplers.lmB?.state ?? null) : null,
          ];
          check(
            d.key === `zimny-sg138-${mode}` &&
              same(pair, want) &&
              same(d.scales, mode === 'a' ? ref.scales : [rt ? 1 : Math.fround(gain), 0]),
            `path ${id}/${d.name}`,
          );
        }
        if (mode === 'a')
          for (const [name, value] of [
            ['C-low', 0],
            ['C-high', 0],
            ['C-light', 1],
            ['C-flat', 2],
          ]) {
            iso.value = value;
            const t = take(name);
            check(same(t.lock, s.lock) && (value || t.swaps.length >= chart.length), name);
            shots[name] = t.png;
          }
        if (rt) {
          const pair = [ref.samplers.lightMap.state, ref.samplers.lmB?.state ?? null];
          check(
            same(
              quads,
              pair.map((state, i) => [state, ...Array(3).fill(ref.scales[i])]),
            ),
            'RT source/scales',
          );
          gpu = proof(r, T, stage, spec, pins, rt, ref);
        }
      });
    }
    check(gpu, 'no RT read');
    return { locks, quads, gpu, admissionPx: e, eye: 'PENDING' };
  } finally {
    for (const [o, s] of old) {
      o.geometry.dispose();
      o.geometry = s.g;
      o.material = s.m;
    }
    for (const m of copies.values()) m.dispose();
  }
}
