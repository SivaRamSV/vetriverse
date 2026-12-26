// The town, built from town.json: roads as smooth curves, places along them, houses filling the rest.
// The same description file drives the Godot version, so both show the same town.
(function (T) {
  const { V, C, M } = T;
  const FOOT = 2.6;

  T.buildTown = (scene, town, ctx) => {
    const { shadows, addCollider, townMat, sign, nameTag } = ctx;
    const rnd = T.random(town.seed || 1987);
    const pick = a => a[Math.floor(rnd() * a.length)];
    const roads = {};
    const footprints = [];   // [x, z, radius]: ground already taken
    const meshes = [];
    const finish = (batch, name, cast = true) => {
      const m = batch.build(name, scene, townMat);
      m.receiveShadows = true;
      if (cast) m.metadata = { blocksCamera: true };   // the camera moves in front of walls instead of behind them
      if (cast) shadows.addShadowCaster(m);
      m.freezeWorldMatrix();
      meshes.push(m);
      return m;
    };
    const P = a => V(a[0], 0, a[1]);

    // ---------------- roads: Catmull-Rom curves sampled about every metre
    for (const r of town.roads) {
      const ctrl = r.points.map(P), pts = [];
      for (let i = 0; i < ctrl.length - 1; i++) {
        const p0 = ctrl[Math.max(i - 1, 0)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(i + 2, ctrl.length - 1)];
        const n = Math.max(2, Math.floor(BABYLON.Vector3.Distance(p1, p2)));
        for (let k = 0; k < n; k++) pts.push(BABYLON.Vector3.CatmullRom(p0, p1, p2, p3, k / n));
      }
      pts.push(ctrl[ctrl.length - 1]);
      const len = [0];
      for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + BABYLON.Vector3.Distance(pts[i], pts[i - 1]));
      roads[r.id] = { id: r.id, pts, len, width: r.width || 6, name: r.name || '' };
    }
    const road = {
      length: id => { const l = roads[id].len; return l[l.length - 1]; },
      index(id, d) {
        const l = roads[id].len; d = Math.max(0, Math.min(l[l.length - 1], d));
        let lo = 1, hi = l.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid] < d) lo = mid + 1; else hi = mid; }
        return lo;
      },
      point(id, d) {
        const r = roads[id], i = road.index(id, d), seg = Math.max(r.len[i] - r.len[i - 1], 1e-3);
        return BABYLON.Vector3.Lerp(r.pts[i - 1], r.pts[i], Math.max(0, Math.min(1, (d - r.len[i - 1]) / seg)));
      },
      dir(id, d) { const r = roads[id], i = road.index(id, d); return r.pts[i].subtract(r.pts[i - 1]).normalize(); },
      left(id, d) { const t = road.dir(id, d); return V(-t.z, 0, t.x); },     // left-hand side, looking along the road
      nearest(id, p) {
        const r = roads[id]; let best = Infinity, bd = 0;
        r.pts.forEach((q, i) => { const dd = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (dd < best) { best = dd; bd = r.len[i]; } });
        return bd;
      },
      distance(id, p) {
        const r = roads[id]; let best = Infinity;
        for (let i = 0; i < r.pts.length; i += 2) { const q = r.pts[i]; best = Math.min(best, (q.x - p.x) ** 2 + (q.z - p.z) ** 2); }
        return Math.sqrt(best);
      },
      nearOther(id, p, margin) { return Object.keys(roads).some(o => o !== id && road.distance(o, p) < roads[o].width / 2 + margin); },
      onAny(p, margin) { return Object.keys(roads).some(o => road.distance(o, p) < roads[o].width / 2 + FOOT + margin); },
    };
    const free = (x, z, r) => footprints.every(([fx, fz, fr]) => Math.hypot(fx - x, fz - z) >= r + fr);

    // Draw every road: asphalt, centre dashes, kerb, footpath. Footpaths and kerbs stop at junctions.
    const roadBatch = new T.Batch();
    function ribbon(r, a, b, y, colors, every = 1, skipJunctions = false) {
      const pos = [], nrm = [], col = [], idx = [];
      for (let i = 0; i < r.pts.length - 1; i++) {
        const p = r.pts[i], q = r.pts[i + 1];
        const np = leftAt(r, i), nq = leftAt(r, i + 1), c = colors[Math.floor(i / every) % colors.length], base = pos.length / 3;
        if (!c) continue;   // a gap between dashes
        // stop only where this strip itself would run onto another road, so the far side of a junction keeps its kerb
        if (skipJunctions && [p.add(np.scale(a)), p.add(np.scale(b)), q.add(nq.scale(a)), q.add(nq.scale(b))].some(v => road.nearOther(r.id, v, 0.1))) continue;
        for (const v of [p.add(np.scale(a)), p.add(np.scale(b)), q.add(nq.scale(b)), q.add(nq.scale(a))]) { pos.push(v.x, y, v.z); nrm.push(0, 1, 0); col.push(c.r, c.g, c.b, 1); }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
      }
      if (pos.length) roadBatch.raw(pos, nrm, col, idx);
    }
    // the upright face of a kerb, down to the road (without it the kerb floats and the grass shows under it)
    function kerbFace(r, a, top, colors) {
      const pos = [], nrm = [], col = [], idx = [], s = -Math.sign(a);
      for (let i = 0; i < r.pts.length - 1; i++) {
        const np = leftAt(r, i), nq = leftAt(r, i + 1), p = r.pts[i].add(np.scale(a)), q = r.pts[i + 1].add(nq.scale(a)), c = colors[i % colors.length], base = pos.length / 3;
        if (road.nearOther(r.id, p, 0.1) || road.nearOther(r.id, q, 0.1)) continue;
        for (const [v, y] of [[p, 0], [p, top], [q, top], [q, 0]]) { pos.push(v.x, y, v.z); nrm.push(np.x * s, 0, np.z * s); col.push(c.r, c.g, c.b, 1); }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
      }
      if (pos.length) roadBatch.raw(pos, nrm, col, idx);
    }
    const leftAt = (r, i) => { const a = r.pts[Math.max(i - 1, 0)], b = r.pts[Math.min(i + 1, r.pts.length - 1)]; const t = b.subtract(a).normalize(); return V(-t.z, 0, t.x); };
    let tarmacN = 0;
    const tarmacMat = new BABYLON.StandardMaterial('tarmac', scene); tarmacMat.diffuseTexture = T.surfaceTexture(scene, 'asphalt'); tarmacMat.specularColor = C('#111111');
    for (const r of Object.values(roads)) {
      const h = r.width / 2, asphalt = C('#4a4a50');
      {   // the tarmac itself: a textured strip (grain and stone chips), wrapping along the road
        const pos = [], uv = [], idx = [];
        let along = 0;
        for (let i = 0; i < r.pts.length; i++) {
          const p = r.pts[i], n = leftAt(r, i); if (i) along += BABYLON.Vector3.Distance(r.pts[i - 1], p);
          const L = p.add(n.scale(-h)), R = p.add(n.scale(h)); const yy = 0.02 + tarmacN * 0.003, tu = v => [v.x / 8, v.z / 8]; pos.push(L.x, yy, L.z, R.x, yy, R.z); uv.push(...tu(L), ...tu(R));   // each road a hair higher, and one texture laid across the whole town, so crossings show no seam
          if (i) { const b = (i - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b, b + 2, b + 1, b + 1, b + 2, b + 3); }
        }
        const m = new BABYLON.Mesh('tarmac_' + r.id, scene), vd = new BABYLON.VertexData(), nr = [];
        vd.positions = pos; vd.uvs = uv; vd.indices = idx; BABYLON.VertexData.ComputeNormals(pos, idx, nr); for (let k = 1; k < nr.length; k += 3) { nr[k - 1] = 0; nr[k] = 1; nr[k + 1] = 0; } vd.normals = nr; vd.applyToMesh(m);
        m.material = tarmacMat; m.receiveShadows = true; m.isPickable = false; m.freezeWorldMatrix(); tarmacN++;
      }
      ribbon(r, -0.08, 0.08, 0.02 + (tarmacN - 1) * 0.003 + 0.015, [C('#f2f2e6'), null, null], 1, true);   // just above this road's own tarmac
      for (const s of [1, -1]) {
        ribbon(r, s * h, s * (h + 0.18), 0.2, [C('#f7cc1a'), C('#141414')], 1, true);
        kerbFace(r, s * h, 0.2, [C('#f7cc1a'), C('#141414')]);
        ribbon(r, s * (h + 0.18), s * (h + FOOT), 0.14, [C('#a8a39b')], 1, true);
        // footpaths are solid, so you step up onto them
        for (let d = 1; d < road.length(r.id) - 1; d += 2) {
          const p = road.point(r.id, d), o = road.left(r.id, d).scale(s * (h + (FOOT + 0.18) / 2));
          if (road.nearOther(r.id, p.add(o), 1.6)) continue;
          const t = road.dir(r.id, d);
          addCollider(2.1, 0.14, FOOT + 0.18, M(p.x + o.x, 0.07, p.z + o.z, 0, Math.atan2(t.x, t.z) + Math.PI / 2, 0));
        }
      }
    }
    finish(roadBatch, 'roads', false);
    // street lights / poles
    const poles = new T.Batch(), pd = T.drawer(poles, BABYLON.Matrix.Identity());
    for (const r of Object.values(roads)) for (let d = 10; d < road.length(r.id) - 5; d += 24) {
      const p = road.point(r.id, d).add(road.left(r.id, d).scale(r.width / 2 + FOOT - 0.3));
      if (road.nearOther(r.id, p, 2)) continue;
      pd.cyl(0.07, 0.1, 7.5, p.x, 3.75, p.z, C('#bfbfb8'), 0, 0, 6);
      pd.box(0.12, 0.12, 1.4, p.x, 7.3, p.z, C('#8a8a85'));
    }
    finish(poles, 'poles');

    // A building's own space: front at z = 0 facing the road, going back into +z.
    function frameAt(pos, out) {
      const z = out.normalize(), x = BABYLON.Vector3.Cross(BABYLON.Axis.Y, z).normalize(), m = new BABYLON.Matrix();
      BABYLON.Matrix.FromXYZAxesToRef(x, BABYLON.Axis.Y, z, m);
      m.setTranslation(pos);
      return m;
    }
    const local = (f, x, y, z) => BABYLON.Vector3.TransformCoordinates(V(x, y, z), f);
    function placeFrame(p) {
      const r = roads[p.road], w = r.width;
      if (p.at === 'end') { const d = road.length(p.road), t = road.dir(p.road, d); return { f: frameAt(road.point(p.road, d).add(t.scale(4)), t), d }; }
      const d = road.nearest(p.road, P(p.near)), side = p.side === 'right' ? -1 : 1, out = road.left(p.road, d).scale(side);
      return { f: frameAt(road.point(p.road, d).add(out.scale(w / 2 + FOOT + 0.3)), out), d };
    }
    const signAt = (lines, w, h, bg, colors, f, x, y, z, sizes, flip = false) =>
      sign(lines, w, h, bg, colors, M(x, y, z, 0, flip ? Math.PI : 0, 0).multiply(f), sizes);

    function shopShell(d, f, w, deep, upper, signBg, ta, en, taColor, enColor) {
      const wall = C('#fbeec7');
      d.box(w - 0.2, 0.18, deep, 0, 0.09, deep / 2, C('#c7b39e'));
      for (const s of [-1, 1]) d.solid(0.3, 3.3, deep, s * (w / 2 - 0.15), 1.65, deep / 2, wall);
      d.solid(w, 3.3, 0.3, 0, 1.65, deep, wall);
      d.box(w + 0.4, 3.2, deep + 1, 0, 4.9, deep / 2 - 0.4, upper);
      d.box(w + 0.6, 0.5, deep + 1.2, 0, 6.7, deep / 2 - 0.4, upper.scale(0.94));
      for (const k of [-1, 1]) d.box(1.4, 1.3, 0.08, k * w * 0.29, 5.2, -0.93, C('#334d61'));
      d.cyl(0.6, 0.6, 1.2, w * 0.28, 7.55, deep * 0.7, C('#121212'));
      d.box(w - 0.2, 1.35, 0.16, 0, 3.85, -0.98, signBg);
      signAt([ta, en], w - 0.4, 1.2, signBg.toHexString(), [taColor, enColor], f, 0, 3.85, -1.07, [0.36, 0.2]);
    }

    // Town Threads: a modern textile showroom you can walk into. Glass front and glass doors under a glass canopy; inside,
    // wall racks of folded sarees, sarees draped on stands in the windows, a display table, cushioned stools in front of a
    // long counter where sarees are unfolded for customers, and Vetri's tablet on the counter. All plain boxes in one batch,
    // so it costs little on budget phones.
    let glassMat = null;
    function glassPane(f, w, h, x, y, z, rx = 0, ry = 0) {
      if (!glassMat) {
        glassMat = new BABYLON.StandardMaterial('shopGlass', scene);
        glassMat.diffuseColor = C('#e3f1f6'); glassMat.specularColor = C('#ffffff'); glassMat.specularPower = 260;
        glassMat.alpha = 0.09; glassMat.backFaceCulling = false;
      }
      const g = BABYLON.MeshBuilder.CreatePlane('shopGlass', { width: w, height: h }, scene), at = T.decompose(M(x, y, z, rx, ry, 0).multiply(f));
      g.position = at.p; g.rotationQuaternion = at.q; g.material = glassMat; g.isPickable = false; g.freezeWorldMatrix();
      meshes.push(g);
    }
    function threadsShop(f, p) {
      const b = new T.Batch(), d = T.drawer(b, f, addCollider), W = 12, D = 13, z0 = -0.2, H = 3.7;
      const wall = C('#f3ebde'), wood = C('#6e4527'), woodLight = C('#a87a4f'), steel = C('#2b2f36'), gold = C('#d9b24c');
      const brand = C(p.colour || '#8e1b24'), saree = ['#b3173a', '#8e1b24', '#f28c0d', '#26734d', '#73268c', '#1a59b3', '#d9bf1a', '#0f7f7a', '#c2185b', '#e8d9b5', '#5d2e8c', '#2e7d32'];
      let n = 0; const next = () => C(saree[(n++ * 5) % saree.length]);   // 5 and 12 share no factor: every colour, mixed
      const shade = (c, k) => T.lerpColor(c, k > 0 ? BABYLON.Color3.White() : BABYLON.Color3.Black(), Math.abs(k));

      // floor, walls, ceiling
      d.box(W - 0.2, 0.16, D, 0, 0.08, D / 2, C('#efe7da'));                                   // marble
      d.box(2.2, 0.02, D - 3.2, 0, 0.17, (D - 3.2) / 2 + 0.2, brand);                           // a red runner from the door to the counter
      for (const s of [-1, 1]) d.box(0.12, 0.021, D - 3.2, s * 1.04, 0.172, (D - 3.2) / 2 + 0.2, gold);
      d.box(W + 0.4, 0.14, 1.8, 0, 0.07, -1.0, C('#bdb6aa'));                                  // granite step outside
      for (const s of [-1, 1]) { d.solid(0.3, H, D, s * (W / 2 - 0.15), H / 2, D / 2, wall); d.box(0.04, 1.0, D - 0.4, s * (W / 2 - 0.32), 0.5, D / 2, wood); }
      d.solid(W, H, 0.3, 0, H / 2, D, wall);
      d.box(W - 0.4, 0.12, D - 0.2, 0, H, D / 2, C('#fbf8f2'));                               // ceiling
      for (let i = 0; i < 4; i++) for (const x of [-2.6, 0, 2.6]) d.box(1.4, 0.04, 0.5, x, H - 0.07, 1.8 + i * 2.6, C('#fffbea'));   // light panels
      for (const s of [-1, 1]) d.box(0.06, 0.08, D - 0.4, s * (W / 2 - 0.34), H - 0.14, D / 2, gold);                                // gold cove

      // the storey above: dark facade, a band of windows, wooden fins, the sign, a parapet
      d.box(W + 0.4, 3.3, D + 0.6, 0, H + 1.7, D / 2 - 0.2, C('#33373e'));
      d.box(W - 1.2, 1.3, 0.08, 0, H + 2.15, -0.52, C('#24323c'));
      for (let i = 0; i <= 6; i++) d.box(0.1, 1.4, 0.14, -(W - 1.2) / 2 + i * (W - 1.2) / 6, H + 2.15, -0.56, C('#8a6a4a'));
      d.box(W + 0.6, 0.3, D + 0.8, 0, H + 3.45, D / 2 - 0.2, C('#26292e'));
      d.cyl(0.6, 0.6, 1.2, W * 0.3, H + 4.2, D * 0.7, C('#121212'));
      d.box(W - 0.8, 1.0, 0.2, 0, H + 0.75, -0.62, brand);
      d.box(W - 0.7, 0.05, 0.22, 0, H + 0.24, -0.62, gold); d.box(W - 0.7, 0.05, 0.22, 0, H + 1.26, -0.62, gold);
      signAt([p.sign_ta || '', p.sign_en || 'SHOP'], W - 1.2, 0.92, brand.toHexString(), ['#f2d27a', '#ffffff'], f, 0, H + 0.75, -0.73, [0.34, 0.19]);

      // the glass front: slim steel frames, two big windows, glass doors folded open inside, a glass canopy outside
      d.box(W, 0.14, 0.12, 0, H - 0.1, z0, steel); d.box(W, 0.08, 0.12, 0, 0.2, z0, steel);
      for (const x of [-W / 2 + 0.08, -1.35, 1.35, W / 2 - 0.08]) d.box(0.1, H - 0.2, 0.12, x, H / 2, z0, steel);
      const pane = W / 2 - 0.13 - 1.4;
      for (const s of [-1, 1]) {
        glassPane(f, pane, H - 0.3, s * (1.4 + pane / 2), H / 2, z0);
        addCollider(pane, H, 0.12, M(s * (1.4 + pane / 2), H / 2, z0).multiply(f));
        glassPane(f, 1.2, H - 0.5, s * 1.32, (H - 0.5) / 2 + 0.2, z0 + 0.62, 0, Math.PI / 2);   // door, folded open against the window
        d.box(0.03, 0.5, 0.03, s * 1.36, 1.1, z0 + 1.15, C('#d9d9d9'));
      }
      glassPane(f, W + 0.2, 1.8, 0, H + 0.15, -1.1, Math.PI / 2);
      for (const x of [-W / 2 + 0.3, -2, 2, W / 2 - 0.3]) { d.box(0.07, 0.07, 1.9, x, H + 0.1, -1.1, steel); d.box(0.05, 0.8, 0.05, x, H + 0.5, -0.2, steel, 0.9); }

      // a folded saree: the cloth, and the zari border showing at the front
      const folded = (x, y, z, c, alongZ) => {
        if (alongZ) { d.box(0.46, 0.085, 0.86, x, y, z, c); d.box(0.012, 0.03, 0.86, x + Math.sign(-x) * 0.235, y + 0.012, z, gold); }
        else { d.box(0.86, 0.085, 0.46, x, y, z, c); d.box(0.86, 0.03, 0.012, x, y + 0.012, z - 0.235, gold); }
      };
      // wall racks, floor to near the ceiling, each pigeonhole stacked with sarees
      for (const s of [-1, 1]) {
        const x = s * (W / 2 - 0.62), z1 = 1.4, z2 = D - 3.4, cols = 6, cw = (z2 - z1) / cols, rows = [0.25, 0.85, 1.45, 2.05, 2.65];
        d.solid(0.72, 3.15, z2 - z1 + 0.1, x + s * 0.06, 1.6, (z1 + z2) / 2, wood);           // the back of the rack (a wall)
        for (const y of [...rows, 3.2]) d.box(0.74, 0.05, z2 - z1 + 0.1, x - s * 0.02, y, (z1 + z2) / 2, woodLight);
        for (let c = 0; c <= cols; c++) d.box(0.74, 3.0, 0.05, x - s * 0.02, 1.72, z1 + c * cw, woodLight);
        for (const y of rows.slice(0, 5)) for (let c = 0; c < cols; c++) {
          const k = 3 + ((c + y * 10) | 0) % 3;
          for (let j = 0; j < k; j++) folded(x - s * 0.06, y + 0.07 + j * 0.088, z1 + (c + 0.5) * cw, next(), true);
        }
      }
      // behind the counter: a tall cabinet of pattu boxes, and the shop's name lit on the wall
      const backZ = D - 0.55;
      d.box(W - 2.2, 3.1, 0.6, 0, 1.6, backZ, wood);
      for (const y of [0.3, 0.95, 1.6, 2.25]) {
        d.box(W - 2.3, 0.04, 0.6, 0, y, backZ - 0.02, woodLight);
        for (let i = 0; i < 9; i++) folded(-4.0 + i * 1.0, y + 0.07, backZ - 0.1, next(), false), folded(-4.0 + i * 1.0, y + 0.16, backZ - 0.1, next(), false);
      }
      d.box(4.6, 0.55, 0.06, 0, 3.15, backZ - 0.33, brand);

      // the salesmen's long counter, sarees unfolded across it for a customer, and the salesman's tablet
      const cz = D - 2.7;
      d.solid(8.4, 0.92, 0.95, 0, 0.46, cz, wood);
      d.box(8.6, 0.06, 1.1, 0, 0.95, cz, C('#f7f3ec'));
      d.box(8.4, 0.05, 0.02, 0, 0.75, cz - 0.48, gold);
      for (const [x, c] of [[-2.6, '#8e1b24'], [-0.6, '#73268c'], [1.4, '#26734d']]) {
        const cl = C(c);
        d.box(1.25, 0.015, 0.95, x, 0.985, cz, cl);                                           // spread on the counter
        d.box(1.25, 0.62, 0.015, x, 0.68, cz - 0.565, cl);                                    // falling over the front
        d.box(1.25, 0.1, 0.017, x, 0.42, cz - 0.566, gold);                                   // its zari border
        d.box(0.12, 0.015, 0.95, x + 0.56, 0.99, cz, gold);
      }
      d.box(0.12, 0.3, 0.12, 3.3, 1.12, cz, C('#3a3a3a'));
      d.box(0.55, 0.38, 0.04, 3.3, 1.42, cz - 0.02, C('#161616'), -0.3);
      d.box(0.49, 0.32, 0.01, 3.3, 1.42, cz - 0.045, C('#3d6f93'), -0.3);                    // the screen
      {   // an invisible box over the tablet, so a click or tap on it opens the shop's screens (main.js)
        const hit = BABYLON.MeshBuilder.CreateBox('threadsTablet', { width: 0.9, height: 0.8, depth: 0.5 }, scene), at = T.decompose(M(3.3, 1.35, cz).multiply(f));
        hit.position = at.p; hit.rotationQuaternion = at.q; hit.visibility = 0; hit.metadata = { threadsTablet: 'threadsStaff' }; hit.freezeWorldMatrix();
      }
      // Selvi's billing counter, on the right near the doors: where customers pay, with the owner's tablet
      const bx = 3.4, bz = 3.9;
      d.solid(0.8, 0.95, 1.8, bx, 0.475, bz, wood);
      d.box(0.95, 0.05, 1.95, bx, 0.975, bz, C('#2b1d14'));
      d.box(0.02, 0.05, 1.8, bx - 0.41, 0.75, bz, gold);
      d.box(0.42, 0.06, 0.3, bx + 0.12, 1.03, bz + 0.55, C('#f2efe8'));                          // the bill book
      d.box(0.36, 0.1, 0.28, bx + 0.1, 1.05, bz - 0.55, C('#3a3a3a'));                           // the cash drawer
      d.box(0.1, 0.28, 0.1, bx, 1.14, bz, C('#3a3a3a'));
      d.box(0.04, 0.36, 0.52, bx - 0.02, 1.43, bz, C('#161616'), 0, 0, 0.3);
      d.box(0.01, 0.3, 0.46, bx - 0.045, 1.43, bz, C('#bfe3ff'), 0, 0, 0.3);                      // the screen, lit, facing the shop
      for (const [y, w] of [[1.5, 0.36], [1.44, 0.3], [1.38, 0.34]]) d.box(0.012, 0.03, w, bx - 0.05, y, bz, C('#7a2232'), 0, 0, 0.3);   // lines of the owner's view
      {
        const hit = BABYLON.MeshBuilder.CreateBox('threadsOwnerTablet', { width: 0.6, height: 0.8, depth: 0.9 }, scene), at = T.decompose(M(bx, 1.35, bz).multiply(f));
        hit.position = at.p; hit.rotationQuaternion = at.q; hit.visibility = 0; hit.metadata = { threadsTablet: 'threadsOwner' }; hit.freezeWorldMatrix();
      }
      // furniture from real 3D models (models/threads, Poly Haven, CC0), loaded after the town is up (main.js)
      const props = out.threadsProps = [], prop = (file, x, y, z, ry = 0, sc = 1) => props.push({ file, at: M(x, y, z, 0, ry, 0, V(sc, sc, sc)).multiply(f) });
      for (const x of [-3.0, -1.0, 1.0, 3.0]) prop('Ottoman_01', x, 0.16, cz - 1.3);           // customers sit here while sarees are shown
      for (const z of [2.2, 5.2]) for (const x of [-2.4, 2.4]) prop('modern_ceiling_lamp_01', x, H - 1.17, z);
      for (const x of [-2.4, 0, 2.4]) prop('modern_ceiling_lamp_01', x, H - 1.17, cz - 0.2);
      for (const x of [-3.6, 3.6]) prop('brass_diya_lantern', x, H - 1.0, cz, 0, 1.8);         // brass lamps over the counter's ends
      prop('ornate_mirror_01', W / 2 - 0.33, 1.65, cz - 1.0, -Math.PI / 2, 2.4);                // a mirror to see a saree against you
      for (const x of [-2.1, 2.1]) prop('brass_vase_01', x, 0.16, 0.5, 0, 1.4);                 // either side of the doors
      // a display table to the left of the runner (the way to the counter stays clear), sarees fanned out on it
      d.solid(1.2, 0.72, 2.2, -3.0, 0.36, 5.0, wood);
      d.box(1.3, 0.05, 2.3, -3.0, 0.745, 5.0, woodLight);
      for (let i = 0; i < 7; i++) d.box(0.95, 0.02, 0.5, -3.0, 0.78 + i * 0.012, 4.25 + i * 0.25, next(), 0, (i - 3) * 0.18, 0);
      // in each window: a saree pleated and draped on a stand, the way showrooms show them, on a white plinth
      for (const s of [-1, 1]) {
        const x = s * 3.6, z = 0.75, c = next();
        d.box(2.0, 0.16, 1.1, x, 0.25, z, C('#f6f4f0'));
        d.cyl(0.03, 0.03, 2.35, x - 0.75, 1.5, z + 0.25, steel); d.cyl(0.03, 0.03, 2.35, x + 0.75, 1.5, z + 0.25, steel);
        d.box(1.65, 0.04, 0.04, x, 2.66, z + 0.25, steel);
        for (let i = 0; i < 10; i++) {                                                         // the pleats, catching the light
          const px = x - 0.68 + i * 0.152, lit = i % 2 ? -0.18 : 0.06;
          d.box(0.16, 2.2, 0.02, px, 1.55, z + 0.25 + (i % 2 ? 0.035 : -0.035), shade(c, lit), 0, (i % 2 ? 0.45 : -0.45), 0);
          d.box(0.16, 0.2, 0.025, px, 0.55, z + 0.25 + (i % 2 ? 0.035 : -0.035), shade(gold, lit * 0.5), 0, (i % 2 ? 0.45 : -0.45), 0);
        }
        const pc = shade(c, 0.12);                                                             // the pallu, thrown over the rail
        d.box(0.55, 1.5, 0.02, x + s * 0.35, 1.9, z + 0.05, pc, -0.12, 0, s * 0.08);
        for (let k = 0; k < 4; k++) d.box(0.55, 0.05, 0.022, x + s * 0.35, 1.25 + k * 0.12, z + 0.04, gold, -0.12, 0, s * 0.08);
      }
      finish(b, 'townThreads');
      out.people.push({ name: p.keeper || '', at: local(f, bx + 0.95, 0.18, bz), faceTo: local(f, 0, 0, bz), look: 'saree' });   // Selvi, at her billing counter
      out.people.push({ name: 'Kumar', at: local(f, 0.4, 0.18, cz + 0.9), faceTo: local(f, 0.4, 0, 0), look: 'shirt' });   // Kumar, the salesman
      out.threadsPeople = { selvi: local(f, bx + 0.95, 0, bz), kumar: local(f, 0.4, 0, cz + 0.9) };   // press E near them to talk
      out.threads = local(f, 0, 0, -1.6);
      out.threadsIn = BABYLON.Vector3.TransformNormal(V(0, 0, 1), f).normalize();
      out.threadsInside = local(f, 0, 0, D / 2);
      out.threadsSpots = { front: out.threads, racks: local(f, 0, 0, 2.6), counter: local(f, 0.6, 0, cz - 1.5), billing: local(f, 1.4, 0, bz) };   // where the guided tour stands you
      out.threadsFace = { billing: BABYLON.Vector3.TransformNormal(V(1, 0, 0), f).normalize() };   // and which way you face (else into the shop)
      return 9;
    }

    const out = { roads, road, counter: null, people: [], walkPaths: [], meshes, markers: [] };
    const NAMES = { annachi_kadai: 'Annachi Kadai', tea_stall: 'Tea stall', hospital: 'Hospital', temple: 'Temple', bus_stand: 'Bus stand', market: 'Market', school: 'School', church: 'Church' };
    const MARK = { annachi_kadai: '#ffc93c', hospital: '#e0393e', temple: '#f28c1a', bus_stand: '#2f9a5a', market: '#7a3a1a', school: '#3a6ad9', church: '#9a9aa8' };
    const builders = {
      annachi_kadai(f) {
        // The outside of the supermarket. The ground floor (glass front, aisles, counter, people) is built by
        // interior.js in the same place, so you see inside from the street and just walk in.
        const b = new T.Batch(), d = T.drawer(b, f, addCollider), W = 16.6, D = 20.6, top = C('#f5ecd2');
        d.box(W, 0.17, 2.4, 0, 0.085, -1.2, C('#cfc6b4'));                          // tiled step in front
        d.box(W, 3.4, D, 0, 4.4 + 1.7, D / 2 - 0.3, top);                          // the floor above the shop
        d.box(W + 0.3, 0.45, D + 0.3, 0, 8.0, D / 2 - 0.3, C('#e6d9b8'));
        for (const x of [-5.5, -1.8, 1.8, 5.5]) d.box(1.6, 1.3, 0.08, x, 6.9, -0.34, C('#384d5c'));
        d.box(W + 0.4, 0.22, 2.6, 0, 3.35, -1.1, C('#2f7a52'));                     // green awning over the glass
        d.box(W - 0.4, 1.5, 0.22, 0, 5.15, -0.42, C('#fccc1f'));                    // the board
        d.cyl(0.6, 0.6, 1.2, W * 0.3, 8.8, D * 0.7, C('#121212'));
        finish(b, 'annachiKadai');
        signAt(['அண்ணாச்சி கடை', 'ANNACHI KADAI · SUPERMARKET'], W - 1.2, 1.35, '#fccc1f', ['#b3140f', '#26190d'], f, 0, 5.15, -0.54, [0.48, 0.25]);
        out.counter = local(f, 0, 0, -1.2);          // just outside the open doors
        out.outDir = BABYLON.Vector3.TransformNormal(V(0, 0, -1), f).normalize();
        out.shopFrame = f;
        return 18;   // the shop, its godown and the yard behind it
      },
      tea_stall(f, p) {
        const b = new T.Batch(), d = T.drawer(b, f, addCollider), wall = C('#b3dbcc');
        d.solid(6.8, 3, 0.3, 0, 1.5, 6, wall);
        for (const s of [-1, 1]) d.solid(0.3, 3, 6, s * 3.25, 1.5, 3, wall);
        d.box(7.2, 0.25, 7, 0, 3.1, 2.8, C('#bf4026'));
        d.box(6.6, 0.16, 6, 0, 0.08, 3, C('#9e9485'));
        d.solid(3, 1, 0.8, -1.2, 0.5, 1.2, C('#734d2e'));
        d.cyl(0.28, 0.28, 0.6, -2, 1.3, 1.2, C('#ccccd1'));
        for (let i = 0; i < 4; i++) d.cyl(0.12, 0.12, 0.32, -1.2 + i * 0.3, 1.16, 1.2, C('#f2d966'));
        d.box(6.4, 0.9, 0.12, 0, 3.6, -0.6, C('#2666b3'));
        for (let i = 0; i < 2; i++) d.box(2, 0.1, 0.45, -0.2 + i * 2.4, 0.5, -1, C('#734d2e'));
        finish(b, 'teaStall');
        signAt(['டீ கடை · TEA STALL'], 6.2, 0.8, '#2666b3', ['#ffffff'], f, 0, 3.6, -0.67, [0.42]);
        out.people.push({ name: (p.keeper || 'Ravi') + ' (tea)', at: local(f, -1.6, 0.16, 2.2), faceTo: local(f, -1.6, 0, -2), look: 'lungi' });
        out.people.push({ at: local(f, 0.6, 0.14, -1.7), faceTo: local(f, 0.6, 0, 2), look: 'random' });
        out.people.push({ at: local(f, 2.2, 0.14, -1.6), faceTo: local(f, 2, 0, 2), look: 'random' });
        return 5;
      },
      shop(f, p) {
        if (p.kind === 'textile') return threadsShop(f, p);
        const b = new T.Batch(), d = T.drawer(b, f, addCollider), col = C(p.colour || '#7a4a9a');
        shopShell(d, f, 9, 8, C(pick(T.PALETTE.walls)), col, p.sign_ta || '', p.sign_en || 'SHOP', '#ffffff', '#ffffff');
        if (p.kind === 'pharmacy') {   // (the textile shop is Town Threads, built by threadsShop above)
          for (let row = 0; row < 4; row++) { d.box(8, 0.05, 0.6, 0, 0.6 + row * 0.55, 7.5, C('#f2f2f2')); for (let i = 0; i < 18; i++) d.box(0.3, 0.22, 0.2, -3.7 + i * 0.44, 0.75 + row * 0.55, 7.45, i % 3 ? C('#e6e6f2') : C('#4d99e6')); }
          d.box(0.9, 0.3, 0.12, 3.6, 3.85, -1.12, C('#1abf4d')); d.box(0.3, 0.9, 0.12, 3.6, 3.85, -1.12, C('#1abf4d'));
        } else if (p.kind === 'bakery') {
          for (let i = 0; i < 3; i++) { d.box(1.6, 0.9, 0.7, -2.4 + i * 2.4, 1.35, 1.6, C('#d9ebf2')); for (let k = 0; k < 6; k++) d.ball(0.1, -3 + i * 2.4 + k * 0.22, 1.25, 1.6, C('#d99a4d')); }
        } else if (p.kind === 'jewellery') {
          for (let i = 0; i < 3; i++) { d.box(1.8, 1.0, 0.8, -2.4 + i * 2.4, 0.5, 1.6, C('#f2e6c7')); d.box(1.8, 0.3, 0.8, -2.4 + i * 2.4, 1.15, 1.6, C('#cfe6ee')); }
          for (let i = 0; i < 12; i++) d.ball(0.06, -3.6 + i * 0.65, 1.1, 1.6, C('#f2c230'));
        } else if (p.kind === 'mobile') {
          for (let i = 0; i < 14; i++) d.box(0.25, 0.45, 0.04, -3.5 + i * 0.55, 1.9, 7.6, C(i % 2 ? '#1a1a1f' : '#3a5a8a'));
        }
        if (p.kind !== 'jewellery') d.solid(6, 1, 0.8, 0, 0.5, 1.6, C('#80522e'));
        finish(b, 'shop');
        out.people.push({ name: p.keeper || '', at: local(f, 1.2, 0.18, 2.6), faceTo: local(f, 1.2, 0, -2), look: 'shirt' });
        return 6;
      },
      hospital(f, p) {
        const b = new T.Batch(), d = T.drawer(b, f, addCollider), white = C('#f7f7f2'), blue = C('#408ccc');
        d.solid(18, 10, 14, 0, 5, 8, white);
        d.box(18.1, 0.8, 14.1, 0, 3.4, 8, blue); d.box(18.1, 0.8, 14.1, 0, 6.6, 8, blue);
        for (let fl = 0; fl < 3; fl++) for (let k = 0; k < 6; k++) d.box(1.4, 1.4, 0.08, -7 + k * 2.8, 1.8 + fl * 3.2, 0.96, C('#384f61'));
        d.box(5, 0.3, 3, 0, 3, -0.5, white.scale(0.95)); d.box(2.6, 2.6, 0.1, 0, 1.3, 0.95, C('#59737f'));
        d.box(2, 0.6, 0.12, 0, 8.6, 0.9, C('#d91a1f')); d.box(0.6, 2, 0.12, 0, 8.6, 0.9, C('#d91a1f'));
        d.box(12, 1.2, 0.14, 0, 10.5, 0.9, C('#3373b3'));
        const amb = T.M(5.5, 0, -2.5).multiply(f), ad = T.drawer(b, amb);
        ad.box(4.6, 2, 2, 0, 1.3, 0, white); ad.box(4.62, 0.3, 2.02, 0, 1.2, 0, C('#d91a1f'));
        for (const x of [1.5, -1.5]) for (const k of [-1, 1]) ad.cyl(0.38, 0.38, 0.25, x, 0.38, k * 0.95, C('#141414'), Math.PI / 2);
        finish(b, 'hospital');
        signAt([p.sign_ta || '', p.sign_en || 'HOSPITAL'], 11.6, 1.1, '#3373b3', ['#ffffff', '#ffffff'], f, 0, 10.5, 0.82, [0.42, 0.26]);
        return 11;
      },
      temple(f) {
        const b = new T.Batch(), d = T.drawer(b, f, addCollider);
        d.solid(14, 4.2, 9, 0, 2.1, 4.5, C('#f2e0b8'));
        d.box(2.6, 3.2, 0.1, 0, 1.6, -0.02, C('#2e1f14'));
        const colors = ['#d92626', '#1a73cc', '#1a994d', '#f2b31a', '#b3339a'];
        for (let i = 0; i < 8; i++) {
          const s = 1 - i * 0.095, y = 4.9 + i * 1.4;
          d.box(12.5 * s, 1.4, 7.5 * s, 0, y, 4.5, i % 2 ? C('#e6ad59') : C('#f5e0b3'));
          const n = Math.floor(10 * s);
          for (let k = 0; k < n; k++) d.box(0.45, 0.8, 0.25, -6 * s + 0.6 + k * (12 * s - 1.2) / Math.max(n - 1, 1), y, 4.5 - 3.75 * s - 0.12, C(colors[(k + i) % 5]));
        }
        d.box(6, 1.2, 1.6, 0, 16.2, 4.5, C('#e6ad59'));
        for (const k of [-2, 0, 2]) { d.ball(0.3, k, 17.2, 4.5, C('#f2bf26')); d.cyl(0.02, 0.12, 0.7, k, 17.7, 4.5, C('#f2bf26')); }
        for (const s of [1, -1]) for (let x = 7, k = 0; x < 20; x += 0.8, k++) d.solid(0.8, 2.8, 0.8, s * (x + 0.4), 1.4, 1, k % 2 ? C('#faf5eb') : C('#cc2e26'));
        finish(b, 'temple');
        for (let i = 0; i < 3; i++) out.people.push({ at: local(f, -3 + i * 3, 0, -3.5), faceTo: local(f, -3 + i * 3, 0, 0), look: i % 2 ? 'veshti' : 'saree' });
        return 16;
      },
      bus_stand(f, p) {
        const b = new T.Batch(), d = T.drawer(b, f, addCollider);
        d.box(30, 0.12, 18, 0, 0.06, 9, C('#8f8a80'));
        for (const x of [-12, -4, 4, 12]) for (const z of [2, 8]) d.cyl(0.15, 0.15, 4, x, 2, z, C('#d9d9d0'));
        d.box(28, 0.3, 8, 0, 4.1, 5, C('#2f7a52'));
        for (const x of [-10, -3, 4, 11]) d.box(3, 0.45, 0.6, x, 0.45, 6, C('#80522e'));
        finish(b, 'busStand');
        signAt([p.sign_ta || '', p.sign_en || 'BUS STAND'], 10, 1.2, '#1f5c3b', ['#ffffff', '#ffffff'], f, 0, 5, 0.95, [0.42, 0.26]);
        out.parkedBuses = [local(f, -8, 0, 13), local(f, 6, 0, 13)].map(p2 => ({ at: p2, yaw: Math.atan2(BABYLON.Vector3.TransformNormal(V(1, 0, 0), f).z, BABYLON.Vector3.TransformNormal(V(1, 0, 0), f).x) }));
        for (let i = 0; i < 5; i++) out.people.push({ at: local(f, -10 + i * 5, 0.12, 4), faceTo: local(f, -10 + i * 5, 0, -3), look: 'random' });
        return 16;
      },
      market(f, p) {
        const b = new T.Batch(), d = T.drawer(b, f, addCollider);
        d.box(16, 0.1, 12, 0, 0.05, 6, C('#a39782'));
        const veg = ['#3a9a2a', '#d93a1a', '#f2a01a', '#7a2a6a', '#e6d24a', '#2a7a3a'];
        for (let i = 0; i < 6; i++) {
          const x = -6 + (i % 3) * 6, z = 2.5 + Math.floor(i / 3) * 6;
          d.box(3.4, 0.8, 1.6, x, 0.4, z, C('#80522e'));
          for (let k = 0; k < 10; k++) d.ball(0.14, x - 1.4 + (k % 5) * 0.7, 0.92, z - 0.4 + Math.floor(k / 5) * 0.8, C(veg[(i + k) % veg.length]));
          d.cyl(0.04, 0.04, 2.6, x, 1.3, z, C('#5a5a5a'));
          d.cyl(0.05, 1.9, 0.6, x, 2.75, z, C(['#d9331f', '#2a6ad9', '#f2c21a'][i % 3]), 0, 0, 10);
        }
        finish(b, 'market');
        signAt([p.sign_ta || '', p.sign_en || 'MARKET'], 7, 1, '#7a3a1a', ['#ffffff', '#ffffff'], f, 0, 3.6, 0.2, [0.4, 0.26]);
        const ad = T.drawer(new T.Batch(), f);
        for (let i = 0; i < 6; i++) out.people.push({ name: i === 0 ? 'Valli (vegetables)' : '', at: local(f, -6 + (i % 3) * 6, 0.1, 3.8 + Math.floor(i / 3) * 6), faceTo: local(f, -6 + (i % 3) * 6, 0, 0), look: i % 2 ? 'saree' : 'random' });
        return 11;
      },
      school(f, p) {
        const b = new T.Batch(), d = T.drawer(b, f, addCollider), yellow = C('#f2d27a');
        d.solid(24, 7, 10, 0, 3.5, 14, yellow);
        d.box(24.1, 0.5, 10.1, 0, 3.4, 14, C('#a63a26'));
        for (let fl = 0; fl < 2; fl++) for (let k = 0; k < 8; k++) d.box(1.6, 1.4, 0.08, -10 + k * 2.85, 1.8 + fl * 3.3, 8.96, C('#384f61'));
        d.box(24, 0.06, 9, 0, 0.04, 4, C('#c9a46a'));                          // playground
        for (const x of [-11, 11]) { d.cyl(0.08, 0.08, 3, x, 1.5, 4, C('#e6e6e6')); }
        d.cyl(0.05, 0.05, 8, -9, 4, 1, C('#d9d9d9'));                         // flag pole
        d.box(1.2, 0.27, 0.02, -8.35, 7.6, 1, C('#f28c1a')); d.box(1.2, 0.27, 0.02, -8.35, 7.33, 1, C('#ffffff')); d.box(1.2, 0.27, 0.02, -8.35, 7.06, 1, C('#1a8a3a'));
        d.solid(24, 1.4, 0.3, 0, 0.7, 0, C('#e6e0d0'));                        // compound wall with a gate gap
        finish(b, 'school');
        signAt([p.sign_ta || '', p.sign_en || 'SCHOOL'], 14, 1.2, '#a63a26', ['#ffffff', '#ffffff'], f, 0, 6.2, 8.85, [0.42, 0.26]);
        for (let i = 0; i < 6; i++) out.people.push({ at: local(f, -8 + i * 3, 0, 4 + (i % 2)), faceTo: local(f, 0, 0, 4), look: 'kid' });
        return 15;
      },
      church(f, p) {
        const b = new T.Batch(), d = T.drawer(b, f, addCollider), white = C('#f7f5ee');
        d.solid(10, 8, 18, 0, 4, 10, white);
        d.box(10.4, 0.4, 18.4, 0, 8.2, 10, C('#c9c4b8'));
        d.solid(4, 18, 4, 0, 9, 1.5, white);
        d.cyl(0.02, 2.9, 6, 0, 21, 1.5, C('#d9d4c8'), 0, 0, 4, Math.PI / 4);
        d.box(0.25, 2.2, 0.25, 0, 25, 1.5, C('#e6c23a')); d.box(1.3, 0.25, 0.25, 0, 25.5, 1.5, C('#e6c23a'));
        d.box(1.6, 3, 0.1, 0, 1.5, -0.52, C('#5a3a26'));
        for (const x of [-3, 3]) d.box(0.9, 2.2, 0.08, x, 4.5, 0.97, C('#3a6ab3'));
        finish(b, 'church');
        signAt([p.sign_en || 'CHURCH'], 3.6, 0.6, '#f7f5ee', ['#3a2a1a'], f, 0, 6, -0.52, [0.38]);
        return 12;
      },
    };

    // ---------------- the gate
    if (town.gate) {
      const g = town.gate, d0 = road.nearest(g.road, P(g.near)), t = road.dir(g.road, d0);
      const f = frameAt(road.point(g.road, d0), t), b = new T.Batch(), d = T.drawer(b, f, addCollider);
      const half = roads[g.road].width / 2 + 1.4;
      for (const s of [1, -1]) { d.solid(1.2, 6, 1.2, s * half, 3, 0, C('#ede6d1')); d.box(1.5, 0.4, 1.5, s * half, 6.2, 0, C('#1f7a4d')); }
      d.box(2 * half + 1.2, 1.6, 1, 0, 6.8, 0, C('#1f7a4d'));
      d.box(2 * half + 1.6, 0.25, 1.1, 0, 7.7, 0, C('#e9f2ea'));
      finish(b, 'gate');
      signAt(['நம்ம ஊர் · VETRIVERSE'], 2 * half + 0.6, 1.2, '#1f7a4d', ['#ffffff'], f, 0, 6.8, -0.52, [0.5]);
      signAt(['நம்ம ஊர் · VETRIVERSE'], 2 * half + 0.6, 1.2, '#1f7a4d', ['#ffffff'], f, 0, 6.8, 0.52, [0.5], true);
      const p = road.point(g.road, d0); footprints.push([p.x, p.z, half + 2]);
    }

    // ---------------- places
    for (const p of town.places) {
      if (!roads[p.road] || !builders[p.type]) { console.warn('Skipping place', p); continue; }
      const { f, d } = placeFrame(p);
      const radius = builders[p.type](f, p);
      const c = local(f, 0, 0, radius * 0.7);
      const label = NAMES[p.type] || (p.sign_en || 'Shop').toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase());
      out.markers.push({ name: label, pos: local(f, 0, 0, 3), color: MARK[p.type] || '#ffffff', main: p.type === 'annachi_kadai' });
      footprints.push([c.x, c.z, radius]);
      if (p.type === 'annachi_kadai') { out.shopRoad = p.road; out.shopDistance = d; }
    }

    // ---------------- houses along every road, with a second row where there's room
    const pp = (town.island && town.island.paddy_path) || [];   // and off the dirt path from the temple up to the paddy fields
    for (let i = 0; i + 1 < pp.length; i++) for (let t = 0; t < 1; t += 0.1) footprints.push([pp[i][0] + (pp[i + 1][0] - pp[i][0]) * t, pp[i][1] + (pp[i + 1][1] - pp[i][1]) * t, 2.5]);
    if (town.island && town.island.river) {   // keep houses off the river (it bends up to ~20 m either side of its line)
      for (const rv of [town.island.river, ...(town.island.branches || []).map(b => b.line)])
      for (let i = 0; i + 1 < rv.length; i++) { const [ax, az] = rv[i], [bx, bz] = rv[i + 1], L = Math.hypot(bx - ax, bz - az); for (let t = 0; t < L; t += 8) footprints.push([ax + (bx - ax) * t / L, az + (bz - az) * t / L, 26]); }
    }
    const palms = new T.Batch();
    function palm(x, z) {
      const h = 5.5 + rnd() * 3.5, f = M(x, 0, z, (rnd() - 0.5) * 0.2, rnd() * 6.28, (rnd() - 0.5) * 0.2), d = T.drawer(palms, f);
      d.cyl(0.12, 0.2, h, 0, h / 2, 0, C('#8c7052'), 0, 0, 7);
      d.ball(0.28, 0, h, 0, C('#594d26'));
      for (let i = 0; i < 4; i++) d.ball(0.12, Math.cos(i * 1.6) * 0.25, h - 0.25, Math.sin(i * 1.6) * 0.25, C('#6b8a26'));   // coconuts
      for (let i = 0; i < 10; i++) {
        const droop = 0.35 + rnd() * 0.4, a = i / 10 * 6.283;
        const fr = M(0, 0, 1.2, droop, 0, 0).multiply(M(0, h - 0.9 * droop, 0, 0, a, 0)).multiply(f);
        palms.add(BABYLON.VertexData.CreateBox({ width: 0.42, height: 0.04, depth: 2.8 }), fr, T.lerpColor(C('#2f7a2f'), C('#5a9a3a'), rnd()));
      }
      addCollider(0.4, h, 0.4, M(x, h / 2, z));
    }
    function house(b, f, w, floors, deep) {
      const d = T.drawer(b, f, addCollider), h = floors * 3.2, color = C(pick(T.PALETTE.walls));
      d.solid(w - 0.3, h, deep, 0, h / 2, deep / 2, color);
      d.box(w - 0.1, 0.5, deep + 0.2, 0, h + 0.25, deep / 2, color.scale(0.92));
      if (rnd() < 0.8) d.cyl(0.55, 0.55, 1.1, (rnd() - 0.5) * w / 2, h + 1.05, 2 + rnd() * 4, C('#121212'));
      if (rnd() < 0.3) d.box(w * 0.5, 2.2, deep * 0.4, w * 0.15, h + 1.1, deep * 0.6, color.scale(0.96));   // room on the terrace
      for (let fl = 0; fl < floors; fl++) {
        for (const k of [-1, 1]) { d.box(1.1, 1.2, 0.08, k * w * 0.22, fl * 3.2 + 1.8, -0.04, C('#384d5c')); d.box(1.3, 0.12, 0.3, k * w * 0.22, fl * 3.2 + 2.5, -0.15, color.scale(0.8)); }
        if (fl > 0 && rnd() < 0.5) { d.box(w * 0.6, 0.15, 1, 0, fl * 3.2 + 0.1, -0.5, color.scale(0.85)); d.box(w * 0.6, 0.8, 0.06, 0, fl * 3.2 + 0.55, -1, color.scale(0.75)); }
      }
      const shutter = rnd() < 0.5;
      d.box(shutter ? 2.4 : 1, 2.2, 0.08, 0, 1.1, -0.04, shutter ? C('#8c9499') : C('#6b4226'));
      if (rnd() < 0.25) d.box(w - 0.4, 0.6, 0.1, 0, 2.7, -0.1, C(pick(['#d9331f', '#2a6ad9', '#1a8a3a', '#f2a01a'])));   // a little shop board
    }
    for (const r of Object.values(roads)) {
      const b = new T.Batch(), total = road.length(r.id);
      for (const s of [1, -1]) for (const row of [0, 1]) {
        for (let d = 6; d < total - 6;) {
          const w = 6 + rnd() * 3.5, mid = d + w / 2, o = road.left(r.id, mid).scale(s), deep = 8 + rnd() * 3;
          const front = road.point(r.id, mid).add(o.scale(r.width / 2 + FOOT + 0.3 + row * 13));
          const c = front.add(o.scale(deep / 2)), rad = Math.max(w, deep) * 0.55;
          if ((row === 0 || rnd() < 0.7) && free(c.x, c.z, rad) && !road.nearOther(r.id, c, deep / 2 + FOOT + 1)) {
            house(b, frameAt(front, o), w, 1 + Math.floor(rnd() * (row ? 2 : 3)), deep);
            footprints.push([c.x, c.z, rad]);
            if (row === 0 && rnd() < 0.35) { const pp = front.subtract(o.scale(0.9)).add(road.dir(r.id, mid).scale(w / 2)); palm(pp.x, pp.z); }
          }
          d += w;
        }
      }
      finish(b, 'houses_' + r.id);
    }

    // ---------------- fields, groves, the beach
    const land = new T.Batch(), ld = T.drawer(land, BABYLON.Matrix.Identity());
    for (const [x, z, w, dd] of town.fields || []) {
      ld.box(w, 0.06, dd, x, 0.03, z, C('#6fa84a'));
      for (let k = -w / 2; k <= w / 2; k += 12) ld.box(0.4, 0.14, dd, x + k, 0.07, z, C('#8c7f5a'));
    }
    const seaX = (town.sea || {}).starts_at_x || 178;
    if (!town.island) {   // the old straight beach (the island draws its own coast)
      ld.box(36, 0.05, 2000, seaX - 16, 0.02, 0, C('#eedcae'));
      ld.box(3, 0.06, 2000, seaX - 0.5, 0.03, 0, C('#f7f7f2'));
    }
    finish(land, 'fields', false);
    for (const [x, z, rad, n] of town.palm_groves || []) for (let i = 0; i < n; i++) {
      const px = x + (rnd() * 2 - 1) * rad, pz = z + (rnd() * 2 - 1) * rad;
      if (!road.onAny(V(px, 0, pz), 3) && free(px, pz, 1.5)) palm(px, pz);
    }
    if (!town.island) for (let z = -150; z < 170; z += 6 + rnd() * 6) { const px = seaX - 18 - rnd() * 16; if (!road.onAny(V(px, 0, z), 3)) palm(px, z); }
    finish(palms, 'palms');

    // people walking: footpaths of each road
    for (const spec of town.people || []) {
      if (!roads[spec.road]) continue;
      const r = roads[spec.road], total = road.length(spec.road);
      for (let k = 0; k < spec.count; k++) {
        const a = 4 + rnd() * total * 0.6, b = Math.min(total - 4, a + 25 + rnd() * 50);
        out.walkPaths.push({ road: spec.road, a, b, offset: (k % 2 ? 1 : -1) * (r.width / 2 + 0.9 + rnd() * 1.1) });
      }
    }

    // junctions, so traffic can turn from one road into another
    out.junctions = [];
    const ids = Object.keys(roads);
    for (const a of ids) for (const b of ids) if (a < b) {
      const ra = roads[a];
      let best = Infinity, ia = 0;
      ra.pts.forEach((p, i) => { const dd = road.distance(b, p); if (dd < best) { best = dd; ia = i; } });
      if (best < 2.5) {
        const p = ra.pts[ia];
        out.junctions.push({ p, roads: [[a, ra.len[ia]], [b, road.nearest(b, p)]] });
      }
    }
    const sp = town.spawn || { road: ids[0], near: [0, 0] }, sd = road.nearest(sp.road, P(sp.near));
    out.spawn = road.point(sp.road, sd); out.spawnDir = road.dir(sp.road, sd);
    return out;
  };
})(window.T);
