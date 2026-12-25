// Land, hills, sea and sky.
(function (T) {
  const { V, C } = T;

  T.sky = (scene, sunDir) => {
    try {
      const m = new BABYLON.SkyMaterial('skyMat', scene);
      m.backFaceCulling = false; m.useSunPosition = true;
      m.sunPosition = sunDir.scale(-100);
      m.turbidity = 4.5; m.luminance = 1; m.rayleigh = 1.5; m.mieDirectionalG = 0.82; m.mieCoefficient = 0.004;
      const box = BABYLON.MeshBuilder.CreateBox('skybox', { size: 5000 }, scene);
      box.material = m; box.infiniteDistance = true; box.applyFog = false; box.isPickable = false;
    } catch (e) { console.warn('No sky material', e); }
  };

  // The hills: a smooth terrain made from ridged noise. Steep slopes turn to rock, low slopes are forest
  // and grass, and thousands of trees stand on them (one draw call, drawn as copies of one tree).
  T.hills = (scene, town, shadows) => {
    const cfg = town.mountains || {}, seaX = (town.sea || {}).starts_at_x || 178;
    const za = cfg.from_z ?? -150, zb = cfg.to_z ?? -560, peak = cfg.height ?? 260;
    const xa = -900, xb = seaX + 140, nx = 260, nz = 110;
    const noise = T.noise2(town.seed || 1987);
    const height = (x, z) => {
      const t = Math.max(0, Math.min(1, (za - z) / (za - zb)));          // 0 at the foot, 1 at the back
      const rise = t < 0.08 ? t / 0.08 * 0.15 : 0.15 + Math.pow((t - 0.08) / 0.92, 0.85) * 0.85;
      const towardsSea = Math.max(0, Math.min(1, (seaX + 60 - x) / 260));
      const ridge = noise.ridged(x * 0.0042, z * 0.0042, 6);              // sharp ridges like the Ghats
      const roll = noise.fbm(x * 0.012 + 7, z * 0.012, 4);                 // smaller bumps
      return Math.max(0, rise * towardsSea * (peak * Math.pow(ridge, 1.6) * 1.35 + roll * 25));
    };
    const W = nx + 1, H = nz + 1, pos = new Float32Array(W * H * 3), col = new Float32Array(W * H * 4), idx = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = xa + (xb - xa) * i / nx, z = za + (zb - za) * j / nz, k = j * W + i;
      pos[k * 3] = x; pos[k * 3 + 1] = height(x, z); pos[k * 3 + 2] = z;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const nrm = new Float32Array(pos.length);
    BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
    const grass = C('#7a9a4a'), forest = C('#2f5a2c'), deep = C('#23472a'), rock = C('#7d7a70'), mist = C('#8fa3a8');
    const trees = [];
    const rnd = T.random(77);
    for (let k = 0; k < W * H; k++) {
      const y = pos[k * 3 + 1], up = nrm[k * 3 + 1], t = y / peak;
      let c = T.lerpColor(grass, forest, y / 30);
      c = T.lerpColor(c, deep, (y - 40) / 120);
      const steep = Math.max(0, Math.min(1, (0.78 - up) * 4));
      c = T.lerpColor(c, rock, steep * 0.9 + Math.max(0, t - 0.85) * 2);
      c = T.lerpColor(c, mist, (pos[k * 3 + 2] - za) / (zb - za) * -0.0 + Math.max(0, (za - pos[k * 3 + 2] - 250) / 400) * 0.35);
      col[k * 4] = c.r; col[k * 4 + 1] = c.g; col[k * 4 + 2] = c.b; col[k * 4 + 3] = 1;
      if (y > 3 && y < peak * 0.75 && steep < 0.5 && rnd() < 0.55 && pos[k * 3 + 2] > za - 320) trees.push([pos[k * 3], y, pos[k * 3 + 2]]);
    }
    const uvs = new Float32Array(W * Hn * 2); for (let k = 0; k < W * Hn; k++) { uvs[k * 2] = pos[k * 3] / 7; uvs[k * 2 + 1] = pos[k * 3 + 2] / 7; }   // for the ground grain
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.normals = nrm; vd.colors = col; vd.indices = idx; vd.uvs = uvs;
    const mesh = new BABYLON.Mesh('hills', scene); vd.applyToMesh(mesh);
    const m = new BABYLON.StandardMaterial('hillsMat', scene); m.specularColor = BABYLON.Color3.Black();
    mesh.material = m; mesh.isPickable = false; mesh.receiveShadows = true; mesh.freezeWorldMatrix();

    // forest: one small tree shape, drawn thousands of times
    const tb = new T.Batch(), td = T.drawer(tb, BABYLON.Matrix.Identity());
    td.cyl(0.25, 0.4, 3, 0, 1.5, 0, C('#5a4632'), 0, 0, 5);
    td.ball(2.6, 0, 4.8, 0, C('#2f6b33'), 1, 1.15, 1, 4);
    td.ball(1.9, 0.9, 6.2, 0.4, C('#3a7a3a'), 1, 1, 1, 4);
    const tree = tb.build('hillTree', scene, new BABYLON.StandardMaterial('treeMat', scene));
    tree.material.specularColor = BABYLON.Color3.Black();
    const mats = [];
    for (const [x, y, z] of trees.slice(0, 9000)) {
      const s = 0.7 + rnd() * 0.9;
      mats.push(T.M(x + (rnd() - 0.5) * 3, y - 0.5, z + (rnd() - 0.5) * 3, 0, rnd() * 6.28, 0, V(s, s * (0.9 + rnd() * 0.4), s)));
    }
    tree.thinInstanceAdd(mats);
    tree.isPickable = false;
  };

  // The island: one round piece of land in the sea. The village in the middle is flat; the coast drops to a beach
  // (wide sand on the beach side, a thin strip elsewhere); a mountain rises on one side with three flat levels
  // (houses low down, something in the middle, a viewpoint at the top). Coconut palms along the shore, forest on
  // the mountain. Returns height(x, z) so other things can stand on it.
  T.island = (scene, town, shadows) => {
    const I = town.island, [cx, cz] = I.center, R = I.radius, Mt = I.mountain, [mx, mz] = Mt.at;
    const noise = T.noise2(town.seed || 1987), rnd = T.random(303);
    const bx = I.beach[0], bz = I.beach[1], bl = Math.hypot(bx, bz);
    const coast = (x, z) => { const a = Math.atan2(z - cz, x - cx); return R * (1 + 0.07 * noise.fbm(Math.cos(a) * 1.7 + 11, Math.sin(a) * 1.7, 3) - 0.035); };
    const beachness = (x, z) => { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1; return Math.max(0, ((dx * bx + dz * bz) / (d * bl) - 0.35) / 0.65); };
    const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
    const levels = Mt.levels;
    const mountain = (x, z) => {
      const d = Math.hypot((x - mx) / 1.55, (z - mz) * 1.05) / Mt.radius;
      if (d >= 1) return 0;
      const d2 = Math.hypot(x - (mx + Mt.radius * 0.55), z - (mz + Mt.radius * 0.25)) / (Mt.radius * 0.5);   // a second, lower peak
      const body = Math.pow(1 - d, 1.6), second = d2 < 1 ? Math.pow(1 - d2, 1.8) * 0.65 : 0;
      const ridges = 0.55 + 0.75 * noise.ridged(x * 0.009 + 3, z * 0.009, 5);                              // ridges and valleys running down
      let h = Mt.height * Math.max(body, second) * ridges;
      // three flat levels on the side that faces the village
      const facing = Math.max(0, ((cz - mz) * (z - mz) + (cx - mx) * (x - mx)) / (Math.hypot(cx - mx, cz - mz) * Math.hypot(x - mx, z - mz) + 1e-6));
      for (const L of levels) { const w = (L === levels[0] ? 13 : 7) + L * 0.08; if (Math.abs(h - L) < w) h = L + (h - L) * (1 - smooth(facing * 1.4) * 0.92); }
      return h;
    };
    const ML = I.mainland, road = ML ? ML.pass_road : null;
    // how far a point is from the ghat road, and how high the road is there
    const nearRoad = (x, z) => {
      let best = 1e9, along = 0, acc = 0;
      for (let i = 0; i + 1 < road.length; i++) {
        const [ax, az] = road[i], [bx2, bz2] = road[i + 1], vx = bx2 - ax, vz = bz2 - az, L2 = vx * vx + vz * vz, L = Math.sqrt(L2);
        const u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)), dx = x - (ax + vx * u), dz = z - (az + vz * u), dd = dx * dx + dz * dz;
        if (dd < best) { best = dd; along = acc + u * L; }
        acc += L;
      }
      return [Math.sqrt(best), along];
    };
    let roadProfile = null;   // the road's height along its length: follows the hills, smoothed (filled in below)
    const roadY = along => { const i = Math.max(0, Math.min(roadProfile.length - 1, along / 4)), a = Math.floor(i), b2 = Math.min(roadProfile.length - 1, a + 1); return roadProfile[a] + (roadProfile[b2] - roadProfile[a]) * (i - a); };
    const mainland = (z, x = cx) => ML ? smooth((cz - ML.north_of - z + smooth((cx - 60 - x) / 420) * 70) / 140) : 0;    // 0 in the village, 1 well to the north (sooner on the west)
    // where the sea stops: on the beach side the land runs on, past the village, right up to the hills
    const landward = (z, x = cx) => ML ? Math.max(mainland(z, x), smooth((cz + 40 - z) / 160) * smooth((x - cx - 90) / 120)) : 0;
    // on the beach side the coast doesn't curve round: it carries on as a long straight shore, land behind it
    const leftShore = (x, z) => {
      if (!ML) return [0, 0];
      // a tip: two shores meet at a point in front of the village and run back on both sides,
      // with bends and coves so it never looks like a drawn circle
      const ax = Math.abs(x - cx - 10), shoreZ = cz + 250 - (Math.sqrt(ax * ax + 4900) - 70) * 0.36
        + (noise.fbm(x * 0.006 + 5, 3.3, 3) - 0.5) * 40 + (noise.fbm(x * 0.025, 7.7, 2) - 0.5) * 14;
      return [1, shoreZ - z];
    };
    const nearLine = (line, x, z) => {   // distance to a polyline, and how far along it
      let best = 1e9, along = 0, acc = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, az] = line[i], [bx2, bz2] = line[i + 1], vx = bx2 - ax, vz = bz2 - az, L2 = vx * vx + vz * vz, L = Math.sqrt(L2);
        const u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)), dx = x - (ax + vx * u), dz = z - (az + vz * u), dd = dx * dx + dz * dz;
        if (dd < best) { best = dd; along = acc + u * L; }
        acc += L;
      }
      return [Math.sqrt(best), along];
    };
    // samples exactly every 4 m along the whole line (carrying over between segments), so sample() lines up with the distance along it
    const walkLine = (line, f) => { const out = []; let carry = 0; for (let i = 0; i + 1 < line.length; i++) { const [ax, az] = line[i], [bx2, bz2] = line[i + 1], L = Math.hypot(bx2 - ax, bz2 - az); let t = carry; for (; t < L; t += 4) out.push(f(ax + (bx2 - ax) * t / L, az + (bz2 - az) * t / L)); carry = t - L; } return out; };
    const sample = (prof, along) => { const i = Math.max(0, Math.min(prof.length - 1, along / 4)), a = Math.floor(i), b2 = Math.min(prof.length - 1, a + 1); return prof[a] + (prof[b2] - prof[a]) * (i - a); };
    // the paddy shelf: a flat step partway up the hills, in the back corner on the beach side
    const meander = (line, amp = 1, taper = false) => {   // bends and wiggles along the drawn course
      if (!line) return null;
      const out = []; let acc = 0, total = 0;
      for (let i = 0; i + 1 < line.length; i++) total += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, az] = line[i], [bx2, bz2] = line[i + 1], L = Math.hypot(bx2 - ax, bz2 - az), nx2 = -(bz2 - az) / L, nz2 = (bx2 - ax) / L;
        for (let t = 0; t < L; t += 6, acc += 6) { const w = (14 * Math.sin(acc / 55 + amp * 7) + 6 * Math.sin(acc / 19 + 1.3)) * amp * (taper ? smooth(acc / 40) * smooth((total - acc) / 40) : 1); out.push([ax + (bx2 - ax) * t / L + nx2 * w, az + (bz2 - az) * t / L + nz2 * w]); }
      }
      out.push(line[line.length - 1]);
      return out;
    };
    const PDS = I.paddies || (I.paddy ? [I.paddy] : []), PD = PDS[0], RV = meander(I.river), PP = I.paddy_path, DAM = I.dam;
    const box = (line, pad) => { if (!line) return () => false; const xs = line.map(p => p[0]), zs = line.map(p => p[1]), a0 = Math.min(...xs) - pad, a1 = Math.max(...xs) + pad, b0 = Math.min(...zs) - pad, b1 = Math.max(...zs) + pad; return (x, z) => x > a0 && x < a1 && z > b0 && z < b1; };
    const snap = (p) => RV.reduce((b, q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(b[0] - p[0], b[1] - p[1]) ? q : b, RV[0]);
    const RIVERS = RV ? [{ line: RV, w0: 2.2, w1: 4.8, grow: 0.003 }] : [];
    for (const B of (RV && I.branches) || []) {   // streams join the river from the hills; near the sea it splits into channels
      const L = B.line.map(p => p.slice());
      if (B.kind === 'trib') L[L.length - 1] = snap(L[L.length - 1]); else L[0] = snap(L[0]);
      RIVERS.push({ line: meander(L, 0.55, true), w0: B.kind === 'trib' ? 1.2 : 2.8, w1: B.kind === 'trib' ? 2.6 : 3.4, grow: 0.01 });
    }
    for (const Rv of RIVERS) Rv.near = box(Rv.line, 40);
    const nearRV = box(RV, 30), nearPP = box(PP, 15);   // quick skip for the far-away ground
    const shelfOf = (S, x, z) => {
      const dx = (x - S.at[0]) / S.size[0], dz = (z - S.at[1]) / S.size[1], a = Math.atan2(dz, dx);
      const rim = 1 + 0.6 * (noise.fbm(Math.cos(a) * 1.4 + S.at[0] * 0.013, Math.sin(a) * 1.4 + S.at[1] * 0.013, 3) - 0.5);
      return 1 - smooth((Math.hypot(dx, dz) / rim - 0.8) / 0.28);
    };
    // terraces: three steps, each about 2.2 m lower, with wavy edges that follow the hill
    const terraceY = (S, x, z) => { const t = (z - S.at[1] + 7 * Math.sin(x / 23 + S.at[0])) / (S.size[1] * 0.7); return S.height - Math.max(0, Math.min(2, Math.floor(t + 1.5))) * 2.2; };
    const shelf = (x, z) => Math.max(0, ...PDS.map(S => shelfOf(S, x, z)));
    const hillsBehind = (x, z) => {                                   // the mainland's hills, getting higher further back
      // much bigger to the left (west): the start of the big hills, closer and taller there
      const west = smooth((cx - 60 - x) / 420);
      const back = Math.max(0, cz - ML.north_of - z + west * 70);
      const rise = smooth(back / (340 - west * 80)), far = 1 - 0.45 * smooth((back - 480) / 320);
      const peaks = 0.25 + 1.05 * Math.pow(noise.ridged(x * 0.0042 + 9, z * 0.0048, 5), 1.4);
      return rise * far * 150 * (1 + west * 1.2) * peaks + noise.fbm(x * 0.02, z * 0.02, 3) * 6;
    };
    // the land as nature made it; the road then sits on a narrow ledge cut into it, so it follows the hills
    // instead of slicing a gap through them
    const natural = (x, z) => {
      const h0 = islandHeight(x, z);
      if (!ML) return h0;
      const m = mainland(z, x);
      let h = h0;
      if (m > 0) h = h0 * (1 - m) + Math.max(h0, hillsBehind(x, z), 0) * m;
      const lw = landward(z, x);
      if (lw > 0) h = Math.max(h, (1 - lw) * h0 + lw * 0);   // no sea there: flat land up to the hills
      const [ext, dz] = leftShore(x, z);
      if (ext > 0) {   // the shore: flat land, a short sandy slope, then the sea; the old round coast is cut away
        const land = dz > 30 ? 0 : dz > 0 ? -1.7 * (1 - dz / 30) : -1.7 - 6 * smooth(-dz / 60);
        h = dz > 0 ? Math.max(h, land) : Math.min(h, land);
      }
      for (const S of PDS) { const sp = shelfOf(S, x, z); if (sp > 0) h = h * (1 - sp) + terraceY(S, x, z) * sp; }   // the paddy shelf: cut into the hill behind, a bank in front
      return h;
    };
    let height = (x, z) => {
      const h = natural(x, z);
      if (!road) return h;
      const [dr, along] = nearRoad(x, z);
      if (dr >= 16 || along < 40) return h;
      const y = roadY(along), k = smooth((dr - 5) / 11);
      return y * (1 - k) + h * k;   // a ledge about 10 m wide, blending back into the hillside
    };
    const heightRoad = height;
    height = (x, z) => {
      let h = heightRoad(x, z);
      if (eastProfile && nearEP(x, z)) { const [de, al] = nearLine(EP, x, z); if (de < 16) { const y = sample(eastProfile, al), k = smooth((de - 5) / 11); h = y * (1 - k) + h * k; } }
      if (pathProfile && nearPP(x, z)) { const [dp, al] = nearLine(PP, x, z); if (dp < 9) { const y = sample(pathProfile, al), k = smooth((dp - 2.5) / 6.5); h = y * (1 - k) + h * k; } }
      if (dam) { const e = inLake(x, z); if (e < 1.3) { const k = smooth((e - 0.85) / 0.45); h = Math.min(h, (dam.level - 4) * (1 - k) + h * k); } }   // the lake bed
      for (const Rv of RIVERS) if (Rv.prof && Rv.near(x, z)) { const [dv, al] = nearLine(Rv.line, x, z); if (dv < 36) { const bed = sample(Rv.prof, al) - 0.9, k = smooth((dv - 7) / 28); h = Math.min(h, bed * (1 - k) + h * k); } }
      if (I.bridge) {   // earth banks at both ends of the bridge, level with the road, so you roll straight onto the deck
        const [ax, az] = I.bridge.from, [bx2, bz2] = I.bridge.to, vx = bx2 - ax, vz = bz2 - az, L2 = vx * vx + vz * vz, t = ((x - ax) * vx + (z - az) * vz) / L2;
        const side = Math.abs(((x - ax) * vz - (z - az) * vx) / Math.sqrt(L2));
        if (side < I.bridge.width / 2 + 4 && ((t > -0.4 && t < 0.18) || (t > 0.82 && t < 1.4))) h = Math.max(h, 0);
      }
      return h;
    };
    const islandHeight = (x, z) => {
      const d = Math.hypot(x - cx, z - cz), c = coast(x, z), b = beachness(x, z);
      const shore = 18 + b * 40;                                    // how wide the slope down to the water is
      let h = d < c - shore ? 0 : d < c ? -1.7 * smooth((d - (c - shore)) / shore) : -1.7 - 6 * smooth((d - c) / 60);
      h += mountain(x, z) * Math.max(1 - smooth((d - c + 25) / 30), ML ? landward(z, x) : 0);
      if (d < c - shore - 10) h += Math.max(0, noise.fbm(x * 0.02, z * 0.02, 3) - 0.55) * 3 * smooth((d - 170) / 60);   // gentle bumps away from the bazaar
      return h;
    };
    if (road) {   // walk the road once, read the ground under it, and smooth that into a drivable climb
      const raw = [];
      for (let i = 0; i + 1 < road.length; i++) {
        const [ax, az] = road[i], [bx2, bz2] = road[i + 1], L = Math.hypot(bx2 - ax, bz2 - az);
        for (let t = 0; t < L; t += 4) raw.push(Math.max(0, natural(ax + (bx2 - ax) * t / L, az + (bz2 - az) * t / L)));
      }
      roadProfile = raw.map((_, i) => { let sum = 0, n = 0; for (let k = -6; k <= 6; k++) { const v = raw[i + k]; if (v !== undefined) { sum += v; n++; } } return sum / n; });
    }
    let pathProfile = null, riverProfile = null, eastProfile = null;
    const EP = ML ? ML.east_pass : null, nearEP = box(EP, 20);   // the second road out: over the river bridge and up into the hills on the beach side
    if (EP) { const raw = walkLine(EP, (x, z) => Math.max(0, natural(x, z))); eastProfile = raw.map((_, i) => { let sm = 0, n = 0; for (let k = -6; k <= 6; k++) { const v = raw[i + k]; if (v !== undefined) { sm += v; n++; } } return sm / n; }); }
    if (PP) { const n = walkLine(PP, () => 0).length; const top = PD ? terraceY(PD, ...PP[PP.length - 1]) : 0; pathProfile = Array.from({ length: n }, (_, i) => top * Math.pow(i / Math.max(1, n - 1), 1.6)); }   // a raised path that climbs steadily up to the shelf
    for (const Rv of RIVERS) { let low = 1e9; Rv.nat = walkLine(Rv.line, (x, z) => natural(x, z)); const sm = Rv.nat.map((_, i) => { let a = 0, c = 0; for (let k = -8; k <= 8; k++) { const v = Rv.nat[i + k]; if (v !== undefined) { a += v; c++; } } return a / c; }); Rv.prof = sm.map(v => (low = Math.max(-0.95, Math.min(low, v - 0.6)))); }
    if (RV) riverProfile = RIVERS[0].prof;
    let dam = null;
    if (DAM && riverProfile) {
      const pts = walkLine(RV, (x, z) => [x, z]); let bi = 0;
      pts.forEach(([, z], i) => { if (Math.abs(z - DAM.at_z) < Math.abs(pts[bi][1] - DAM.at_z)) bi = i; });
      const [x, z] = pts[bi], [qx, qz] = pts[Math.max(0, bi - 3)], base = riverProfile[bi];
      dam = { x, z, base, level: base + DAM.height - 2, ang: Math.atan2(qx - x, qz - z), lx: x + (qx - x) * 4, lz: z + (qz - z) * 4 };
      let rimLow = 1e9;
      for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, px = dam.lx + Math.cos(a) * 42 * 1.35, pz = dam.lz + Math.sin(a) * 55 * 1.35; if (Math.hypot(px - x, pz - z) > 20) rimLow = Math.min(rimLow, natural(px, pz)); }
      dam.level = Math.max(base + 3, Math.min(dam.level, rimLow - 1.5));   // the lake lies upstream
    }
    const inLake = (x, z) => dam ? Math.hypot((x - dam.lx) / 42, (z - dam.lz) / 55) : 9;
    // the land: around the village, and much further north where the mainland goes on into the hills
    const ext = R + 160, xw = ML ? 760 : ext, x0 = cx - xw, xEnd = cx + (ML ? 1300 : ext), z0 = cz - (ML ? 1250 : ext), zEnd = cz + ext, step = ML ? 4.6 : 3.6;
    const nx = Math.round((xEnd - x0) / step), nz = Math.round((zEnd - z0) / step), W = nx + 1, Hn = nz + 1;
    const pos = new Float32Array(W * Hn * 3), col = new Float32Array(W * Hn * 4), idx = [];
    for (let j = 0; j < Hn; j++) for (let i = 0; i < W; i++) {
      const x = x0 + i * step, z = z0 + j * step, k = j * W + i;
      pos[k * 3] = x; pos[k * 3 + 1] = height(x, z) - 0.12; pos[k * 3 + 2] = z;
    }
    // (z grows with j here, so the triangles go the other way round from the old hills, or they'd face down and vanish)
    const parts = [], TILE = 45;   // laid out in square pieces, so the ones behind you aren't drawn
    for (let tj = 0; tj < nz; tj += TILE) for (let ti = 0; ti < nx; ti += TILE) {
      const from = idx.length;
      for (let j = tj; j < Math.min(nz, tj + TILE); j++) for (let i = ti; i < Math.min(nx, ti + TILE); i++) { const a = j * W + i, b2 = a + 1, c2 = a + W, d2 = c2 + 1; idx.push(a, b2, c2, b2, d2, c2); }
      parts.push([from, idx.length - from]);
    }
    const nrm = new Float32Array(pos.length); BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
    const grass = C('#8aa85a'), lush = C('#5f8f3f'), forest = C('#2f5a2c'), rock = C('#8a857a'), sand = C('#ead7a6'), wet = C('#c9b383'), seabed = C('#3d7f86');
    const trees = [], palms = [];
    for (let k = 0; k < W * Hn; k++) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], up = nrm[k * 3 + 1];
      const d = Math.hypot(x - cx, z - cz), c = coast(x, z), b = beachness(x, z);
      let col3 = T.lerpColor(grass, lush, noise.fbm(x * 0.01, z * 0.01, 2));
      if (y > 2) col3 = T.lerpColor(col3, forest, (y - 2) / 25);
      const steep = Math.max(0, Math.min(1, (0.62 - up) * 3));
      col3 = T.lerpColor(col3, rock, steep * 0.75 + Math.max(0, (y - 260) / 80));
      const paddy = steep < 0.35 && PDS.some(S => shelfOf(S, x, z) > 0.85 && Math.abs(y - terraceY(S, x, z)) < 0.9);
      if (paddy) {   // paddy fields: plots split by bunds, a few freshly flooded
        const fx = Math.floor(x / 11), fz = Math.floor(z / 8), hsh = Math.abs(Math.sin(fx * 12.9898 + fz * 78.233) * 43758.5453) % 1;
        const bund = (x / 11 - fx) < 0.09 || (z / 8 - fz) < 0.12;
        col3 = bund ? C('#8f8a5a') : hsh < 0.22 ? C('#7fa6a0') : T.lerpColor(C('#7cc243'), C('#a8cf4a'), hsh);
      }
      const onMt = mountain(x, z) > 2;
      if (!paddy && onMt) for (const L of levels) if (Math.abs(y - L) < 1.2 && steep < 0.3) col3 = T.lerpColor(col3, C('#a7b86a'), 0.6);   // the other levels: cleared ground
      const sandBand = 12 + b * 45;
      const mland = landward(z, x);
      if (!ML && d > c - sandBand && y < 1.5 && mland < 0.5) col3 = T.lerpColor(col3, sand, Math.min(1, (d - (c - sandBand)) / 8));
      const [sext, sdz] = leftShore(x, z), onShore = sext > 0.5 && sdz > -6 && sdz < 24 && y < 1.6;
      if (onShore) col3 = T.lerpColor(col3, sand, Math.min(1, (24 - sdz) / 6));
      if (y < -1.1) col3 = T.lerpColor(T.lerpColor(wet, seabed, Math.min(1, (-1.1 - y) / 3)), C('#0b3548'), Math.min(1, Math.max(0, (-2.5 - y) / 4)));
      col[k * 4] = col3.r; col[k * 4 + 1] = col3.g; col[k * 4 + 2] = col3.b; col[k * 4 + 3] = 1;
      const clear = paddy || (dam && inLake(x, z) < 1.2) || (PP && nearPP(x, z) && nearLine(PP, x, z)[0] < 6) || RIVERS.some(Rv => Rv.near(x, z) && nearLine(Rv.line, x, z)[0] < 9);
      if (!clear && y > 3 && steep < 0.6 && rnd() < (y > 40 ? 0.22 : 0.5) && !(onMt && levels.some(L => Math.abs(y - L) < 3))) trees.push([x, y, z]);
      if (sext > 0.5 && sdz > 14 && sdz < 50 && y > -0.5 && y < 2 && rnd() < 0.2) palms.push([x, y, z]);   // coconut palms all along both shores
      else if (!ML && mland < 0.3 && y > -0.5 && y < 1.2 && d > c - sandBand - 25 && d < c - 8 && rnd() < 0.12 + b * 0.25) palms.push([x, y, z]);
      else if (y > -0.2 && d < c - 40 && d > 175 && rnd() < 0.012) palms.push([x, y, z]);
    }
    const uvs = new Float32Array(W * Hn * 2); for (let k = 0; k < W * Hn; k++) { uvs[k * 2] = pos[k * 3] / 7; uvs[k * 2 + 1] = pos[k * 3 + 2] / 7; }   // for the ground grain
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.normals = nrm; vd.colors = col; vd.indices = idx; vd.uvs = uvs;
    const mesh = new BABYLON.Mesh('island', scene); vd.applyToMesh(mesh);
    mesh.releaseSubMeshes(); for (const [from, n] of parts) new BABYLON.SubMesh(0, 0, W * Hn, from, n, mesh);
    const m = new BABYLON.StandardMaterial('islandMat', scene); m.specularColor = BABYLON.Color3.Black(); m.diffuseTexture = T.surfaceTexture(scene, 'ground');   // a fine grain over the colours, so grass and sand aren't flat paint
    mesh.material = m; mesh.isPickable = false; mesh.receiveShadows = true; mesh.freezeWorldMatrix();
    // forest trees and coconut palms: one shape each, drawn many times
    const groves = [];
    T.updateForest = eye => { for (const c of groves) if (c.near && c.far) { const close = Math.hypot(c.mid.x - eye.x, c.mid.y - eye.y, c.mid.z - eye.z) < 210; if (c.near.isEnabled() !== close) { c.near.setEnabled(close); c.far.setEnabled(!close); } } };
    const plant = (name, draw, list, max, sMin, sMax, drawFar) => {
      const shape = (n, dr, mat) => { const tb = new T.Batch(); dr(T.drawer(tb, BABYLON.Matrix.Identity()), tb); const s = tb.build(n, scene, mat); s.isPickable = false; return s; };
      const mm = new BABYLON.StandardMaterial(name + 'Mat', scene); mm.specularColor = BABYLON.Color3.Black();
      const cells = new Map();   // the trees by 150 m squares: only the squares in view are drawn, and far ones in a simple shape
      const pickN = list.length <= max ? list : list.filter(() => rnd() < max / list.length);
      for (const [x, y, z] of pickN) { const s = sMin + rnd() * (sMax - sMin); const at = T.M(x + (rnd() - 0.5) * 3, y - 0.3, z + (rnd() - 0.5) * 3, 0, rnd() * 6.28, (rnd() - 0.5) * 0.15, V(s, s, s)), key = Math.floor(x / 150) + ',' + Math.floor(z / 150); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(at); }
      const near = T.light && drawFar ? null : shape(name, draw, mm), far = drawFar ? shape(name + 'Far', drawFar, mm) : null;
      const lay = (src, mats, n) => { const m = src.clone(src.name + n, null, true); m.makeGeometryUnique(); m.thinInstanceAdd(mats); m.thinInstanceRefreshBoundingInfo(true); m.isPickable = false; m.freezeWorldMatrix(); return m; };
      let n = 0;
      for (const mats of cells.values()) {
        const mid = mats.reduce((a, m) => a.addInPlace(m.getTranslation()), V(0, 0, 0)).scale(1 / mats.length);
        groves.push({ mid, near: near && lay(near, mats, n), far: far && lay(far, T.light ? mats.filter((_, i) => i % 2 === 0) : mats, n) }); n++;
      }
      if (near) near.setEnabled(false); if (far) far.setEnabled(false);
    };
    plant('forestTree', td => { td.cyl(0.25, 0.4, 3, 0, 1.5, 0, C('#5a4632'), 0, 0, 5); td.ball(2.6, 0, 4.8, 0, C('#2f6b33'), 1, 1.15, 1, 4); td.ball(1.9, 0.9, 6.2, 0.4, C('#3a7a3a'), 1, 1, 1, 4); }, trees, 11000, 0.9, 2.2, (td, tb) => {
      const blob = (r, x, y, z, color) => tb.add(BABYLON.VertexData.CreateIcoSphere({ radius: r, radiusY: r * 1.15, subdivisions: 1, flat: false }), T.M(x, y, z), color);
      blob(T.light ? 3.4 : 2.75, 0, 4.7, 0, C('#2f6b33')); if (!T.light) blob(2.0, 0.9, 6.3, 0.4, C('#3a7a3a'));
    });
    plant('islandPalm', td => {
      td.cyl(0.16, 0.24, 7, 0, 3.5, 0, C('#8a6f4a'), 0.08, 0, 6);
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; td.box(0.5, 0.06, 3.2, Math.cos(a) * 1.3, 7.0, Math.sin(a) * 1.3, C(k % 2 ? '#3f7f2f' : '#4f8f37'), 0.35, a); }
      td.ball(0.4, 0, 6.9, 0, C('#6b5a2a'), 1, 1, 1, 4);
    }, palms, 3000, 0.8, 1.25);
    const wm = new BABYLON.StandardMaterial('riverMat', scene); wm.disableLighting = true; wm.emissiveColor = C('#2f6f86');   // a steady water colour, close to the sea's, never washed out by the sun
    RIVERS.forEach((Rv, n) => {   // the water: the river, its streams and its channels to the sea
      const all = walkLine(Rv.line, (x, z) => [x, z]), last = Rv.nat.findIndex(v => v < -1.3), pts = last > 0 ? all.slice(0, last + 1) : all, L = [], Rr = [];
      if (pts.length < 2) return;
      pts.forEach(([x, z], i) => {
        const [px, pz] = pts[Math.max(0, i - 1)], [qx, qz] = pts[Math.min(pts.length - 1, i + 1)];
        let tx = qx - px, tz = qz - pz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const y = Rv.prof[i] + 0.45 - n * 0.01, w = Rv.w0 + Math.min(Rv.w1 - Rv.w0, i * Rv.grow * 4);
        L.push(V(x - tz * w, y, z + tx * w)); Rr.push(V(x + tz * w, y, z - tx * w));
      });
      const rib = BABYLON.MeshBuilder.CreateRibbon('river' + n, { pathArray: [L, Rr], sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      rib.material = wm; rib.isPickable = false;
    });
    if (dam) {   // a concrete dam across the valley, and the lake behind it (like Pechiparai, up in these hills)
      const db = new T.Batch(), dd = T.drawer(db, T.M(dam.x, 0, dam.z, 0, dam.ang, 0));
      dd.box(DAM.width, DAM.height + 10, 7, 0, dam.base + (DAM.height - 10) / 2, 0, C('#b8b3a6'));
      dd.box(DAM.width, 1, 8, 0, dam.base + DAM.height + 0.5, 0, C('#cfcabd'));
      for (let k = -2; k <= 2; k++) dd.box(4, DAM.height - 3, 0.4, k * 9, dam.base + DAM.height / 2, -3.7, C('#8c8a84'));   // sluice gates
      const dm = new BABYLON.StandardMaterial('damMat', scene); dm.specularColor = BABYLON.Color3.Black();
      db.build('dam', scene, dm).isPickable = false;
      const lake = BABYLON.MeshBuilder.CreateDisc('damLake', { radius: 1, tessellation: 48 }, scene);
      lake.rotation.x = Math.PI / 2; lake.rotation.y = dam.ang; lake.scaling = V(42 * 1.15, 55 * 1.15, 1); lake.position = V(dam.lx, dam.level, dam.lz);
      const lm2 = new BABYLON.StandardMaterial('damLakeMat', scene); lm2.disableLighting = true; lm2.emissiveColor = C('#2f6f86');
      lake.material = lm2; lake.isPickable = false;
    }
    if (I.bridge) {   // the bridge where the road crosses the river: it rises in a gentle hump over the water
      const Bd = I.bridge, [ax, az] = Bd.from, [bx2, bz2] = Bd.to, len = Math.hypot(bx2 - ax, bz2 - az), ang = Math.atan2(bx2 - ax, bz2 - az), w = Bd.width, n = 14;
      const bb = new T.Batch(), bd = T.drawer(bb, T.M(ax, 0, az, 0, ang, 0));
      const yAt = t => 0.05 + Bd.rise * Math.sin(Math.PI * t);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, y0 = yAt(t0), y1 = yAt(t1), zm = (t0 + t1) / 2 * len, seg = Math.hypot(len / n, y1 - y0) + 0.05, tilt = -Math.atan2(y1 - y0, len / n);
        bd.box(w, 0.45, seg, 0, (y0 + y1) / 2 - 0.2, zm, C('#9a958b'), tilt);                 // the deck
        bd.box(w - 1.6, 0.05, seg, 0, (y0 + y1) / 2 + 0.04, zm, C('#4a4a50'), tilt);     // tarmac on top
        for (const s2 of [-1, 1]) bd.box(0.3, 0.8, seg, s2 * (w / 2 - 0.15), (y0 + y1) / 2 + 0.4, zm, C('#ece8de'), tilt);   // white parapets
      }
      for (const t of [0.3, 0.5, 0.7]) { const y = yAt(t); bd.box(w - 1.5, y + 2, 1.4, 0, (y - 2) / 2, t * len, C('#8c8a84')); }   // piers down into the riverbed
      const bm = new BABYLON.StandardMaterial('bridgeMat', scene); bm.specularColor = BABYLON.Color3.Black();
      const br = bb.build('bridge', scene, bm); br.isPickable = false; br.receiveShadows = true;
    }
    if (PP) {   // the dirt path from the village up to the paddy
      const pts = walkLine(PP, (x, z) => [x, z]), L = [], Rr = [];
      pts.forEach(([x, z], i) => {
        const [px, pz] = pts[Math.max(0, i - 1)], [qx, qz] = pts[Math.min(pts.length - 1, i + 1)];
        let tx = qx - px, tz = qz - pz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const y = height(x, z) + 0.12;
        L.push(V(x - tz * 1.8, y, z + tx * 1.8)); Rr.push(V(x + tz * 1.8, y, z - tx * 1.8));
      });
      const rib = BABYLON.MeshBuilder.CreateRibbon('paddyPath', { pathArray: [L, Rr], sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      const pm = new BABYLON.StandardMaterial('paddyPathMat', scene); pm.diffuseColor = C('#5e452c'); pm.specularColor = BABYLON.Color3.Black();
      rib.material = pm; rib.isPickable = false; rib.receiveShadows = true;
    }
    const drawGhat = (road, nm) => {   // a ghat road: asphalt on the ground, from the village gate up through the pass
      const pts = [];
      for (let i = 0; i + 1 < road.length; i++) {
        const [ax, az] = road[i], [bx2, bz2] = road[i + 1], L = Math.hypot(bx2 - ax, bz2 - az), n2 = Math.ceil(L / 4);
        for (let k = 0; k < n2; k++) pts.push([ax + (bx2 - ax) * k / n2, az + (bz2 - az) * k / n2]);
      }
      pts.push(road[road.length - 1]);
      const left = [], right = [], a1 = [], a2 = []; let along = 0;
      pts.forEach(([x, z], i) => {
        const [px, pz] = pts[Math.max(0, i - 1)], [qx, qz] = pts[Math.min(pts.length - 1, i + 1)];
        let tx = qx - px, tz = qz - pz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        if (i) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
        const y = Math.max(0, height(x, z)) + (along < 17 ? 0.012 : along < 45 ? 0.035 : 0.08), nxr = -tz, nzr = tx;   // just under the village road where they overlap (the first 16 m), so there's no slab on top of it
        left.push(V(x + nxr * 3.6, y, z + nzr * 3.6)); right.push(V(x - nxr * 3.6, y, z - nzr * 3.6));
        if (along >= 16) a1.push(V(x + nxr * 0.08, y + 0.03, z + nzr * 0.08)); if (along >= 16) a2.push(V(x - nxr * 0.08, y + 0.03, z - nzr * 0.08));
      });
      const ribbon = BABYLON.MeshBuilder.CreateRibbon(nm, { pathArray: [left, right], sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      const rp = ribbon.getVerticesData(BABYLON.VertexBuffer.PositionKind), ru = []; for (let k = 0; k < rp.length; k += 3) ru.push(rp[k] / 8, rp[k + 2] / 8);
      ribbon.setVerticesData(BABYLON.VertexBuffer.UVKind, ru);   // the same tarmac as the village streets
      const rm = new BABYLON.StandardMaterial(nm + 'Mat', scene); rm.diffuseTexture = T.surfaceTexture(scene, 'asphalt'); rm.specularColor = C('#111111');
      ribbon.material = rm; ribbon.receiveShadows = true; ribbon.isPickable = false;
      const line = BABYLON.MeshBuilder.CreateRibbon(nm + 'Line', { pathArray: [a1, a2], sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      const lm = new BABYLON.StandardMaterial(nm + 'LineMat', scene); lm.diffuseColor = C('#f2f2e6'); lm.emissiveColor = C('#555550');
      line.material = lm; line.isPickable = false;
    };
    if (road) drawGhat(road, 'ghatRoad');
    if (EP) drawGhat(EP, 'eastRoad');
    return { height, mesh, center: V(cx, 0, cz), radius: R, mountain: V(mx, 0, mz) };
  };

  // The sea: a gently moving surface, glossy, with shallower green-blue near the beach.
  T.sea = (scene, town, engine, reflect = []) => {
    const I = town.island;
    if (T.light) {   // phones: still water, no reflections (they draw the whole island again, twice)
      const s = (I.radius + 160) * 2 + 6000, sea = BABYLON.MeshBuilder.CreateGround('sea', { width: s, height: s, subdivisions: 1 }, scene), m = new BABYLON.StandardMaterial('seaMat', scene);
      sea.position = V(I.center[0], -1.05, I.center[1]); m.disableLighting = true; m.emissiveColor = C('#1d6480');
      sea.material = m; sea.isPickable = false; sea.freezeWorldMatrix(); return sea;
    }
    if (I && BABYLON.WaterMaterial) {
      try {
        const size = (I.radius + 160) * 2 + 6000;
        const sea = BABYLON.MeshBuilder.CreateGround('sea', { width: size, height: size, subdivisions: 64 }, scene);
        sea.position = V(I.center[0], -1.05, I.center[1]);
        const floor = BABYLON.MeshBuilder.CreateGround('seaFloor', { width: size, height: size }, scene); floor.position = V(I.center[0], -9, I.center[1]);
        const fm = new BABYLON.StandardMaterial('seaFloorMat', scene); fm.diffuseColor = C('#0b3548'); fm.specularColor = BABYLON.Color3.Black(); floor.material = fm; floor.isPickable = false;
        const w = new BABYLON.WaterMaterial('water', scene, new BABYLON.Vector2(512, 512));
        w.bumpTexture = new BABYLON.Texture('https://assets.babylonjs.com/textures/waterbump.png', scene);
        w.bumpTexture.uScale = w.bumpTexture.vScale = 60;
        w.windForce = -6; w.waveHeight = 0.05; w.bumpHeight = 0.35; w.waveLength = 0.08; w.waveSpeed = 40;
        w.windDirection = new BABYLON.Vector2(1, 0.6);
        w.waterColor = new BABYLON.Color3(0.05, 0.32, 0.42); w.waterColor2 = new BABYLON.Color3(0.1, 0.45, 0.5);
        w.colorBlendFactor = 0.35; w.colorBlendFactor2 = 0.2; w.specularColor = new BABYLON.Color3(0.9, 0.95, 1); w.specularPower = 220;
        for (const m of reflect) if (m) w.addToRenderList(m);
        w.addToRenderList(scene.getMeshByName('seaFloor'));
        sea.material = w; sea.isPickable = false;
        return sea;
      } catch (e) { console.warn('Water shader failed, simple sea instead', e); }
    }
    return T.simpleSea(scene, town, engine);
  };

  // Green energy and the phone tower: a row of windmills (kaatadi) along the west coast, a small solar farm,
  // and a mobile tower on the hill. The windmill blades turn.
  T.energy = (scene, town, island, shadows) => {
    if (!island) return;
    const I = town.island, [cx, cz] = I.center, R = I.radius, Mt = I.mountain, H = island.height;
    const white = C('#eef0f2'), grey = C('#9aa0a6'), dark = C('#2a2f36');
    const b = new T.Batch(), d = T.drawer(b, BABYLON.Matrix.Identity()), rotors = [];
    // windmills: a wind farm on the foothills to the right, where the wind comes through the gap in the Ghats (like Muppandal)
    const rb = new T.Batch(), rd = T.drawer(rb, BABYLON.Matrix.Identity());
    rd.ball(0.75, 0, 0, 0, white, 1, 1, 1.4, 6);
    for (let j = 0; j < 3; j++) { const t = j * Math.PI * 2 / 3; rd.box(0.9, 15, 0.25, Math.sin(t) * 7.6, Math.cos(t) * 7.6, 0, white, 0, 0, -t); }
    const rotor0 = rb.build('windRotor', scene, town._mat || null);
    const wr = T.random(911);
    for (let k = 0; k < 18; k++) {
      const row = Math.floor(k / 6), x = cx - 330 - (k % 6) * 48 - row * 22 + (wr() - 0.5) * 14, z = cz - 50 - row * 60 + (wr() - 0.5) * 14, y = Math.max(0, H(x, z));
      d.cyl(0.9, 1.6, 34, x, y + 17, z, white, 0, 0, 10);
      d.box(1.6, 1.6, 4.2, x, y + 34.5, z, white);
      const rotor = k === 0 ? rotor0 : rotor0.createInstance('windRotor' + k);
      const node = new BABYLON.TransformNode('windmill', scene);
      node.position = V(x, y + 34.5, z); node.rotation.y = Math.PI * 0.95; rotor.parent = node; rotor.position.z = 2.4;   // all facing the sea breeze, like a real farm
      rotor.rotation.z = wr() * 6.28;
      rotors.push({ rotor, speed: 0.8 + wr() * 0.4 });
    }
    // the solar farm: rows of panels tilted to the sun, with a little fence
    const sx = cx - 150, sz = cz + 105;
    for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) {
      const x = sx + c * 4.2, z = sz + r * 5.5, y = Math.max(0, H(x, z));
      d.box(0.12, 1.2, 0.12, x, y + 0.6, z, grey);
      d.box(3.8, 0.08, 2.4, x, y + 1.25, z, C('#1d3a6e'), -0.35, 0, 0);
      d.box(3.8, 0.02, 0.05, x, y + 1.3, z - 0.6, C('#7fa3d9'), -0.35, 0, 0);
    }
    for (const [w, dd, x, z] of [[42, 0.1, sx + 16.8, sz - 3.5], [42, 0.1, sx + 16.8, sz + 31], [0.1, 34.5, sx - 4, sz + 13.75], [0.1, 34.5, sx + 37.6, sz + 13.75]])
      d.box(w, 1.6, dd, x, Math.max(0, H(x, z)) + 0.8, z, grey);
    // the mobile tower on the hill: a red-and-white lattice mast with dish antennas
    const tx = Mt.at[0] + Mt.radius * 0.55, tz = Mt.at[1] + Mt.radius * 0.25, ty = H(tx, tz);
    for (let k = 0; k < 10; k++) {
      const y0 = ty + k * 3.6, w = 3.2 - k * 0.25, col = k % 2 ? C('#d9331f') : white;
      for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) d.box(0.18, 3.6, 0.18, tx + ox * w / 2, y0 + 1.8, tz + oz * w / 2, col);
      for (const [ox, oz, rot] of [[0, -1, 0], [0, 1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]]) d.box(w, 0.12, 0.12, tx + ox * w / 2, y0 + 3.5, tz + oz * w / 2, col, 0, rot, 0);
    }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; d.box(0.3, 2.2, 0.6, tx + Math.cos(a) * 1.1, ty + 34, tz + Math.sin(a) * 1.1, white, 0, a, 0); }
    d.cyl(0.05, 0.05, 4, tx, ty + 38, tz, dark);
    const mat = new BABYLON.StandardMaterial('energyMat', scene); mat.specularColor = new BABYLON.Color3(0.2, 0.2, 0.2);
    const mesh = b.build('energy', scene, mat); mesh.isPickable = false; mesh.receiveShadows = true; shadows.addShadowCaster(mesh);
    for (const r of rotors) { if (!(r.rotor instanceof BABYLON.InstancedMesh)) r.rotor.material = mat; r.rotor.isPickable = false; shadows.addShadowCaster(r.rotor); }
    const blink = BABYLON.MeshBuilder.CreateSphere('towerLight', { diameter: 0.6, segments: 6 }, scene);
    const bm = new BABYLON.StandardMaterial('towerLightMat', scene); bm.emissiveColor = C('#ff2a2a'); bm.disableLighting = true;
    blink.material = bm; blink.position = V(tx, ty + 40.2, tz); blink.isPickable = false;
    let t = 0;
    scene.onBeforeRenderObservable.add(() => {
      const dt = scene.getEngine().getDeltaTime() / 1000; t += dt;
      for (const r of rotors) r.rotor.rotation.z += dt * r.speed;
      blink.isVisible = (t % 1.6) < 0.8;
    });
  };

  // The simple sea: a gently moving surface, glossy (for older computers, or if the water shader fails).
  T.simpleSea = (scene, town, engine) => {
    const I = town.island, size = I ? (I.radius + 160) * 2 + 2400 : 2000;
    const sea = BABYLON.MeshBuilder.CreateGround('sea', { width: size, height: size, subdivisions: 110, updatable: true }, scene);
    sea.position = I ? V(I.center[0], -1.05, I.center[1]) : V(((town.sea || {}).starts_at_x || 178) + 700, -0.2, 0);
    const m = new BABYLON.StandardMaterial('seaMat', scene);
    m.diffuseColor = C('#1a6a86'); m.specularColor = C('#e0f2f8'); m.specularPower = 128; m.emissiveColor = C('#062430');
    m.alpha = 0.96;
    sea.material = m; sea.isPickable = false;
    const base = sea.getVerticesData(BABYLON.VertexBuffer.PositionKind).slice();
    let t = 0, frame = 0;
    scene.onBeforeRenderObservable.add(() => {
      t += engine.getDeltaTime() / 1000;
      if (frame++ % 3) return;
      const p = base.slice();
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i], z = p[i + 2];
        p[i + 1] = Math.sin(x * 0.07 + t * 1.1) * 0.28 + Math.sin(z * 0.09 + x * 0.02 + t * 0.7) * 0.22 + Math.sin((x + z) * 0.21 + t * 2.1) * 0.06;
      }
      sea.updateVerticesData(BABYLON.VertexBuffer.PositionKind, p);
      sea.createNormals(false);
    });
  };
})(window.T);
