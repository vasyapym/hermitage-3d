// tools/st-george/chart-pack.mjs — the law pack's post-install derivation: the PY
// pack loop's core (the metre first-fit and the closed UV-corner content boxes) as
// one shared module for the heads that re-derive bindings after the one-shot chart
// switch (the tape regenerator, the evidence-lock refresh's bake-drift check).
// chart-admission.mjs mirrors this maths against the cut receipt and stays
// byte-identical; the identity here is carried by the same asserts (the chart law
// constants, the patch count) plus each caller's own cross-proofs.
export function chartPack(law, need) {
  const c = law.lighting.lmChart,
    C = c.canvasM,
    D = c.densityFinalPxPerM,
    minimum = (c.minPx * C) / 1024,
    pad = (c.padPx * C) / 1024;
  need(
    [c.patchCount, C, c.finalRes, D, c.padPx, c.minPx].join() ===
      [1259, 148.60614995162769, 2048, 13.781394650669828, 2, 8].join(),
    'wrong chart law',
  );
  const groups = [];
  const walk = (o) => {
    if (Array.isArray(o)) for (const v of o) walk(v);
    else if (o && typeof o === 'object') {
      if (
        Array.isArray(o.instances) &&
        o.instances.some((i) => i && typeof i === 'object' && 'faces' in i)
      )
        groups.push(o);
      else for (const v of Object.values(o)) walk(v);
    }
  };
  walk(law);
  const name = (o) => {
    for (const k of ['id', 'name', 'faceId', 'instanceId', 'classId', 'key'])
      if (typeof o[k] === 'string' && o[k]) return o[k];
    need(false, 'unnamed object');
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const spanAxes = (f) => {
    const v = f.vertices,
      e = v.map((p, i) => v[(i + 1) % v.length].map((x, j) => x - p[j]));
    let longest = e[0],
      len = Math.hypot(longest[0], longest[1], longest[2]);
    for (const x of e) {
      const l = Math.hypot(x[0], x[1], x[2]);
      if (l > len) {
        longest = x;
        len = l;
      }
    }
    const u = longest.map((x) => x / len),
      n = f.normal,
      t = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    return [u, t].map((axis) => {
      const dots = v.map((p) => dot(p, axis));
      return Math.max(...dots) - Math.min(...dots);
    });
  };
  const pos = {},
    owner = {},
    raw = {},
    patch = [],
    free = [[pad, pad, C - 2 * pad, C - 2 * pad]];
  for (const g of groups) {
    if (g.lightmap === 'adopted') continue;
    for (const inst of g.instances)
      for (const f of inst.faces) {
        let k = name(f);
        if (!k.includes('/')) k = `${name(inst)}/${k}`;
        need(!(k in owner), `duplicate face ${k}`);
        const [wu, wt] = spanAxes(f);
        raw[k] = [wu, wt];
        const w = Math.max(minimum, wu),
          h = Math.max(minimum, wt);
        owner[k] = name(g);
        patch.push([k, w, h]);
      }
  }
  need(patch.length === c.patchCount, 'incomplete law geometry');
  for (const [k, w, h] of [...patch].sort(
    (p, q) => q[2] - p[2] || q[1] - p[1] || (p[0] < q[0] ? -1 : 1),
  )) {
    const a = w + 2 * pad,
      b = h + 2 * pad,
      i = free.findIndex((r) => a <= r[2] && b <= r[3]);
    need(i >= 0, `no shelf for ${k}`);
    const [x, y, rw, rh] = free[i];
    pos[k] = [x + pad, y + pad, w, h];
    free.splice(
      i,
      1,
      ...[
        [x + a, y, rw - a, b],
        [x, y + b, rw, rh - b],
      ].filter((r) => r[2] > 0 && r[3] > 0),
    );
  }
  const snap = ([x, y, w, h]) => [
    Math.floor(x * D + 0.5),
    Math.floor(y * D + 0.5),
    Math.ceil((x + w) * D - 0.5) - 1,
    Math.ceil((y + h) * D - 0.5) - 1,
  ];
  const content = {};
  for (const [k, [x, y]] of Object.entries(pos)) {
    const box = snap([x, y, raw[k][0], raw[k][1]]);
    if (box[2] < box[0]) box[2] = box[0];
    if (box[3] < box[1]) box[3] = box[1];
    content[k] = box;
  }
  return { pos, owner, raw, content, patchCount: patch.length, canvasM: C, density: D };
}
