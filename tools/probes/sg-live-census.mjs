const names =
  'wall-marble column-marble capital-gilt window-light balcony-stone balcony-gilt parquet ceiling ornament-gilt ornament-parquet throne-stone throne-cloth throne-gilt relief eagle-plate chandelier-gilt chandelier-flame'.split(
    ' ',
  );
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const boxHit = ([l, t, r, b], [x, y], e = 0) =>
  x >= l - e && x <= r + e && y >= t - e && y <= b + e;
export function census(result, law, book, layout, table, pixels, errors, raw, reach) {
  const { geometry, lock, rays } = result,
    { draws } = lock,
    miss = !pixels;
  const rows = table.rows.filter((r) => r.slot === 'wall-marble'),
    hosts = Array.isArray(layout?.hosts) ? layout.hosts : [];
  const valid =
    layout?.size === 2048 &&
    !!layout.source &&
    hosts.length === 1259 &&
    hosts.length === book.lightmap.patchCount &&
    hosts.every(
      (h) =>
        h?.id != null &&
        Array.isArray(h.domain) &&
        h.domain.length === 4 &&
        h.domain.every((n) => Number.isFinite(n) && n >= 0 && n <= 2048) &&
        h.domain[0] <= h.domain[2] &&
        h.domain[1] <= h.domain[3],
    ) &&
    new Set(hosts.map((h) => String(h.id))).size === hosts.length;
  if (!valid) errors.push('missing/invalid authoritative host projection');
  if (
    Object.keys(law.materialSlots).length !== 17 ||
    book.rows.length !== 24 ||
    table.atlasRes !== 2048 ||
    new Set(draws.map((d) => d.name)).size !== 17 ||
    book.lightmap.finalAtlasSize !== 2048
  )
    errors.push('law drift');
  const bins = Array.from({ length: 2049 }, () => []),
    overlaps = [];
  if (valid)
    hosts.forEach(({ domain: [l, t, r, b] }, i) => {
      // the orchestrator's integration repair: the runtime's own admission rule is the
      // mount proof's ±1.01 px (TOL_PX, receipted); corners sit on texel corners while the
      // packer's domains are inclusive corner indices — membership mirrors that tolerance.
      for (let y = Math.max(0, Math.floor(t) - 4); y <= Math.min(2048, Math.floor(b) + 4); y++)
        bins[y].push(i);
      for (let j = 0; j < i; j++) {
        const [x0, y0, x1, y1] = hosts[j].domain;
        if (l < x1 && x0 < r && t < y1 && y0 < b) overlaps.push([j, i]);
      }
    });
  if (overlaps.length) errors.push(`overlapping host domains ${overlaps.length}`);
  const HOST_TOL = 1.01;
  const membership = (p) =>
    (bins[Math.floor(p[1])] ?? []).filter((i) =>
      boxHit(hosts[i].domain, reach ? [p[0] - 0.5, p[1] - 0.5] : p, reach ?? HOST_TOL),
    );
  const triangles = [],
    unmatched = [],
    counts = hosts.map(() => 0),
    owners = geometry.map(() => []);
  const users = draws.map((d, i) => {
    const g = geometry[d.mesh],
      slot = names.indexOf(d.name),
      classes = book.rows.filter((c) => c.materialSlots.includes(slot)).map((c) => c.id);
    const role = d.nonChart ?? (d.plate ? 'installed-plate' : miss ? 'stock' : 'stock→stage');
    if (slot < 0 || !classes.length || g.materials[d.group] !== d.name || role === 'unexplained')
      errors.push(`user ${i}`);
    const wall = slot === 0 && !miss;
    if (reach && wall && !same(d.plate, [0, 0, 2048, 2048])) errors.push('C disagrees with wall V');
    if (!!d.plate !== wall || d.key.includes('+plate') !== wall) errors.push(`plate dispatch ${i}`);
    if (
      wall &&
      (!d.key.endsWith(`+plate${rows.length}`) ||
        !same(
          d.cells,
          rows.map((r) => [...r.lo, ...r.hi, ...r.d].map(Math.fround)),
        ) ||
        !same(
          d.inv,
          table.size.map((n) => Math.fround(1 / n)),
        ) ||
        ![
          [0, 0, 2048, 2048],
          [0, 2048, 2048, -2048],
        ].some((v) => same(v, d.plate)))
    )
      errors.push('live plate table');
    const all =
      d.nonChart || g.deformed
        ? []
        : g.uv1.map(([u, v]) => {
            const m = d.matrix,
              a = m[0] * u + m[3] * v + m[6],
              b = m[1] * u + m[4] * v + m[7];
            const p = [2048 * a, 2048 * b],
              h = membership(p),
              q = wall ? [d.plate[0] + d.plate[2] * a, d.plate[1] + d.plate[3] * b] : null;
            const hits = (xy, e) =>
              rows.flatMap((r, k) => (boxHit([...r.lo, ...r.hi], xy, e) ? [k] : []));
            const picked = wall ? hits(q, 1.5) : [],
              mount = wall
                ? hits([d.plate[0] + d.plate[2] * u, d.plate[1] + d.plate[3] * v], 1.01)
                : [];
            if (wall && (picked.length !== 1 || !same(mount, picked)))
              errors.push(`plate vertex ${i}:${u},${v}`);
            return { p, h, q, picked, mirror: membership([p[0], 2048 - p[1]]) };
          });
    let constant = 0,
      collapsed = 0;
    const one = (vs, k) =>
      vs.every((v) => v[k].length === 1 && v[k][0] === vs[0][k][0]) ? vs[0][k][0] : null;
    const anchors = wall ? rows.map((r) => membership(r.lo.map((x, k) => (x + r.hi[k]) / 2))) : [];
    const orientation = { directOnly: 0, mirrorOnly: 0, both: 0, neither: 0 };
    for (let j = d.start; j < d.start + d.count; j += 3) {
      const f = j / 3,
        ids = [j, j + 1, j + 2].map((k) => (g.index ? g.index[k] : k));
      if (!Number.isInteger(f) || owners[d.mesh][f] != null || ids.some((v) => !g.world[v]))
        throw new Error(`range ${i}/${f}`);
      owners[d.mesh][f] = i;
      if (d.nonChart || g.deformed) continue;
      const vs = ids.map((v) => all[v]),
        [a, b, c] = vs.map((v) => v.p);
      const point = same(a, b) && same(a, c),
        flat = (b[0] - a[0]) * (c[1] - a[1]) === (b[1] - a[1]) * (c[0] - a[0]);
      if (point) constant++;
      else if (flat) collapsed++;
      const home = one(vs, 'h'),
        flipped = one(vs, 'mirror'),
        pick = wall ? one(vs, 'picked') : null;
      orientation[
        home != null
          ? flipped != null
            ? 'both'
            : 'directOnly'
          : flipped != null
            ? 'mirrorOnly'
            : 'neither'
      ]++;
      const reason =
        home == null
          ? vs.some((v) => !v.h.length)
            ? 'outside'
            : vs.some((v) => v.h.length > 1)
              ? 'ambiguous'
              : 'crossing'
          : wall && (pick == null || !same(anchors[pick], [home]))
            ? 'plate-host disagreement'
            : null;
      if (reason)
        unmatched.push({ user: i, face: f, ids, reason, home, flipped, pick, corners: vs });
      else counts[home]++;
      triangles.push([
        i,
        f,
        ...ids,
        reason ? null : home,
        pick,
        point ? 'point' : flat ? 'line' : 'area',
        flipped,
      ]);
    }
    return { i, slot, classes, role, constant, collapsed, orientation, ...d, vertices: all };
  });
  geometry.forEach((g, i) => {
    if (
      !g.deformed &&
      (owners[i].filter(Number.isInteger).length * 3 !== (g.index ?? g.world).length ||
        g.materials.some((_, k) => !users.some((u) => u.mesh === i && u.group === k)))
    )
      errors.push(`unserved mesh/group ${i}`);
  });
  if (unmatched.length) errors.push(`unresolved triangles ${unmatched.length}`);
  // Face boxes only nominate inspection points. They never grant chart ownership.
  const boxes = [];
  function visit(v, id) {
    if (!v || typeof v !== 'object') return;
    if (v.visibility === 'bake-only') return;
    if (
      Number.isInteger(v.materialSlot) &&
      Array.isArray(v.vertices) &&
      v.vertices.length &&
      v.vertices.every((p) => Array.isArray(p) && p.length === 3)
    ) {
      const bounds = [0, 1, 2].map((k) => {
        const t = v.vertices.map((p) => p[k]);
        return [Math.min(...t), Math.max(...t)];
      });
      boxes.push({ id, slot: v.materialSlot, bounds });
    } else for (const child of Object.values(v)) visit(child, id);
  }
  for (const c of law.classes) visit(c.instances, c.id);
  const groups = new Map(),
    labels = geometry.map(() => new Map());
  for (const [x, y, mesh, face, p, uv] of rays) {
    const u = users[owners[mesh][face]];
    if (!u) continue;
    if (!labels[mesh].has(face)) {
      const g = geometry[mesh],
        verts = [0, 1, 2].map((j) => g.world[g.index?.[3 * face + j] ?? 3 * face + j]);
      const ids =
        u.classes.length === 1
          ? u.classes
          : [
              ...new Set(
                boxes
                  .filter(
                    (b) =>
                      b.slot === u.slot &&
                      verts.every((v) =>
                        b.bounds.every(([lo, hi], k) => v[k] >= lo - 0.01 && v[k] <= hi + 0.01),
                      ),
                  )
                  .map((b) => b.id),
              ),
            ];
      labels[mesh].set(face, ids.length === 1 ? ids[0] : `unassigned:${u.name}`);
    }
    const key = labels[mesh].get(face);
    const at = 4 * (y * lock.size[0] + x),
      rgb = (buf) => [...buf.subarray(at, at + 3)];
    const a = rgb(pixels.a),
      b = rgb(pixels.b),
      hit = !same(rgb(pixels.low), rgb(pixels.high));
    const stock = !same(rgb(pixels['stock-low']), rgb(pixels['stock-high']));
    const served = u.plate ? hit && !stock && same(a, b) : !u.nonChart && stock && !hit;
    const px =
      u.matrix && uv
        ? [0, 1].map(
            (k) => 2048 * (u.matrix[k] * uv[0] + u.matrix[k + 3] * uv[1] + u.matrix[k + 6]),
          )
        : null;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({
      x,
      y,
      mesh,
      face,
      p,
      uv,
      px,
      a,
      b,
      hit,
      stock,
      served,
      changed: !same(a, b),
      ...(pixels.C
        ? {
            c: rgb(pixels.C),
            light: rgb(pixels['C-light']),
            flat: rgb(pixels['C-flat']),
            cHit: !same(rgb(pixels['C-low']), rgb(pixels['C-high'])),
          }
        : {}),
      luma: 54 * a[0] + 183 * a[1] + 19 * a[2],
    });
  }
  const witnesses = Object.fromEntries(
    [...groups].map(([id, all]) => {
      const s = all.filter((a) => a.served).sort((a, b) => a.luma - b.luma);
      const hits = s.filter((a) => a.cHit);
      return [
        id,
        {
          rays: all.length,
          samples: s.length,
          ...(pixels.C
            ? {
                cSamples: hits.length,
                bcChanged: hits.filter((q) => !same(q.b, q.c)).length,
                darkABC: hits[Math.floor(hits.length / 10)] ?? null,
              }
            : {}),
          changed: s.filter((a) => a.changed).length,
          plateSensitive: s.filter((a) => a.hit).length,
          stockSensitive: s.filter((a) => a.stock).length,
          dark: s[Math.floor(s.length / 10)] ?? null,
          middle: s[Math.floor(s.length / 2)] ?? null,
        },
      ];
    }),
  );
  return {
    geometry,
    users,
    triangles,
    unmatched,
    hostSource: layout?.source,
    valid,
    overlaps,
    witnesses,
    hosts: hosts.map((h, i) => ({ ...h, triangles: counts[i] })),
    domainCentres: valid && !miss ? domainCentres(hosts, raw) : null,
  };
}

// This counts centres in the submitted domains, not ownership of guards or permission to discard black texels.
function domainCentres(hosts, raw) {
  const marks = new Int16Array(2048 * 2048),
    states = [...raw];
  hosts.forEach(({ domain: [l, t, r, b] }, i) => {
    for (let y = Math.ceil(t); y <= Math.floor(b); y++) {
      for (let x = Math.ceil(l); x <= Math.floor(r); x++) {
        const p = 2048 * y + x;
        marks[p] = marks[p] ? -1 : i + 1;
      }
    }
  });
  const stats = Array.from({ length: hosts.length + 2 }, () => Array(states.length + 1).fill(0));
  for (let p = 0; p < marks.length; p++) {
    const a = stats[marks[p] + 1];
    a[0]++;
    for (let s = 0; s < states.length; s++) {
      const data = states[s][1],
        k = p * 4;
      if (!(data[k] | data[k + 1] | data[k + 2])) a[s + 1]++;
    }
  }
  return {
    columns: ['centres', ...states.map(([s]) => `zero:${s}`)],
    multiple: stats[0],
    unassigned: stats[1],
    byHost: stats.slice(2),
  };
}
