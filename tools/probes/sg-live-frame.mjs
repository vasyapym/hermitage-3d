// Both functions travel separately through Playwright; neither closes over Node state.
export function tagChartSources() {
  const original = Map.prototype.set,
    tags = new WeakMap(),
    bitmaps = new WeakMap();
  Map.prototype.set = function (key, value) {
    const state = key === 'day' || key === 'dusk' || key === 'nightChandeliers';
    if (state && value instanceof ImageBitmap) bitmaps.set(value, key);
    if (
      (state || (typeof key === 'string' && key.startsWith('lm/'))) &&
      value?.isTexture &&
      value.source
    ) {
      const match = /^lm\/(day|dusk|night)\.ktx2$/.exec(key);
      if (match)
        tags.set(value.source, ['stock', match[1] === 'night' ? 'nightChandeliers' : match[1]]);
      if (state && bitmaps.get(value.image) === key) tags.set(value.source, ['plate', key]);
      const prior = tags.get(value.source);
      if (state && prior && prior[1] !== key) tags.set(value.source, ['state-skew', key]);
    }
    return original.call(this, key, value);
  };
  window.__sgTakeSources = () => {
    Map.prototype.set = original;
    return tags;
  };
}

export async function liveFrame({ files, miss, spec }) {
  const { renderer: r, scene } = window.__lmProbe,
    gl = r.getContext();
  const tags = window.__sgTakeSources(),
    T = await import('/__witness/three.module.js');
  const check = (v, why) => {
    if (!v) throw new Error(`live: ${why}`);
  };
  const api = spec && (await import('/__sg/reader.mjs')),
    stage = new Map(),
    quads = [];
  if (spec) check(r.sg138, 'build with VITE_SG138=1');
  let chart;
  const gpu = {},
    readback = {},
    meshes = [],
    programs = [];
  const hash = async (a) =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
  const target = gl.TEXTURE_2D,
    binding = () => gl.getParameter(gl.TEXTURE_BINDING_2D);
  const bind = (t) => gl.bindTexture(target, t);
  function upload(name, bytes, size) {
    const t = spec && size === 2048 ? new r.sg138.DataTexture(bytes, size, size) : null;
    if (t) {
      t.minFilter = t.magFilter = T.LinearFilter;
      t.channel = 1;
      t.needsUpdate = true;
      stage.set(name, t);
      tags.set(t.source, ['chart', name]);
      r.initTexture(t);
    }
    const old = binding(),
      fb = gl.createFramebuffer(),
      prev = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),
      premul = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    const pixels = new Uint8Array(bytes.length);
    try {
      gpu[name] = t ? r.properties.get(t).__webglTexture : gl.createTexture();
      bind(gpu[name]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (!t) {
        gl.texStorage2D(target, 1, gl.RGBA8, size, size);
        gl.texSubImage2D(target, 0, 0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, gpu[name], 0);
      check(
        gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
        `FBO ${name}`,
      );
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      check(
        gl.getError() === gl.NO_ERROR && pixels.every((v, i) => v === bytes[i]),
        `upload ${name}`,
      );
      return pixels;
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prev);
      gl.deleteFramebuffer(fb);
      bind(old);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
    }
  }
  if (!miss) {
    for (const f of files) {
      const res = await fetch(`/__sg/${f.state}`),
        bytes = new Uint8Array(await res.arrayBuffer());
      check(res.ok && bytes.length === 2048 * 2048 * 4, `transfer ${f.state}`);
      readback[f.state] = await hash(upload(f.state, bytes, 2048));
      check(readback[f.state] === f.rgbaSha256, `stage ${f.state}`);
    }
  }
  upload('low', Uint8Array.of(0, 0, 0, 255), 1);
  upload('high', Uint8Array.of(255, 255, 255, 255), 1);
  const snap = () => r.domElement.toDataURL('image/png').split(',')[1];
  // Borrow the actual next hall camera; the public hook need not export a camera.
  const render = r.render,
    [camera, presented] = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        r.render = render;
        reject(new Error('no live hall draw'));
      }, 15000);
      r.render = function (...call) {
        const [s, c] = call;
        const result = render.apply(this, call);
        if (s === scene && r.getRenderTarget() === null) {
          clearTimeout(timer);
          r.render = render;
          try {
            resolve([c, snap()]);
          } catch (e) {
            reject(e);
          }
        }
        return result;
      };
    });
  // the orchestrator's integration repair: only effectively visible meshes census —
  // the scene also holds the other halls' (invisible) objects, which never draw.
  const effVisible = (o) => {
    for (let n = o; n; n = n.parent) if (!n.visible) return false;
    return true;
  };
  scene.traverse((o) => {
    if (o.isMesh && effVisible(o)) meshes.push(o);
  });
  const direct = r.renderBufferDirect,
    elements = gl.drawElements,
    arrays = gl.drawArrays;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const params = [
    gl.TEXTURE_MIN_FILTER,
    gl.TEXTURE_MAG_FILTER,
    gl.TEXTURE_WRAP_S,
    gl.TEXTURE_WRAP_T,
  ];
  let current, pass, draws, swaps;
  function tap(mode, start, count, draw) {
    if (spec && mode === gl.POINTS && current?.m.name === 'sg138-proof' && r.getRenderTarget())
      return draw();
    check(current && mode === gl.TRIANGLES && count % 3 === 0, 'unsupported draw');
    const { m, o, group } = current,
      p = gl.getParameter(gl.CURRENT_PROGRAM),
      props = r.properties.get(m);
    check(
      p && p === props.currentProgram?.program && gl.getProgramParameter(p, gl.LINK_STATUS),
      `program ${m.name}`,
    );
    if (!programs.includes(p)) programs.push(p);
    const get = (k) => {
      const l = gl.getUniformLocation(p, k);
      if (l === null) return null;
      const v = gl.getUniform(p, l);
      return ArrayBuffer.isView(v) ? Array.from(v) : v;
    };
    const c = pass.startsWith('C'),
      mono = pass.startsWith('C-b-'),
      rt = r.getRenderTarget();
    if (c && rt) {
      const old = gl.getParameter(gl.ACTIVE_TEXTURE),
        unit = get('map'),
        t = m.map,
        tag = tags.get(t.source);
      check(
        Number.isInteger(unit) &&
          count === 6 &&
          rt.width === 2048 &&
          rt.height === 2048 &&
          rt.texture.type === T.HalfFloatType,
        'RT quad',
      );
      gl.activeTexture(gl.TEXTURE0 + unit);
      try {
        check(
          binding() &&
            binding() === r.properties.get(t).__webglTexture &&
            (tag ? binding() === gpu[tag[1]] : t.image.width === 1),
          'RT input',
        );
        check(
          get('mapTransform')?.join() === '1,0,0,0,1,0,0,0,1' &&
            gl.isEnabled(gl.BLEND) &&
            gl.getParameter(gl.BLEND_SRC_RGB) === gl.ONE &&
            gl.getParameter(gl.BLEND_DST_RGB) === gl.ONE &&
            gl.getParameter(gl.BLEND_EQUATION_RGB) === gl.FUNC_ADD,
          'RT composition',
        );
        tags.set(rt.texture.source, ['chart', 'preblend']);
        quads.push([tag?.[1] ?? null, ...get('diffuse')]);
      } finally {
        gl.activeTexture(old);
      }
      return draw();
    }
    const d = {
      mesh: meshes.indexOf(o),
      group: group?.materialIndex ?? 0,
      start,
      count,
      name: m.name,
      key: m.customProgramCacheKey(),
      program: programs.indexOf(p),
      model: o.matrixWorld.toArray(),
      modelView: get('modelViewMatrix'),
      projection: get('projectionMatrix'),
      exposure: get('toneMappingExposure'),
      scales: [get('lightMapIntensity'), get('lmScale')],
      matrix: get('lightMapTransform'),
      plate: get('lmPlateUv'),
      samplers: {},
    };
    const active = gl.getParameter(gl.ACTIVE_TEXTURE),
      restore = [];
    try {
      if (get('lightMap') === null) {
        d.nonChart =
          !m.lightMap && m.isMeshBasicMaterial
            ? 'unlit-basic'
            : !m.lightMap && m.emissive?.getHex() && m.emissiveIntensity > 0
              ? 'emissive/no sampler'
              : 'unexplained';
      } else {
        d.channel = m.lightMap.channel;
        const loc = gl.getAttribLocation(p, 'uv1'),
          uv = current.g.getAttribute('uv1');
        check(
          d.channel === 1 &&
            loc >= 0 &&
            uv?.itemSize === 2 &&
            d.matrix?.length === 9 &&
            d.matrix.every(Number.isFinite) &&
            gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_ENABLED) &&
            gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_SIZE) === 2 &&
            !!gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED) === !!uv.normalized,
          `uv1 ${m.name}`,
        );
        const vs = gl
          .getAttachedShaders(p)
          .find((s) => gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER);
        const shader = vs && gl.getShaderSource(vs);
        check(
          /#define\s+LIGHTMAP_UV\s+uv1\b/.test(shader) &&
            /vLightMapUv\s*=\s*\(\s*lightMapTransform\s*\*\s*vec3\s*\(\s*LIGHTMAP_UV\b/.test(
              shader,
            ),
          `UV transform ${m.name}`,
        );
        if (c) {
          const l = gl.getAttribLocation(p, 'sgBox');
          check(
            !d.plate &&
              get('lmPlateA') === null &&
              get('lmPlateB') === null &&
              l >= 0 &&
              gl.getVertexAttrib(l, gl.VERTEX_ATTRIB_ARRAY_ENABLED) &&
              gl.getVertexAttrib(l, gl.VERTEX_ATTRIB_ARRAY_SIZE) === 4 &&
              gl.getVertexAttrib(l, gl.VERTEX_ATTRIB_ARRAY_TYPE) === gl.UNSIGNED_SHORT &&
              !gl.getVertexAttrib(l, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED),
            'flat cell input',
          );
          check(get('sgIso') === (pass === 'C-light' ? 1 : pass === 'C-flat' ? 2 : 0), 'isolation');
          if (mono) {
            check(d.scales[1] === null && get('lmB') === null, 'single chart path');
            d.scales[1] = 0;
          }
        }
        check(d.scales.every(Number.isFinite), `scales: ${m.name}`);
        if (d.plate) {
          d.inv = get('lmPlateInv');
          d.cells = [];
          for (let i = 0; i < 16; i++) {
            const cell = get(`lmPlateCell[${i}]`);
            if (!cell) break;
            d.cells.push([...cell, ...get(`lmPlateD[${i}]`)]);
          }
        }
        for (const [k, lane, j] of [
          ['lightMap', 'stock', 0],
          ['lmB', 'stock', 1],
          ['lmPlateA', 'plate', 0],
          ['lmPlateB', 'plate', 1],
        ]) {
          if (lane === 'plate' && !d.plate) continue;
          if (mono && k === 'lmB') continue;
          const unit = get(k),
            t = k === 'lightMap' ? m.lightMap : props.uniforms[k]?.value;
          check(t && Number.isInteger(unit), `no ${k} on ${m.name}`);
          gl.activeTexture(gl.TEXTURE0 + unit);
          const before = binding(),
            tag = tags.get(t.source);
          check(before && before === r.properties.get(t).__webglTexture, `wrong ${k} on ${m.name}`);
          if (!tag && d.scales[j] === 0 && t.image.width === 1) {
            d.samplers[k] = null;
            continue;
          }
          check(
            tag?.[0] === (c ? 'chart' : lane) &&
              !t.flipY &&
              !t.premultiplyAlpha &&
              [T.NoColorSpace, T.LinearSRGBColorSpace].includes(t.colorSpace),
            `source ${m.name}/${k}`,
          );
          const state = tag[1],
            settings = params.map((q) => gl.getTexParameter(target, q));
          const anisotropy = aniso
            ? gl.getTexParameter(target, aniso.TEXTURE_MAX_ANISOTROPY_EXT)
            : 1;
          check(
            !gl.getParameter(gl.SAMPLER_BINDING) &&
              gl.getTexParameter(target, gl.TEXTURE_BASE_LEVEL) === 0,
            `sampler override ${k}`,
          );
          if (c)
            check(
              (state === 'preblend' ? t.isRenderTargetTexture : before === gpu[state]) &&
                !t.generateMipmaps &&
                anisotropy === 1 &&
                settings.join() ===
                  [gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE].join(),
              `C sampler ${k}`,
            );
          if (lane === 'stock')
            check(
              t.image.width === 2048 &&
                t.image.height === 2048 &&
                ((!t.generateMipmaps && t.mipmaps.length <= 1) ||
                  [gl.LINEAR, gl.NEAREST].includes(settings[0])),
              `size/mip ${k}`,
            );
          else
            check(
              settings.join() ===
                [gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE].join() &&
                !t.generateMipmaps &&
                anisotropy === 1,
              `plate sampler ${k}`,
            );
          d.samplers[k] = {
            state,
            unit,
            settings,
            anisotropy,
            format: t.format,
            colorSpace: t.colorSpace,
            size: [t.image.width, t.image.height],
          };
          const prefix = c
            ? 'C-'
            : lane === 'plate'
              ? ''
              : d.name === 'wall-marble'
                ? 'wall-'
                : 'stock-';
          const name =
            lane === 'stock' && pass === 'B'
              ? state
              : pass === `${prefix}low`
                ? 'low'
                : pass === `${prefix}high`
                  ? 'high'
                  : null;
          if (name) {
            restore.push([unit, before]);
            bind(gpu[name]);
            params.forEach((q, i) => {
              gl.texParameteri(target, q, settings[i]);
            });
            if (aniso) gl.texParameterf(target, aniso.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
            check(gpu[name] && binding() === gpu[name], `exchange ${k}`);
            swaps.push([draws.length, k, name]);
          }
        }
      }
      draws.push(d);
      gl.activeTexture(active);
      return draw();
    } finally {
      for (const [unit, old] of restore.reverse()) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        bind(old);
      }
      gl.activeTexture(active);
    }
  }
  function take(id) {
    const prev = r.info.autoReset === false ? { ...r.info.render } : { calls: 0, triangles: 0 };
    pass = id;
    draws = [];
    swaps = [];
    r.render(scene, camera);
    check(
      !gl.isContextLost() &&
        gl.getError() === gl.NO_ERROR &&
        !gl.getParameter(gl.FRAMEBUFFER_BINDING),
      `GL ${id}`,
    );
    const lock = {
      camera: camera.matrixWorld.toArray(),
      projection: camera.projectionMatrix.toArray(),
      size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      viewport: Array.from(gl.getParameter(gl.VIEWPORT)),
      exposure: r.toneMappingExposure,
      tone: r.toneMapping,
      output: r.outputColorSpace,
      calls: r.info.render.calls - prev.calls,
      triangles: r.info.render.triangles - prev.triangles,
      draws,
    };
    return { lock, swaps, png: snap() };
  }
  let first, second;
  const controls = {};
  try {
    r.renderBufferDirect = function (...call) {
      const [, , g, m, o, group] = call;
      current = { m, o, group, g };
      try {
        return direct.apply(this, call);
      } finally {
        current = null;
      }
    };
    gl.drawElements = (mode, n, type, offset) =>
      tap(mode, offset / current.g.index.array.BYTES_PER_ELEMENT, n, () =>
        elements.call(gl, mode, n, type, offset),
      );
    gl.drawArrays = (mode, start, n) => tap(mode, start, n, () => arrays.call(gl, mode, start, n));
    first = take(miss ? 'M' : 'A');
    check(
      first.png && first.png === presented,
      'instrumented baseline differs from the live hall draw',
    );
    const matched = (id) => {
      const shot = take(id);
      check(JSON.stringify(shot.lock) === JSON.stringify(first.lock), `frame drift ${id}`);
      return shot;
    };
    if (!miss) {
      second = matched('B');
      const want = first.lock.draws.flatMap((d, i) =>
        ['lightMap', 'lmB'].flatMap((k) => (d.samplers[k] ? [[i, k, d.samplers[k].state]] : [])),
      );
      check(want.length && JSON.stringify(second.swaps) === JSON.stringify(want), 'incomplete B');
    }
    for (const lane of miss ? ['wall-'] : ['', 'stock-', 'wall-'])
      for (const level of ['low', 'high']) {
        const key = lane + level,
          shot = matched(key);
        check(shot.swaps.length, `unbound control ${key}`);
        controls[key] = shot.png;
      }
    if (spec) {
      const saved = binding();
      try {
        for (const state of stage.keys()) {
          bind(gpu[state]);
          for (const [i, v] of [
            gl.LINEAR,
            gl.LINEAR,
            gl.CLAMP_TO_EDGE,
            gl.CLAMP_TO_EDGE,
          ].entries()) {
            gl.texParameteri(target, params[i], v);
          }
          if (aniso) gl.texParameterf(target, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 1);
        }
      } finally {
        bind(saved);
      }
      chart = api.captureC(r, T, meshes, first.lock, stage, spec, quads, take, controls);
    }
    check(matched('replay').png === first.png, 'baseline replay');
  } finally {
    r.renderBufferDirect = direct;
    gl.drawElements = elements;
    gl.drawArrays = arrays;
    for (const [name, tex] of Object.entries(gpu)) if (!stage.has(name)) gl.deleteTexture(tex);
    for (const t of stage.values()) t.dispose();
    if (spec) delete r.sg138;
  }
  const geometry = meshes.map((o) => {
    const g = o.geometry,
      a = g.getAttribute('position'),
      uv = g.getAttribute('uv1');
    const deformed = !!(o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences?.length);
    if (deformed) {
      // the orchestrator's integration repair: a deformed/instanced user gets an explicit
      // disposition (draw-level data only), never a fabricated vertex census — the head's
      // own rule for unlit/emissive users, extended.
      return {
        name: o.name,
        materials: [o.material].flat().map((m) => m.name),
        deformed: true,
        index: null,
        world: null,
        uv1: null,
      };
    }
    return {
      name: o.name,
      materials: [o.material].flat().map((m) => m.name),
      index: g.index ? Array.from(g.index.array) : null,
      world: Array.from({ length: a.count }, (_, i) =>
        new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).toArray(),
      ),
      uv1: uv ? Array.from({ length: uv.count }, (_, i) => [uv.getX(i), uv.getY(i)]) : null,
    };
  });
  const [w, h] = first.lock.size,
    rays = [],
    ray = new T.Raycaster();
  ray.layers.mask = camera.layers.mask;
  const forward = camera.getWorldDirection(new T.Vector3());
  if (!miss)
    for (let y = 5; y < h; y += 11)
      for (let x = 5; x < w; x += 11) {
        ray.setFromCamera(new T.Vector2((2 * (x + 0.5)) / w - 1, 1 - (2 * (y + 0.5)) / h), camera);
        const cos = camera.isPerspectiveCamera ? forward.dot(ray.ray.direction) : 1;
        ray.near = camera.near / cos;
        ray.far = camera.far / cos;
        const hit = ray
          .intersectObjects(meshes, false)
          .find((q) =>
            first.lock.draws.some(
              (d) =>
                meshes[d.mesh] === q.object &&
                q.faceIndex * 3 >= d.start &&
                q.faceIndex * 3 < d.start + d.count,
            ),
          );
        if (hit)
          rays.push([
            x,
            y,
            meshes.indexOf(hit.object),
            hit.faceIndex,
            hit.point.toArray(),
            hit.uv1?.toArray() ?? null,
          ]);
      }
  return {
    lock: first.lock,
    a: first.png,
    b: second?.png,
    swaps: second?.swaps,
    chart,
    controls,
    geometry,
    rays,
    readback,
  };
}
