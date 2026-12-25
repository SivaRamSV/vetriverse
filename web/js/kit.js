// Shared building blocks: batching many shapes into one mesh, colours, small helpers.
// Everything hangs off window.T so the other files can use it.
window.T = window.T || {};
(function (T) {
  const V = (x, y, z) => new BABYLON.Vector3(x, y, z);
  const C = hex => BABYLON.Color3.FromHexString(hex);
  T.V = V; T.C = C;

  // A transform: position, then yaw/pitch/roll in radians, optional scale.
  T.M = (x, y, z, rx = 0, ry = 0, rz = 0, s = null) =>
    BABYLON.Matrix.Compose(s || V(1, 1, 1), BABYLON.Quaternion.RotationYawPitchRoll(ry, rx, rz), V(x, y, z));

  // A repeatable random sequence, so the town is the same every time.
  T.random = seed => { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

  // Many shapes, one mesh with vertex colours: a whole street of houses is one draw call.
  T.Batch = class {
    constructor() { this.pos = []; this.nrm = []; this.col = []; this.idx = []; this.n = 0; }
    add(vd, m, color) {
      vd.transform(m);
      const p = vd.positions, q = vd.normals, k = p.length / 3;
      for (let i = 0; i < p.length; i++) { this.pos.push(p[i]); this.nrm.push(q[i]); }
      for (let i = 0; i < k; i++) this.col.push(color.r, color.g, color.b, 1);
      for (const i of vd.indices) this.idx.push(i + this.n);
      this.n += k;
    }
    raw(positions, normals, colors, indices) {   // already-made geometry, such as road ribbons
      for (let i = 0; i < positions.length; i++) { this.pos.push(positions[i]); this.nrm.push(normals[i]); }
      for (const c of colors) this.col.push(c);
      for (const i of indices) this.idx.push(i + this.n);
      this.n += positions.length / 3;
    }
    build(name, scene, material) {
      const mesh = new BABYLON.Mesh(name, scene);
      if (!this.n) return mesh;
      const vd = new BABYLON.VertexData();
      vd.positions = this.pos; vd.normals = this.nrm; vd.colors = this.col; vd.indices = this.idx;
      vd.applyToMesh(mesh);
      mesh.material = material; mesh.isPickable = false;
      return mesh;
    }
  };

  // Draw into a batch in a building's own space (parent matrix). solid() also makes a physics wall.
  T.drawer = (batch, parent, onSolid) => {
    const at = local => local.multiply(parent);
    return {
      box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
        batch.add(BABYLON.VertexData.CreateBox({ width: w, height: h, depth: d }), at(T.M(x, y, z, rx, ry, rz)), color);
      },
      solid(w, h, d, x, y, z, color) {
        this.box(w, h, d, x, y, z, color);
        if (onSolid) onSolid(w, h, d, at(T.M(x, y, z)));
      },
      cyl(rt, rb, h, x, y, z, color, rx = 0, rz = 0, tess = 12, ry = 0) {
        batch.add(BABYLON.VertexData.CreateCylinder({ height: h, diameterTop: rt * 2, diameterBottom: rb * 2, tessellation: tess }),
          at(T.M(x, y, z, rx, ry, rz)), color);
      },
      ball(r, x, y, z, color, sx = 1, sy = 1, sz = 1, seg = 6) {
        batch.add(BABYLON.VertexData.CreateSphere({ diameter: r * 2, segments: seg }), at(T.M(x, y, z, 0, 0, 0, V(sx, sy, sz))), color);
      },
    };
  };

  T.decompose = m => { const s = V(0, 0, 0), q = new BABYLON.Quaternion(), p = V(0, 0, 0); m.decompose(s, q, p); return { s, q, p }; };
  T.lerpColor = (a, b, t) => BABYLON.Color3.Lerp(a, b, Math.max(0, Math.min(1, t)));

  T.PALETTE = {
    walls: ['#f5e1b8', '#d1ebdb', '#fbcdb3', '#cddbf2', '#f7edcc', '#eec7d1', '#c7e6cc', '#fff3e6', '#e6d6f2', '#fddb94', '#bfe0ea', '#f2c9a0'],
    saree: ['#cc1a4d', '#f28c0d', '#26734d', '#73268c', '#1a59b3', '#d9bf1a', '#b3173a', '#0f7f7a'],
    shirt: ['#f2f2f2', '#8cb3e6', '#e6d999', '#99cca6', '#d98c73', '#59668c', '#ffffff', '#c9b8e8'],
    skin: ['#8c5c3b', '#734a2e', '#5c3b26', '#9e6b45', '#6b4429', '#a87650'],
  };

  // Smooth value noise with several octaves, for hills.
  // generated surface textures (no downloads): a light grain for the land, and asphalt for the roads
  T.surfaceTexture = (scene, kind) => {
    const N = 512, t = new BABYLON.DynamicTexture('surf_' + kind, { width: N, height: N }, scene, true), g = t.getContext(), img = g.createImageData(N, N), d = img.data;
    const rnd = T.random(kind === 'asphalt' ? 71 : 29), blob = new Float32Array(N * N);
    // soft blobs that wrap around the edges, so the texture tiles without seams
    for (let k = 0; k < 140; k++) {
      const cx = rnd() * N, cy = rnd() * N, r = 10 + rnd() * 45, v = (rnd() - 0.5) * 2;
      for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) { const q = 1 - (x * x + y * y) / (r * r); if (q > 0) { const px = ((Math.floor(cx + x) % N) + N) % N, py = ((Math.floor(cy + y) % N) + N) % N; blob[py * N + px] += v * q * q; } }
    }
    for (let i = 0; i < N * N; i++) {
      const fine = rnd(), b = blob[i];
      let v;
      if (kind === 'asphalt') { v = 62 + b * 9 + (fine - 0.5) * 7; if (fine > 0.996) v += 7; }   // tar with light chips of stone
      else v = 234 + b * 14 + (fine - 0.5) * 10;                                                                                // a grain over the land's own colours
      v = Math.max(0, Math.min(255, v));
      const tint = kind === 'asphalt' ? [0.98, 0.99, 1.04] : [1, 1, 0.97];
      d[i * 4] = v * tint[0]; d[i * 4 + 1] = v * tint[1]; d[i * 4 + 2] = Math.min(255, v * tint[2]); d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0); t.update(); t.anisotropicFilteringLevel = 8;
    return t;
  };
  T.noise2 = (seed) => {
    const rnd = T.random(seed), perm = new Uint8Array(512), grad = [];
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 256; i++) { perm[i + 256] = perm[i]; const a = rnd() * Math.PI * 2; grad.push([Math.cos(a), Math.sin(a)]); }
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    const dot = (h, x, y) => { const g = grad[h & 255]; return g[0] * x + g[1] * y; };
    const n = (x, y) => {   // gradient noise, about -0.7..0.7
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
      const a = perm[X] + Y, b = perm[X + 1] + Y;
      const u = fade(xf), v = fade(yf);
      const l1 = dot(perm[a], xf, yf) + u * (dot(perm[b], xf - 1, yf) - dot(perm[a], xf, yf));
      const l2 = dot(perm[a + 1], xf, yf - 1) + u * (dot(perm[b + 1], xf - 1, yf - 1) - dot(perm[a + 1], xf, yf - 1));
      return l1 + v * (l2 - l1);
    };
    return {
      fbm(x, y, oct = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * n(x * f, y * f); f *= 2.03; a *= 0.5; } return s; },
      ridged(x, y, oct = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(n(x * f, y * f) * 1.4)); f *= 2.1; a *= 0.5; } return s; },
    };
  };

  // Goods for the shops. Sizes in metres. A made-up local brand, so no real company's packaging is copied.
  T.PRODUCTS = {
    rice:    { ta: 'பொன்னி அரிசி', en: 'Ponni Arisi', size: '5 kg', w: 0.26, h: 0.36, d: 0.16, bg: ['#fbfaf4', '#e9e4d2'], band: '#1d7a3a', emblem: '#d9a640', ink: '#1d4f2a' },
    dal:     { ta: 'துவரம் பருப்பு', en: 'Thuvaram Paruppu', size: '1 kg', w: 0.18, h: 0.26, d: 0.07, bg: ['#ffe27a', '#f2b81f'], band: '#b3261e', emblem: '#f28c0d', ink: '#5a2a00' },
    sugar:   { ta: 'சர்க்கரை', en: 'Sakkarai', size: '1 kg', w: 0.18, h: 0.26, d: 0.07, bg: ['#ffffff', '#dfe9f7'], band: '#2a5ad9', emblem: '#9fc3ff', ink: '#173a7a' },
    rava:    { ta: 'ரவை', en: 'Bombay Ravai', size: '500 g', w: 0.15, h: 0.22, d: 0.06, bg: ['#ffd29a', '#f29a3a'], band: '#7a2a6a', emblem: '#ffe9c2', ink: '#4a1a00' },
    salt:    { ta: 'உப்பு', en: 'Uppu', size: '1 kg', w: 0.14, h: 0.22, d: 0.06, bg: ['#e8f2ff', '#bcd6f7'], band: '#0f5ab3', emblem: '#ffffff', ink: '#0f3a7a' },
    appalam: { ta: 'அப்பளம்', en: 'Appalam', size: '200 g', w: 0.2, h: 0.2, d: 0.05, bg: ['#fff2d6', '#f2d7a0'], band: '#c8421c', emblem: '#f2c230', ink: '#7a2a0a' },
    tea:     { ta: 'டீ தூள்', en: 'Tea Thool', size: '250 g', w: 0.12, h: 0.18, d: 0.07, bg: ['#d9331f', '#8a1a10'], band: '#f2c230', emblem: '#1d7a3a', ink: '#fff4d6' },
    coffee:  { ta: 'காபி தூள்', en: 'Filter Kaapi', size: '200 g', w: 0.11, h: 0.17, d: 0.07, bg: ['#8a5a3a', '#4a2a16'], band: '#d9a640', emblem: '#f2e6c7', ink: '#fff4e0' },
    sambar:  { ta: 'சாம்பார் பொடி', en: 'Sambar Podi', size: '100 g', w: 0.1, h: 0.15, d: 0.05, bg: ['#ff9a3a', '#d9531f'], band: '#1d7a3a', emblem: '#ffe27a', ink: '#ffffff' },
    chilli:  { ta: 'மிளகாய் தூள்', en: 'Milagai Thool', size: '100 g', w: 0.1, h: 0.15, d: 0.05, bg: ['#e0301e', '#9a1a10'], band: '#2b2118', emblem: '#3a9a3a', ink: '#ffffff' },
    soap:    { ta: 'சோப்', en: 'Vembu Sopu', size: '100 g', w: 0.1, h: 0.07, d: 0.06, bg: ['#7ad97a', '#1d8a3a'], band: '#0f5a2a', emblem: '#ffffff', ink: '#ffffff' },
    biscuit: { ta: 'பிஸ்கட்', en: 'Paal Biscuit', size: '150 g', w: 0.2, h: 0.08, d: 0.06, bg: ['#5aa0ff', '#1d5ad9'], band: '#f2c230', emblem: '#fff4d6', ink: '#ffffff' },
    oil:     { ta: 'கடலை எண்ணெய்', en: 'Kadalai Ennai', size: '1 L', w: 0.09, h: 0.3, d: 0.09, bottle: true, bg: ['#ffe27a', '#e6b81f'], band: '#b3261e', emblem: '#a86a00', ink: '#5a2a00' },
    sunoil:  { ta: 'சூரியகாந்தி எண்ணெய்', en: 'Sunflower Ennai', size: '1 L', w: 0.09, h: 0.3, d: 0.09, bottle: true, bg: ['#fff6b0', '#f2d23a'], band: '#1d7a3a', emblem: '#f28c0d', ink: '#1d4f2a' },
    jaggery: { ta: 'வெல்லம்', en: 'Vellam', size: '500 g', w: 0.16, h: 0.14, d: 0.1, bg: ['#c98a3a', '#8a5a1a'], band: '#2b2118', emblem: '#f2c230', ink: '#fff4e0' },
    milk:    { ta: 'பால்', en: 'Paal', size: '500 ml', w: 0.12, h: 0.18, d: 0.06, bg: ['#ffffff', '#d6e6ff'], band: '#1f5aa8', emblem: '#7ab3ff', ink: '#0f3a7a' },
    curd:    { ta: 'தயிர்', en: 'Thayir', size: '400 g', w: 0.1, h: 0.09, d: 0.1, bottle: true, bg: ['#ffffff', '#e8f2e0'], band: '#1d7a3a', emblem: '#ffffff', ink: '#1d4f2a' },
    butter:  { ta: 'வெண்ணெய்', en: 'Vennai', size: '100 g', w: 0.11, h: 0.05, d: 0.06, bg: ['#ffe27a', '#f2c230'], band: '#1f5aa8', emblem: '#ffffff', ink: '#173a7a' },
    colddrink: { ta: 'கூல் டிரிங்க்', en: 'Orange Soda', size: '600 ml', w: 0.07, h: 0.26, d: 0.07, bottle: true, bg: ['#ff9a3a', '#e0601e'], band: '#ffffff', emblem: '#ffe27a', ink: '#ffffff', brand: 'NILA' },
  };
  // what goes on each shelf level, bottom to top
  T.SHELF_ROWS = [['rice', 'sugar', 'dal'], ['dal', 'rava', 'salt', 'appalam', 'jaggery'], ['tea', 'coffee', 'sambar', 'chilli', 'soap', 'biscuit'], ['oil', 'sunoil', 'biscuit']];
})(window.T);
