// Serialized by Playwright. Keep each entry self-contained. No extra renderer in the measured visit.
export function watch({ files, audit, fault, warm }) {
  // biome-ignore lint/suspicious/noAssignInExpressions: serialized Playwright global attach
  const w = (window.sg142 = {
      token: performance.timeOrigin,
      records: [],
      start: warm ? null : 0,
      heapPeak: null,
      seen: false,
    }),
    byBitmap = new WeakMap();
  const create = window.createImageBitmap.bind(window),
    wrap = (p, k, fn) => {
      const old = p[k];
      p[k] = function (...a) {
        return fn.call(this, old, a);
      };
    };
  let issued = 0;
  let injectUploadError = false;
  window.createImageBitmap = async (...a) => {
    const blob = a[0],
      f = blob instanceof Blob && files.find((x) => x.bytes === blob.size);
    if (f && fault && ++issued === 3 && (await window.reject142())) {
      if (fault !== 'upload') throw Error('142 bitmap rejection');
      injectUploadError = true;
    }
    const b = await create(...a);
    if (!f) return b;
    const rec = {
      path: f.path,
      width: b.width,
      height: b.height,
      at: performance.now(),
      closes: 0,
      deletes: 0,
      uploads: 0,
      opts: a[1],
    };
    if (audit) rec.blob = blob;
    byBitmap.set(b, rec);
    w.records.push(rec);
    return b;
  };
  wrap(ImageBitmap.prototype, 'close', function (fn, a) {
    const b = byBitmap.get(this);
    if (b) {
      b.closes++;
      b.closed = performance.now();
    }
    return fn.apply(this, a);
  });
  const p = WebGL2RenderingContext.prototype;
  if (fault === 'upload') {
    wrap(p, 'getError', function (fn, a) {
      const status = fn.apply(this, a);
      if (
        injectUploadError &&
        status === this.NO_ERROR &&
        w.records.length === 3 &&
        w.records.every((b) => b.uploads === 1 && !b.deletes)
      ) {
        injectUploadError = false;
        w.uploadErrorInjected = true;
        return this.OUT_OF_MEMORY;
      }
      return status;
    });
  }
  for (const k of ['texImage2D', 'texSubImage2D'])
    wrap(p, k, function (fn, a) {
      const b = byBitmap.get(a.at(-1));
      if (b) {
        b.tex = this.getParameter(this.TEXTURE_BINDING_2D);
        b.uploads++;
        b.upload = performance.now();
      }
      return fn.apply(this, a);
    });
  wrap(p, 'deleteTexture', function (fn, a) {
    for (const b of w.records)
      if (a[0] && b.tex === a[0]) {
        b.deletes++;
        b.deleted = performance.now();
      }
    return fn.apply(this, a);
  });
  w.snapshot = () => w.records.map(({ tex, blob, ...rec }) => ({ ...rec, bound: !!tex }));
  const tick = () => {
    const h = document.querySelector('#hud')?.dataset,
      r = window.__lmProbe?.renderer,
      i = r?.info,
      m = performance.memory;
    if (m) w.heapPeak = Math.max(w.heapPeak ?? 0, m.usedJSHeapSize);
    if (h?.room === 'st-george' && h.holdMs === '0' && i?.render.calls && !w.first) {
      let lit = false;
      window.__lmProbe.scene.traverse((o) => {
        if (o.isMesh)
          for (const t of [o.material].flat())
            if (
              t.name === 'wall-marble' &&
              t.lightMap &&
              t.lightMapIntensity > 0 &&
              r.properties.get(t).currentProgram
            )
              lit = true;
      });
      if (lit) {
        w.seen = true;
        if (w.start !== null)
          w.first = {
            ms: performance.now() - w.start,
            calls: i.render.calls,
            tris: i.render.triangles,
            programs: i.programs.length,
            memory: { ...i.memory },
            heap: m?.usedJSHeapSize ?? null,
          };
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
export async function observe({ kind, old, files, states, legacy, table, tape, shot, view, eff }) {
  const ok = (x, s) => {
      if (!x) throw Error(`142: ${s}`);
    },
    w = window.sg142,
    { renderer: r, scene } = window.__lmProbe,
    gl = r.getContext();
  const param = (k) => gl.getParameter(gl[k]),
    props = (x) => r.properties.get(x),
    hash = async (b) =>
      Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), (x) =>
        x.toString(16).padStart(2, '0'),
      ).join('');
  const data = async (path) => {
    const a = await fetch(`/__142/${path}`);
    ok(a.ok, path);
    return new Uint8Array(await a.arrayBuffer());
  };
  const head = {
    first: w.first,
    records: w.snapshot(),
    heapPeak: w.heapPeak,
    gl: [param('VERSION'), param('RENDERER')],
    programs: r.info.programs.length,
  };
  const meshes = [];
  scene.traverse((o) => {
    if (o.isMesh && [o.material].flat().some((m) => m.lightMap)) meshes.push(o);
  });
  const mats = [...new Set(meshes.flatMap((o) => [o.material].flat()))],
    wall = mats.find((m) => m.name === 'wall-marble');
  ok(wall, 'wall mesh');
  const program = (m) => props(m).currentProgram.program,
    uniform = (p, n) => {
      const l = gl.getUniformLocation(p, n);
      if (!l) return null;
      const v = gl.getUniform(p, l);
      return ArrayBuffer.isView(v) ? [...v] : v;
    };
  head.keys = mats.map((m) => [m.name, m.customProgramCacheKey()]);
  head.plate = uniform(program(wall), 'lmPlateA') !== null;
  head.boxBytes = [...new Set(meshes.map((o) => o.geometry))].reduce(
    (n, g) => n + (g.getAttribute('sgBox')?.array.byteLength ?? 0),
    0,
  );
  if (kind === 'negative') return head;
  const labels = new Map(),
    decoded = [];
  if (kind !== 'cost')
    for (const f of files) {
      const b = w.records.find((x) => x.path === f.path);
      ok(
        b?.uploads === 1 &&
          !b.closes &&
          !b.deletes &&
          gl.isTexture(b.tex) &&
          (await hash(await b.blob.arrayBuffer())) === f.sha256,
        `upload ${f.path}`,
      );
      labels.set(b.tex, [old ? 'plate' : 'chart', f.state]);
      if (kind !== 'decode') continue;
      ok(
        b.width === 2048 &&
          b.height === 2048 &&
          b.opts?.colorSpaceConversion === 'none' &&
          b.opts.premultiplyAlpha === 'none',
        'decode contract',
      );
      const saved = param('READ_FRAMEBUFFER_BINDING'),
        fb = gl.createFramebuffer(),
        buf = new Uint8Array(2048 * 2048 * 4),
        ref = await data(`rgb/${f.state}`);
      try {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.tex, 0);
        ok(
          gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
          'read framebuffer',
        );
        gl.readPixels(0, 0, 2048, 2048, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        ok(!gl.getError(), 'readPixels');
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, saved);
        gl.deleteFramebuffer(fb);
      }
      let rgb = 0,
        alpha = 0,
        first = null;
      const actual = new Uint8Array(ref.length);
      for (let p = 0; p < 2048 * 2048; p++) {
        for (let c = 0; c < 3; c++) {
          const i = 3 * p + c;
          actual[i] = buf[4 * p + c];
          if (actual[i] !== ref[i]) {
            rgb++;
            first ??= [p % 2048, p >> 11, c, actual[i], ref[i]];
          }
        }
        if (buf[4 * p + 3] !== 255) alpha++;
      }
      decoded.push({
        state: f.state,
        rgb,
        alpha,
        first,
        sha: await hash(actual),
        expected: f.rgbSha256,
      });
    }
  if (kind === 'decode') return { ...head, decoded };
  let cam = window.__lmProbe.camera;
  if (!cam?.isCamera)
    cam = await new Promise((resolve, reject) => {
      const render = r.render,
        timer = setTimeout(() => {
          r.render = render;
          reject(Error('no live camera'));
        }, 4000);
      r.render = function (s, c) {
        if (s === scene) {
          clearTimeout(timer);
          r.render = render;
          resolve(c);
        }
        // biome-ignore lint/complexity/noArguments: serialized render passthrough
        return render.apply(this, arguments);
      };
    });
  ok(!r.getRenderTarget() && cam.isPerspectiveCamera, 'direct perspective');
  const W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight;
  if (kind === 'cost') {
    const saved = mats.map((m) => [m, m.lightMapIntensity, props(m).uniforms.lmScale]),
      pixel = new Uint8Array(4),
      phases = {},
      camera = cam.clone();
    const original = saved[0][2]?.value;
    ok(
      saved.every(([, , u]) => u && u.value === original),
      'live scale',
    );
    try {
      for (const phase of view === 'day' ? ['rest'] : ['mid', 'fade', 'move']) {
        const samples = [],
          ends = [];
        for (let k = -2; k < 16; k++) {
          const t = Math.max(0, k) / 15,
            a = phase === 'fade' ? 0.96 - 0.42 * t : null;
          for (const [m, x, u] of saved) {
            m.lightMapIntensity = a === null ? x : eff.day * a;
            u.value = a === null ? original : eff.dusk * (1 - a);
          }
          camera.position.x = cam.position.x + (phase === 'move' ? 1.25 * t : 0);
          const start = performance.now();
          // the host contract keeps renderer.info.autoReset false (main.ts); the HUD resets
          // it per RAF — the sweep calls r.render directly, so reset per render here to
          // measure the same per-frame counts the entry observation reads.
          r.info.reset();
          r.render(scene, camera);
          const submit = performance.now();
          gl.readPixels(W >> 1, H >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          const end = performance.now();
          if (k >= 0) samples.push([submit - start, end - start]);
          if (k === 0 || k === 15)
            ends.push([
              camera.position.x,
              ...['lightMapIntensity', 'lmScale', 'modelViewMatrix'].map((n) =>
                uniform(program(wall), n),
              ),
              r.info.render.calls,
              r.info.render.triangles,
              r.info.programs.length,
            ]);
        }
        phases[phase] = { samples, ends };
      }
    } finally {
      for (const [m, x, u] of saved) {
        m.lightMapIntensity = x;
        u.value = original;
      }
    }
    ok(!gl.getError() && !gl.isContextLost(), 'playback');
    return { ...head, phases, heapPeak: w.heapPeak };
  }
  const T = await import(`${location.origin}/__witness/three.module.js`),
    mip = (t) => t.mipmaps?.[0]?.data ?? t.image?.data;
  if (old && !Object.keys(legacy).length) {
    const tag = document.createElement('script');
    tag.type = 'importmap';
    tag.textContent = JSON.stringify({
      imports: { three: '/__witness/three.module.js', 'three/addons/': '/__142/lib/' },
    });
    document.head.append(tag);
    const { KTX2Loader } = await import(`${location.origin}/__142/lib/loaders/KTX2Loader.js`),
      loader = new KTX2Loader().setTranscoderPath('/__142/lib/libs/basis/').detectSupport(r);
    try {
      for (const s of states) {
        const t = await loader.loadAsync(`/__142/ktx/${s}`);
        legacy[await hash(mip(t))] = s;
        t.dispose();
      }
    } finally {
      loader.dispose();
    }
    ok(Object.keys(legacy).length === 3, 'stock identities');
  }
  const names = ['lightMap', 'lmB', 'lmPlateA', 'lmPlateB'];
  for (const m of mats)
    for (const name of names) {
      const t = name === 'lightMap' ? m.lightMap : props(m).uniforms[name]?.value;
      if (!t) continue;
      const h = props(t).__webglTexture;
      if (labels.has(h)) continue;
      const bytes = mip(t);
      ok(h && bytes, `unidentified ${name}`);
      const black = bytes.length === 4 && String([...bytes]) === '0,0,0,255';
      const state = black ? null : legacy[await hash(bytes)];
      ok(black || (old && state), 'unknown stock');
      labels.set(h, [black ? 'black' : 'stock', state]);
    }
  const tex = (a, n) => {
    const t = new T.DataTexture(a, n, n);
    t.minFilter = t.magFilter = T.LinearFilter;
    t.needsUpdate = true;
    r.initTexture(t);
    return props(t).__webglTexture;
  };
  const stage = {};
  for (const s of states) stage[s] = tex(await data(`stage/${s}`), 2048);
  const constants = [0, 255].map((v) => tex(Uint8Array.of(v, v, v, 255), 1));
  const camera = cam.clone();
  if (shot) {
    camera.rotateY(shot * 0.52);
    camera.zoom *= 2;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld(true);
  const raw = {},
    draws = [],
    real = r.renderBufferDirect,
    methods = ['drawElements', 'drawArrays'],
    originals = methods.map((k) => gl[k]),
    buffers = new Set();
  let current, pass;
  r.renderBufferDirect = function (...a) {
    current = a;
    try {
      return real.apply(this, a);
    } finally {
      current = null;
    }
  };
  methods.forEach((k, i) => {
    gl[k] = (...a) => {
      ok(current && !param('DRAW_FRAMEBUFFER_BINDING') && a[0] === gl.TRIANGLES, 'foreign draw');
      const [, , g, m, o, group] = current,
        p = param('CURRENT_PROGRAM'),
        u = (n) => uniform(p, n),
        save = param('ACTIVE_TEXTURE'),
        restore = [],
        samplers = [];
      try {
        for (const name of names) {
          const unit = u(name);
          if (unit === null) continue;
          gl.activeTexture(gl.TEXTURE0 + unit);
          const h = param('TEXTURE_BINDING_2D'),
            label = labels.get(h);
          ok(label && !param('SAMPLER_BINDING'), `unattested ${name}`);
          const [lane, state] = label,
            plate = name.startsWith('lmPlate');
          samplers.push([name, unit, lane, state]);
          if (state && lane !== 'stock')
            for (const [key, value] of [
              ['TEXTURE_MIN_FILTER', gl.LINEAR],
              ['TEXTURE_MAG_FILTER', gl.LINEAR],
              ['TEXTURE_WRAP_S', gl.CLAMP_TO_EDGE],
              ['TEXTURE_WRAP_T', gl.CLAMP_TO_EDGE],
            ])
              ok(gl.getTexParameter(gl.TEXTURE_2D, gl[key]) === value, key);
          const swap =
            pass === 'stage'
              ? !plate && state && stage[state]
              : typeof pass === 'number' &&
                plate === (old && m.name === 'wall-marble') &&
                constants[pass];
          if (swap) {
            restore.push([unit, h]);
            gl.bindTexture(gl.TEXTURE_2D, swap);
            ok(param('TEXTURE_BINDING_2D') === swap, 'swap');
          }
        }
        if (pass === 'base') {
          const mesh = meshes.indexOf(o),
            key = m.customProgramCacheKey();
          ok(mesh >= 0 && m.lightMap.channel === 1 && p === program(m), 'material');
          if (!old) {
            const j = gl.getAttribLocation(p, 'sgBox'),
              get = (n) => gl.getVertexAttrib(j, gl[n]);
            ok(
              j >= 0 &&
                get('VERTEX_ATTRIB_ARRAY_ENABLED') &&
                get('VERTEX_ATTRIB_ARRAY_SIZE') === 4 &&
                get('VERTEX_ATTRIB_ARRAY_TYPE') === gl.UNSIGNED_SHORT &&
                !get('VERTEX_ATTRIB_ARRAY_NORMALIZED'),
              'sgBox binding',
            );
            const b = get('VERTEX_ATTRIB_ARRAY_BUFFER_BINDING');
            if (!buffers.has(b)) {
              const saved = param('ARRAY_BUFFER_BINDING'),
                x = g.getAttribute('sgBox').array,
                y = new Uint16Array(x.length);
              gl.bindBuffer(gl.ARRAY_BUFFER, b);
              gl.getBufferSubData(gl.ARRAY_BUFFER, 0, y);
              gl.bindBuffer(gl.ARRAY_BUFFER, saved);
              ok(
                y.every((v, j) => x[j] === v),
                'sgBox upload',
              );
              buffers.add(b);
            }
          }
          const shape = [
            mesh,
            m.name,
            group?.materialIndex ?? 0,
            k,
            a,
            ...[
              'modelViewMatrix',
              'projectionMatrix',
              'lightMapTransform',
              'envMapIntensity',
              'diffuse',
              'toneMappingExposure',
            ].map(u),
          ];
          draws.push({
            shape,
            key,
            samplers,
            scales: [u('lightMapIntensity'), u('lmScale')],
            cells:
              old && m.name === 'wall-marble'
                ? table.rows.map((_, j) => [u(`lmPlateCell[${j}]`), u(`lmPlateD[${j}]`)])
                : null,
          });
        }
        return originals[i].apply(gl, a);
      } finally {
        for (const [unit, h] of restore) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, h);
        }
        gl.activeTexture(save);
      }
    };
  });
  try {
    for (pass of ['base', 'stage', 0, 1, 'again']) {
      r.clear();
      // the host contract keeps renderer.info.autoReset false (main.ts) and the HUD resets
      // it per RAF; reset per render so the captured lock's calls/triangles describe this
      // pass alone, matching the entry frame's per-frame counts.
      r.info.reset();
      r.render(scene, camera);
      const b = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b);
      ok(!gl.getError(), `frame ${pass}`);
      raw[pass] = b;
    }
  } finally {
    r.renderBufferDirect = real;
    methods.forEach((k, i) => {
      gl[k] = originals[i];
    });
  }
  ok(
    raw.again.every((v, i) => v === raw.base[i]),
    'baseline drift',
  );
  delete raw.again;
  const lock = [
    W,
    H,
    camera.position.toArray(),
    camera.quaternion.toArray(),
    camera.projectionMatrix.elements,
    r.toneMapping,
    r.toneMappingExposure,
    r.outputColorSpace,
    r.info.render.calls,
    r.info.render.triangles,
  ];
  const mode = { value: 0 },
    stream = [],
    geo = new Array(23).fill(0),
    slots = [],
    chunk = T.ShaderChunk.lights_fragment_maps,
    at = chunk.indexOf('vec4 lightMapTexel'),
    lead = chunk.slice(0, at).trimEnd(),
    tail = chunk.slice(chunk.indexOf('#endif', at));
  let face = 0,
    left = 0,
    cursor = 0,
    box;
  const copy = (m) => {
    const c = m.clone();
    c.blending = T.NoBlending;
    c.customProgramCacheKey = () => `142-${m.customProgramCacheKey()}`;
    c.onBeforeCompile = (s) => {
      m.onBeforeCompile(s, r);
      ok(
        at > 0 && s.fragmentShader.includes(lead) && s.fragmentShader.includes(tail),
        'installed light block',
      );
      s.uniforms.pass142 = mode;
      s.vertexShader =
        'in float f142; flat out float face142;\n' +
        s.vertexShader.replace(/void main\s*\(\s*\)\s*\{/, '$& face142=f142;');
      s.fragmentShader =
        'uniform int pass142; flat in float face142;\n' +
        s.fragmentShader
          .replace(lead, `${lead}\n irradiance=vec3(0.0);\n`)
          .replace(
            tail,
            'gl_FragColor=pass142==0?vec4(vLightMapUv*2048.,face142,gl_FragCoord.w):vec4(irradiance,1.); return;\n' +
              tail,
          );
    };
    return c;
  };
  for (const [mi, o] of meshes.entries()) {
    ok(!o.isInstancedMesh && !o.isSkinnedMesh && !o.morphTargetInfluences?.length, 'geometry');
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(),
      uv = g.getAttribute('uv1'),
      b = g.getAttribute('sgBox'),
      ids = new Float32Array(uv.count);
    stream.push(uv.count);
    for (let i = 0; i < uv.count; i++) {
      if (!(i % 3)) {
        if (!left) {
          left = tape.runs[cursor++];
          box = tape.runs.slice(cursor, cursor + 4);
          cursor += 4;
        }
        left--;
        face++;
        const j = g.groups.find((x) => i >= x.start && i < x.start + x.count)?.materialIndex ?? 0,
          slot = `${mi}/${j}/${[o.material].flat()[j].name}`;
        if (!slots.includes(slot)) slots.push(slot);
        geo.push(slots.indexOf(slot), ...box);
      }
      if (!old)
        ok(
          box.every((v, j) => b.array[i * 4 + j] === v),
          'tape',
        );
      stream.push(uv.getX(i), uv.getY(i));
      ids[i] = face;
      const v = new T.Vector3()
          .fromBufferAttribute(g.getAttribute('position'), i)
          .applyMatrix4(o.matrixWorld),
        q = v.clone().project(camera);
      geo.push(
        ...v.toArray(),
        ((1 + q.x) * W) / 2,
        ((1 + q.y) * H) / 2,
        -v.clone().applyMatrix4(camera.matrixWorldInverse).z,
      );
    }
    g.setAttribute('f142', new T.BufferAttribute(ids, 1));
    o.geometry = g;
    o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
  }
  ok(
    !left && cursor === tape.runs.length && gl.getExtension('EXT_color_buffer_float'),
    'float mask/tape',
  );
  const rt = new T.WebGLRenderTarget(W, H, {
    type: T.FloatType,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  });
  const bg = scene.background;
  scene.background = null;
  try {
    r.setRenderTarget(rt);
    r.setClearColor(0, 0);
    for (const name of ['mask', 'light']) {
      mode.value = Number(name === 'light');
      r.clear();
      r.render(scene, camera);
      const b = new Float32Array(W * H * 4).fill(NaN);
      r.readRenderTargetPixels(rt, 0, 0, W, H, b);
      ok(!gl.getError() && b.every(Number.isFinite), name);
      raw[name] = b;
    }
  } finally {
    r.setRenderTarget(null);
    scene.background = bg;
    rt.dispose();
  }
  raw.geo = new Float64Array(geo);
  ok((await hash(new Float32Array(stream))) === tape.signature, 'triangle signature');
  const hashes = {};
  for (const [k, b] of Object.entries(raw)) {
    hashes[k] = await hash(b);
    ok((await fetch(`/__142/out/${k}`, { method: 'POST', body: b })).ok, 'transfer');
  }
  return { ...head, lock, draws, slots, hashes, legacy };
}
