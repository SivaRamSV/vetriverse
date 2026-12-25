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
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.normals = nrm; vd.colors = col; vd.indices = idx;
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

  // The sea: a gently moving surface, glossy, with shallower green-blue near the beach.
  T.sea = (scene, town, engine) => {
    const seaX = (town.sea || {}).starts_at_x || 178;
    const sea = BABYLON.MeshBuilder.CreateGround('sea', { width: 1400, height: 2000, subdivisions: 100, updatable: true }, scene);
    sea.position = V(seaX + 700, -0.2, 0);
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
