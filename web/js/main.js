// Our Town in the browser: engine, light, physics, you, the camera, and the loop that runs every frame.
(function (T) {
  const { V, C, M } = T;
  const $ = id => document.getElementById(id);
  const mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1000) || T.isTouch;
  T.light = mobile;   // phones and tablets get a lighter town: see 'keeping phones cool' below
  const HAVOK_WASM = 'https://cdn.jsdelivr.net/npm/@babylonjs/havok@1.3.14/lib/esm/HavokPhysics.wasm';
  const STEPS = 9; let step = 0;   // the loading screen: one step per status line until the town is built
  const status = t => {
    $('go').textContent = t; $('loadStep').textContent = t;
    $('loadBar').style.width = Math.min(100, Math.round(++step / STEPS * 100)) + '%';
  };

  async function makeEngine(canvas) {   // phones use WebGL: with the lighter settings they get, the sea's reflection breaks the whole picture on WebGPU
    let ok = false;
    try { ok = !mobile && !!navigator.gpu && await BABYLON.WebGPUEngine.IsSupportedAsync; } catch (e) { ok = false; }
    if (ok) {
      try { const e = new BABYLON.WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true }); await e.initAsync(); return { engine: e, kind: 'WebGPU' }; }
      catch (e) { console.warn('WebGPU failed, using WebGL', e); }
    }
    return { engine: new BABYLON.Engine(canvas, true, { stencil: true }, true), kind: 'WebGL 2' };
  }

  T.start = async () => {
    const canvas = $('c');
    status('Starting the engine…');
    const { engine, kind } = await makeEngine(canvas);
    const strong = kind === 'WebGPU' && !mobile;
    // keeping phones cool: 30 pictures a second, fewer pixels, simple shadows, no glow; and if that is still too much, less again
    let tier = 0; try { tier = Math.min(3, +localStorage.getItem('town.tier') || 0); } catch (e) {}
    const sharpness = () => {
      if (!T.light) { if (!strong) engine.setHardwareScalingLevel(Math.max(1, (window.devicePixelRatio || 1) / 1.5)); return; }
      const budget = [650000, 420000, 300000, 200000][tier];   // how many dots to draw
      engine.setHardwareScalingLevel(Math.max(1 / (window.devicePixelRatio || 1), Math.sqrt(innerWidth * innerHeight / budget)));
    };
    sharpness(); engine.maxFPS = T.light ? 30 : 60;
    try { engine.useReverseDepthBuffer = true; } catch (e) { /* older engines */ }
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.8, 0.88, 0.93, 1);
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP2; scene.fogDensity = 0.0024; scene.fogColor = C('#cfdde6');

    status('Loading the town plan…');
    const town = await (await fetch('town.json', { cache: 'no-cache' })).json();

    let physics = false;
    status('Loading physics…');
    try { const havok = await HavokPhysics({ locateFile: () => HAVOK_WASM }); scene.enablePhysics(V(0, -9.81, 0), new BABYLON.HavokPlugin(true, havok)); physics = true; }
    catch (e) { console.warn('No physics', e); T.error('Physics could not load, so walking works without it.'); }

    // light
    const sunDir = V(0.5, -1, 0.42).normalize();
    const hemi = new BABYLON.HemisphericLight('sky', V(0.2, 1, 0.1), scene);
    hemi.intensity = 0.6; hemi.groundColor = C('#8a8f70'); hemi.diffuse = C('#dbe8f2');
    const sun = new BABYLON.DirectionalLight('sun', sunDir, scene);
    sun.position = sunDir.scale(-150); sun.intensity = 2.3; sun.diffuse = C('#fff1dc');
    const shadows = new BABYLON.CascadedShadowGenerator(strong ? 2048 : T.light ? 768 : 1024, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = strong ? BABYLON.ShadowGenerator.QUALITY_HIGH : BABYLON.ShadowGenerator.QUALITY_LOW;
    shadows.lambda = 0.85; shadows.shadowMaxZ = T.light ? 45 : 160; shadows.stabilizeCascades = true; shadows.bias = 0.004; shadows.numCascades = strong ? 4 : 2;
    T.sky(scene, sunDir);

    const townMat = new BABYLON.StandardMaterial('town', scene);
    townMat.specularColor = new BABYLON.Color3(0.06, 0.06, 0.06);
    townMat.maxSimultaneousLights = 8;   // the sun, the sky, and the lights inside the shop
    const addCollider = (w, h, d, world) => {
      if (!physics) return;
      const { q, p } = T.decompose(world);
      const b = BABYLON.MeshBuilder.CreateBox('wall', { width: w, height: h, depth: d }, scene);
      b.position = p; b.rotationQuaternion = q; b.isVisible = false; b.isPickable = false;
      new BABYLON.PhysicsAggregate(b, BABYLON.PhysicsShapeType.BOX, { mass: 0, friction: 0.6 }, scene);
    };

    // text on boards and above heads
    await Promise.all([document.fonts.load('700 64px "Noto Sans Tamil"'), document.fonts.load('700 40px Poppins')]).catch(() => {});
    const sign = (lines, w, h, bg, colors, world, sizes) => {
      const px = 256, W = Math.round(px * w), H = Math.round(px * h);
      const tex = new BABYLON.DynamicTexture('sign', { width: W, height: H }, scene, true), g = tex.getContext();
      g.fillStyle = bg; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((t, i) => { g.fillStyle = colors[i] || colors[0]; g.font = `700 ${sizes[i] * px}px "Noto Sans Tamil", Poppins, sans-serif`; g.fillText(t, W / 2, H * (i + 0.5) / lines.length, W * 0.94); });
      tex.update();
      const plane = BABYLON.MeshBuilder.CreatePlane('signPlane', { width: w, height: h }, scene), m = new BABYLON.StandardMaterial('signMat', scene);
      m.diffuseTexture = tex; m.emissiveColor = new BABYLON.Color3(0.35, 0.35, 0.35); m.specularColor = BABYLON.Color3.Black();
      plane.material = m; const { q, p } = T.decompose(world); plane.position = p; plane.rotationQuaternion = q; plane.isPickable = false;
      return plane;
    };
    const nameTag = (text, parent, height = 2.1, size = 1) => {
      const tex = new BABYLON.DynamicTexture('tag', { width: 768, height: 96 }, scene, true); tex.hasAlpha = true;
      const g = tex.getContext(); g.clearRect(0, 0, 768, 96);
      g.font = '700 44px "Noto Sans Tamil", Poppins, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(text, 384, 48); g.fillStyle = '#fff'; g.fillText(text, 384, 48); tex.update();
      const plane = BABYLON.MeshBuilder.CreatePlane('tagPlane', { width: 2.4, height: 0.3 }, scene), m = new BABYLON.StandardMaterial('tagMat', scene);
      m.diffuseTexture = tex; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor = BABYLON.Color3.White(); m.backFaceCulling = false;
      plane.material = m; plane.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL; plane.isPickable = false;
      plane.parent = parent; plane.position = V(0, height, 0);
      const s = (parent.scaling ? 1 / parent.scaling.y : 1) * size; plane.scaling = V(s, s, s);
      return plane;
    };

    status('Building the island…');
    await new Promise(r => setTimeout(r, 0));
    const island = town.island ? T.island(scene, town, shadows) : (T.hills(scene, town, shadows), null);
    T.sea(scene, town, engine, [island && island.mesh, scene.getMeshByName('skybox')]);
    T.energy(scene, town, island, shadows);
    { // the ground you walk on in the village (the island's land is drawn by T.island)
      const I = town.island;
      if (I) addCollider(I.radius * 1.6, 1, I.radius * 1.6, M(I.center[0], -0.5, I.center[1]));
      if (I && island && physics) {   // the rest of the land, coarse but walkable, so you can go anywhere: the bridge, the paddy, the hills
        const [cx, cz] = I.center, st = 4, xa = cx - 700, xb = cx + 900, za = cz - 1000, zb = cz + 300;   // fine enough to match the hills you see, far enough back for the ghat roads
        const nx = Math.round((xb - xa) / st), nz = Math.round((zb - za) / st), W = nx + 1, pos = [], idx = [];
        for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = xa + i * st, z = za + j * st; pos.push(x, island.height(x, z), z); }
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * W + i; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
        const g = new BABYLON.Mesh('walkLand', scene), vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = idx; vd.applyToMesh(g);
        g.isVisible = false; g.isPickable = false;
        new BABYLON.PhysicsAggregate(g, BABYLON.PhysicsShapeType.MESH, { mass: 0, friction: 0.6 }, scene);
      }
      if (I && I.bridge && physics) {   // the bridge deck, so you ride up and over the hump
        const Bd = I.bridge, [ax, az] = Bd.from, [bx, bz] = Bd.to, len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az), n = 14;
        const yAt = t => 0.05 + Bd.rise * Math.sin(Math.PI * t), f = M(ax, 0, az, 0, ang, 0);
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 1) / n, y0 = yAt(t0), y1 = yAt(t1), seg = Math.hypot(len / n, y1 - y0) + 0.3, tilt = -Math.atan2(y1 - y0, len / n);
          addCollider(Bd.width, 0.45, seg, M(0, (y0 + y1) / 2 - 0.2, (t0 + t1) / 2 * len, tilt, 0, 0).multiply(f));   // top flush with the road, no lip to bump into
          for (const s2 of [-1, 1]) addCollider(0.3, 1.4, seg, M(s2 * (Bd.width / 2 - 0.15), (y0 + y1) / 2 + 0.7, (t0 + t1) / 2 * len, tilt, 0, 0).multiply(f));
        }
      }
      else {
        const seaX = (town.sea || {}).starts_at_x || 178, b = new T.Batch(), d = T.drawer(b, BABYLON.Matrix.Identity());
        d.box(seaX + 900, 1, 2000, (seaX - 900) / 2, -0.5, 0, C('#a3a874'));
        const g = b.build('land', scene, townMat); g.receiveShadows = true; g.freezeWorldMatrix();
        addCollider(seaX + 900, 1, 2000, M((seaX - 900) / 2, -0.5, 0));
      }
    }
    status('Building the town…');
    await new Promise(r => setTimeout(r, 0));
    const built = T.buildTown(scene, town, { shadows, addCollider, townMat, sign, nameTag });

    status('Bringing people in…');
    const people = new T.People(scene, shadows, nameTag);
    await people.loadReal();
    if (!await people.load()) T.error('The people could not load, so simple figures are used.');
    const standing = built.people.map(s => {
      const p = people.make(s.look, s.name);
      p.holder.position = s.at.clone();
      const d = s.faceTo.subtract(s.at); p.holder.rotation.y = Math.atan2(d.x, d.z);
      return p;
    });
    const walkers = built.walkPaths.slice(0, strong ? 40 : T.light ? 12 : 16).map((w, i) => {
      const p = people.make('random');
      let collider = null;
      if (physics) {
        collider = BABYLON.MeshBuilder.CreateCapsule('npc', { height: 1.7, radius: 0.3 }, scene); collider.isVisible = false; collider.isPickable = false;
        const agg = new BABYLON.PhysicsAggregate(collider, BABYLON.PhysicsShapeType.CAPSULE, { mass: 0 }, scene);
        agg.body.setMotionType(BABYLON.PhysicsMotionType.ANIMATED); agg.body.disablePreStep = false;
      }
      return { ...w, p, d: w.a + Math.random() * (w.b - w.a), dir: i % 2 ? 1 : -1, speed: 1 + Math.random() * 0.5, wait: 0, collider };
    });
    const traffic = new T.Traffic(scene, town, built, { shadows, townMat, physics, people });
    status('Fitting out the Annachi Kadai…');
    const inside = new T.Interior(scene, { shadows, addCollider, townMat, sign }, people, built.shopFrame);
    const thoughts = new T.Thoughts(scene, canvas, built, { walkers, standing, traffic, inside });
    let indoors = false, outsideSpot = null, doorWait = 0;
    // glowing rings on the ground at the doors: walk into one to go in or out, GTA-style
    const ring = (pos) => {
      const t = BABYLON.MeshBuilder.CreateTorus('doorRing', { diameter: 1.6, thickness: 0.08, tessellation: 40 }, scene);
      const m = new BABYLON.StandardMaterial('ringMat', scene); m.emissiveColor = C('#ffc93c'); m.disableLighting = true; m.alpha = 0.85;
      t.material = m; t.position = pos.add(V(0, 0.2, 0)); t.isPickable = false; return t;
    };
    const rings = [];   // no door circles: the shop is right there behind the glass, you just walk in
    // invisible walls at the edge of the town, so you can't walk into the sea or through the hills
    const seaX = (town.sea || {}).starts_at_x || 190;
    if (!town.island) {   // (the old straight street only: on the island the whole land is walkable now)
      addCollider(4, 20, 600, M(seaX + 8, 10, 0)); addCollider(4, 20, 600, M(-175, 10, 0));
      addCollider(600, 20, 4, M(0, 10, -100)); addCollider(600, 20, 4, M(0, 10, 110));
    }

    // things to push: rice sacks by the shop, crates, a cricket ball
    const plain = hex => { const m = new BABYLON.StandardMaterial('p' + hex, scene); m.diffuseColor = C(hex); m.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05); return m; };
    const dynamic = (mesh, shape, mass, bounce = 0.1) => { mesh.receiveShadows = true; shadows.addShadowCaster(mesh); if (physics) new BABYLON.PhysicsAggregate(mesh, shape, { mass, friction: 0.7, restitution: bounce }, scene); };
    if (built.shopFrame) {
      for (let i = 0; i < 3; i++) {
        const s = BABYLON.MeshBuilder.CreateCylinder('sack', { height: 0.8, diameterTop: 0.62, diameterBottom: 0.72, tessellation: 14 }, scene);
        s.material = plain('#e6dbb8'); s.position = BABYLON.Vector3.TransformCoordinates(V(-6 + i * 0.75, 0.6, -1.4), built.shopFrame);
        dynamic(s, BABYLON.PhysicsShapeType.CYLINDER, 25);
      }
      for (let i = 0; i < 6; i++) {
        const c = BABYLON.MeshBuilder.CreateBox('crate', { size: 0.6 }, scene);
        c.material = plain('#b8874f'); c.position = BABYLON.Vector3.TransformCoordinates(V(4.5 + (i % 3) * 0.62, 0.5 + Math.floor(i / 3) * 0.61, -1.4), built.shopFrame);
        dynamic(c, BABYLON.PhysicsShapeType.BOX, 6);
      }
      // a marker over the shop, so you can find it
      const anchor = new BABYLON.TransformNode('marker', scene); anchor.position = built.counter.clone();
      const tag = nameTag('▼ அண்ணாச்சி கடை', anchor, 10.5, 4); tag.applyFog = false;
    }
    if (false) {   // the cricket ball is off for now
    const ball = BABYLON.MeshBuilder.CreateSphere('cricketBall', { diameter: 0.22, segments: 12 }, scene);
    ball.material = plain('#b3161c');
    // off to the side, on the footpath, so it isn't pushed along in front of you from the start
    ball.position = built.spawn.add(built.spawnDir.scale(16)).add(V(-built.spawnDir.z, 0, built.spawnDir.x).scale(5.5)).add(V(0, 0.5, 0));
    dynamic(ball, BABYLON.PhysicsShapeType.SPHERE, 0.16, 0.55);
    }

    // crows over the town
    const crows = [];
    for (let i = 0; i < 0; i++) {   // crows are off until they look like birds
      const body = BABYLON.MeshBuilder.CreateSphere('crow', { diameter: 0.24, segments: 6 }, scene); body.scaling = V(1.6, 0.8, 0.8); body.material = plain('#1a1a1f');
      const wings = [-1, 1].map(s => { const w = BABYLON.MeshBuilder.CreateBox('wing', { width: 0.12, height: 0.02, depth: 0.45 }, scene); w.material = body.material; w.parent = body; w.position = V(0, 0, s * 0.22); w.setPivotPoint(V(0, 0, -s * 0.22)); return w; });
      crows.push({ body, wings, r: 15 + Math.random() * 35, h: 14 + Math.random() * 14, speed: 0.12 + Math.random() * 0.15, phase: Math.random() * 6.28, cx: -80 + Math.random() * 160, cz: -30 + Math.random() * 80 });
    }

    // you
    const you = people.make('you', 'You');
    function restyle(look) {   // dress your person in the look you picked on the start screen (kept in this browser only)
      if (!look || look === you.look) return;
      const old = you.holder.getChildren().slice(), oldAnims = Object.values(you.anims || {});
      const p2 = people.make(look === 'man' ? 'you' : 'youWoman', 'You');
      for (const c of p2.holder.getChildren().slice()) c.parent = you.holder;
      for (const c of old) c.dispose(false, !you.real);   // the realistic person's textures are shared, so keep them
      for (const g of oldAnims) try { g.dispose(); } catch (e) {}
      you.anims = p2.anims; you.bones = p2.bones; you.real = p2.real; you.holder.scaling.copyFrom(p2.holder.scaling); you.look = look;
      p2.holder.dispose();
    }
    you.look = 'man';
    you.holder.position = built.spawn.clone();
    let heading = Math.atan2(built.spawnDir.x, built.spawnDir.z);
    // your EV scooter, parked where you start: press F next to it to ride, F again to get off
    const ev = new BABYLON.TransformNode('evScooter', scene);
    {
      const mat = (name, hex, glow) => { const m = new BABYLON.StandardMaterial(name, scene); m.diffuseColor = C(hex); m.specularColor = C('#555555'); if (glow) { m.emissiveColor = C(glow); m.disableLighting = !!glow && hex === glow; } return m; };
      const shell = mat('evShell', '#f4f6f8'), teal = mat('evTeal', '#0f8f8a'), dark = mat('evDark', '#1c2026'), led = mat('evLed', '#5ff4ff', '#5ff4ff');
      const part = (mesh, m, x, y, z, rx = 0) => { mesh.material = m; mesh.parent = ev; mesh.position.set(x, y, z); mesh.rotation.x = rx; mesh.isPickable = false; shadows.addShadowCaster(mesh); return mesh; };
      for (const z of [-0.72, 0.62]) { const w = BABYLON.MeshBuilder.CreateCylinder('evWheel', { diameter: 0.5, height: 0.14, tessellation: 20 }, scene); w.rotation.z = Math.PI / 2; part(w, dark, 0, 0.25, z); w.rotation.z = Math.PI / 2;
        const hub = BABYLON.MeshBuilder.CreateCylinder('evHub', { diameter: 0.3, height: 0.16, tessellation: 16 }, scene); part(hub, led, 0, 0.25, z); hub.rotation.z = Math.PI / 2; }
      part(BABYLON.MeshBuilder.CreateBox('evFloor', { width: 0.42, height: 0.1, depth: 1.3 }, scene), teal, 0, 0.34, -0.08);            // the footboard
      part(BABYLON.MeshBuilder.CreateBox('evBody', { width: 0.46, height: 0.42, depth: 0.5 }, scene), shell, 0, 0.6, -0.68);        // the rear body, battery inside
      part(BABYLON.MeshBuilder.CreateBox('evSeat', { width: 0.36, height: 0.09, depth: 0.48 }, scene), dark, 0, 0.86, -0.68);
      part(BABYLON.MeshBuilder.CreateBox('evStrip', { width: 0.48, height: 0.04, depth: 0.52 }, scene), led, 0, 0.5, -0.68);          // glowing side strip
      part(BABYLON.MeshBuilder.CreateBox('evStem', { width: 0.32, height: 0.85, depth: 0.12 }, scene), shell, 0, 0.78, 0.5, -0.35);  // the front, leaning back
      part(BABYLON.MeshBuilder.CreateBox('evBar', { width: 0.62, height: 0.05, depth: 0.05 }, scene), dark, 0, 1.22, 0.34);
      for (const sx of [-1, 1]) part(BABYLON.MeshBuilder.CreateCylinder('evGrip', { diameter: 0.06, height: 0.14, tessellation: 10 }, scene), dark, sx * 0.27, 1.22, 0.34).rotation.z = Math.PI / 2;
      part(BABYLON.MeshBuilder.CreateBox('evLamp', { width: 0.26, height: 0.06, depth: 0.04 }, scene), led, 0, 1.02, 0.6);            // the light bar in front
      part(BABYLON.MeshBuilder.CreateBox('evTail', { width: 0.3, height: 0.05, depth: 0.03 }, scene), mat('evTailMat', '#ff4a4a', '#ff4a4a'), 0, 0.66, -0.94);
      const side = V(-built.spawnDir.z, 0, built.spawnDir.x);
      ev.position = built.spawn.add(side.scale(2.4)).add(built.spawnDir.scale(3)).add(V(0, 0.05, 0));   // parked on the road itself, not on the kerb
      ev.rotation.y = heading;
    }
    let riding = false; let jumpedAt = -9;
    let body = null, capsule = null;
    if (physics) {
      capsule = BABYLON.MeshBuilder.CreateCapsule('you', { height: 1.75, radius: 0.32 }, scene);
      capsule.position = built.spawn.add(V(0, 0.95, 0)); capsule.isVisible = false; capsule.isPickable = false;
      const agg = new BABYLON.PhysicsAggregate(capsule, BABYLON.PhysicsShapeType.CAPSULE, { mass: 70, friction: 0, restitution: 0 }, scene);
      body = agg.body; body.setMassProperties({ mass: 70, inertia: V(0, 0, 0) }); body.setAngularDamping(1000);
    }

    // camera: stays behind you, GTA-style
    const camera = new BABYLON.ArcRotateCamera('cam', 0, 1.2, 9, built.spawn.add(V(0, 1.5, 0)), scene);
    camera.alpha = Math.atan2(-Math.cos(heading), -Math.sin(heading));
    camera.lowerRadiusLimit = 2.5; camera.upperRadiusLimit = 60; camera.upperBetaLimit = 1.5; camera.lowerBetaLimit = 0.2;
    camera.panningSensibility = 0; camera.wheelDeltaPercentage = 0.02; camera.minZ = 0.1; camera.maxZ = 5000;
    camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
    camera.inputs.removeByType('ArcRotateCameraMouseWheelInput');
    let wantRadius = 9;   // how far you want the camera; walls can bring it closer
    // God view: zoom out past the street (or press G) and the camera rises over the whole island; you can turn it
    // and watch everyone. Zoom back in (or G again) to return to your person.
    let god = false, godRadius = 520, godT = 0;
    let focusRadius = 38; thoughts.onFocus = p => { if (p) focusRadius = p.ai ? 60 : 38; };
    let watching = false;   // not signed in: you see the whole town at work from above, but you aren't in it
    const islandCentre = town.island ? V(town.island.center[0], 0, town.island.center[1]) : V(0, 0, 0);
    function setGod(on) {
      if (on === god || indoors || eyeView || (watching && !on)) return;
      god = on;
      camera.upperRadiusLimit = on ? 900 : 60; camera.lowerBetaLimit = on ? 0.12 : 0.2; camera.upperBetaLimit = on ? 1.25 : 1.5;
      if (on) { godRadius = 520; camera.beta = Math.min(camera.beta, 0.9); camera.alpha = Math.PI / 2; godT = 0; } else { wantRadius = 18; }   // from over the sea, looking at the village with the hills behind
      scene.fogDensity = on ? 0.3 / Math.max(400, godRadius) : 0.0024;
      camera.minZ = on ? 2.5 : 0.1;   // depth is finer far away when the near cut-off isn't tiny: no flicker from up high
      thoughts.show(on); $('godHint').style.display = on && !watching ? 'block' : 'none';
    }
    const zoom = by => {
      if (god && thoughts.focus) { focusRadius *= 1 + by * 0.0012; if (focusRadius > 130) { thoughts.focus = null; godRadius = Math.max(godRadius, 230); } focusRadius = Math.max(12, focusRadius); return; }
      if (god) { godRadius = Math.max(watching ? 95 : 60, Math.min(900, godRadius * (1 + by * 0.0012))); if (godRadius < 90) setGod(false); return; }
      wantRadius = Math.max(2.5, Math.min(indoors ? 4.5 : 61, wantRadius * (1 + by * 0.0012)));
      if (!indoors && wantRadius >= 60.5 && by > 0) setGod(true);
    };
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY); }, { passive: false });
    const fingers = new Map(); let apart = 0;   // two fingers on the town: pinch to zoom
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { fingers.set(e.pointerId, [e.clientX, e.clientY]); apart = 0; } });
    canvas.addEventListener('pointermove', e => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size !== 2) return;
      const [p, q] = [...fingers.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (apart) zoom((apart - d) * 4);
      apart = d;
    });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { fingers.delete(e.pointerId); apart = 0; });
    camera.attachControl(canvas, true);
    Object.assign(camera.inputs.attached.pointers, { multiTouchPanAndZoom: false, multiTouchPanning: false, pinchZoom: false });   // the pinch above does it
    let dragging = false, lastDrag = -10, time = 0;
    canvas.addEventListener('pointerdown', () => { dragging = true; });
    addEventListener('pointerup', () => { dragging = false; lastDrag = time; });

    // eye view (press C): a camera at your eyes, with your arms in front of you
    const eyes = new BABYLON.UniversalCamera('eyes', built.spawn.add(V(0, 1.62, 0)), scene);
    eyes.minZ = 0.05; eyes.maxZ = 5000; eyes.fov = 1.05; eyes.inputs.clear();
    let eyeView = false, pitch = 0.05, bodyHidden = false;
    const filmCam = new BABYLON.TargetCamera('film', V(0, 2, 0), scene); filmCam.minZ = 0.05; filmCam.maxZ = camera.maxZ;
    const arms = new BABYLON.TransformNode('arms', scene); arms.parent = eyes;
    const sleeveMat = new BABYLON.StandardMaterial('sleeve', scene); sleeveMat.diffuseColor = C('#8cb3e6'); sleeveMat.specularColor = BABYLON.Color3.Black();
    const skinMat = new BABYLON.StandardMaterial('handSkin', scene); skinMat.diffuseColor = C('#8c5c3b'); skinMat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
    const armParts = [-1, 1].map(side => {
      const a = new BABYLON.TransformNode('arm', scene); a.parent = arms;
      const sleeve = BABYLON.MeshBuilder.CreateCylinder('sleeve', { height: 0.42, diameterTop: 0.09, diameterBottom: 0.11, tessellation: 10 }, scene);
      sleeve.material = sleeveMat; sleeve.parent = a; sleeve.rotation.x = Math.PI / 2; sleeve.position.z = 0.12;
      const hand = BABYLON.MeshBuilder.CreateSphere('hand', { diameter: 0.1, segments: 8 }, scene);
      hand.material = skinMat; hand.parent = a; hand.scaling = V(0.8, 0.55, 1.2); hand.position.z = 0.37;
      const wrist = BABYLON.MeshBuilder.CreateCylinder('wrist', { height: 0.08, diameter: 0.075, tessellation: 8 }, scene);
      wrist.material = skinMat; wrist.parent = a; wrist.rotation.x = Math.PI / 2; wrist.position.z = 0.32;
      for (const m of [sleeve, hand, wrist]) { m.isPickable = false; m.renderingGroupId = 1; }
      a.position = V(side * 0.2, -0.27, 0.12); a.rotation = V(0.12, -side * 0.12, 0);
      return { a, side };
    });
    scene.setRenderingAutoClearDepthStencil(1, true);   // the arms are drawn on top, so they never go into walls
    arms.setEnabled(false);
    function setEyeView(on) {
      eyeView = on;
      scene.activeCamera = on ? eyes : camera;
      arms.setEnabled(on);
      for (const m of you.holder.getChildMeshes()) m.isVisible = !on;
      $('help').textContent = on
        ? '↑ walk · ← → turn · drag to look up and down · Shift run · Space jump · C back to the normal view'
        : '↑ walk · ↓ back · ← → turn · Shift run · Space jump · C eye view · M map · drag to look around · scroll to zoom · E talk';
    }
    let lookAt = null;
    canvas.addEventListener('pointermove', e => {
      if (!eyeView || !(e.buttons & 1)) { lookAt = null; return; }
      if (lookAt && lookAt[2] === e.pointerId) {
        heading += (e.clientX - lookAt[0]) * 0.004;
        pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - lookAt[1]) * 0.003));
      }
      lookAt = [e.clientX, e.clientY, e.pointerId];
    });
    canvas.addEventListener('pointerdown', e => { lookAt = [e.clientX, e.clientY, e.pointerId]; });

    // the finishing look
    if (T.light) {   // the same colours, without the extra full-screen passes
      const ip = scene.imageProcessingConfiguration; ip.toneMappingEnabled = true; ip.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES; ip.exposure = 1.1; ip.contrast = 1.15;
    } else try {
      const pipe = new BABYLON.DefaultRenderingPipeline('look', true, scene, [camera, eyes, filmCam]);
      pipe.samples = strong ? 4 : 1; pipe.fxaaEnabled = true;
      pipe.bloomEnabled = true; pipe.bloomThreshold = 0.9; pipe.bloomWeight = 0.18; pipe.bloomScale = 0.5;
      pipe.imageProcessingEnabled = true; pipe.imageProcessing.toneMappingEnabled = true;
      pipe.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
      pipe.imageProcessing.exposure = 1.1; pipe.imageProcessing.contrast = 1.15;
      pipe.sharpenEnabled = strong; if (strong) pipe.sharpen.edgeAmount = 0.2;
    } catch (e) { console.warn('No post effects', e); }
    if (strong) {
      try { const ao = new BABYLON.SSAO2RenderingPipeline('ao', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [camera, eyes, filmCam], true); ao.radius = 1.6; ao.totalStrength = 1.1; ao.samples = 16; ao.maxZ = 120; if (scene.geometryBufferRenderer) scene.geometryBufferRenderer.renderTransparentMeshes = false; }   // see-through name tags must not cast a grey box
      catch (e) { console.warn('No ambient occlusion', e); }
    }

    // controls: arrows (or W A S D), Shift to run, Space to jump, E to talk
    const keys = {};
    let jump = false;
    addEventListener('keydown', e => {
      if (e.target && e.target.tagName === 'INPUT') return;   // typing in a box, not playing
      if (god && e.code === 'Escape' && thoughts.focus) { thoughts.focus = null; return; }
      if (watching) { if (e.code === 'KeyR') resetView(); return; }   // no walking, talking, tablets or phone from up here
      if (typeof guide !== 'undefined' && guide.key(e.code)) { e.preventDefault(); return; }
      keys[e.code] = true;
      if (e.code === 'Space') { jump = true; e.preventDefault(); }
      if (e.code === 'KeyE') talk();
      if (e.code === 'KeyR' && playing) resetView();
      if (e.code === 'KeyF' && playing && !god) toggleRide();
      if (e.code === 'KeyM' && map) map.toggle();
      if (e.code === 'KeyC') setEyeView(!eyeView);
      if (e.code === 'KeyG' && playing) setGod(!god);
      if (e.code === 'KeyP' && playing) togglePhone(!phoneOpen, atThreads() ? 'threads' : undefined);   // at Town Threads, the phone opens on its chat
      if (e.code === 'Escape' && tabOpen) closeTab(); else if (e.code === 'Escape' && map.open) map.toggle();
      if (e.code === 'KeyT' && playing) { if (tabOpen) closeTab(); else { const k = indoors ? nearestTablet(2.6) : atThreads() ? ({ selvi: 'threadsOwner', kumar: 'threadsStaff' }[threadsPerson()] || 'threads') : null; if (k) showTab(k); } }
      if (e.code === 'Tab' && playing) { guide.toggle(); e.preventDefault(); }
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', e => { keys[e.code] = false; });
    const pad = { x: 0, y: 0 };
    new T.TouchControls(() => {
      const st = { playing: playing && !watching, busy: !!tabOpen || phoneOpen || talkTo.isOpen || guide.isOpen || map.open, god, eyes: eyeView, riding, indoors };
      if (!st.playing || god) return st;
      if (indoors) {
        const who = [['Raja', inside.raja], ['Mani', inside.boy], ['Selvam', inside.selvam]].find(([, p]) => p.holder.isEnabled() && near(p.holder.position, 2.3)), k = nearestTablet(2.6);
        if (who) st.act = [`Talk to ${who[0]}`, 'KeyE']; else if (near(inside.counter, 2.4)) st.act = ['Talk to Annachi', 'KeyE'];
        if (k) st[st.act ? 'act2' : 'act'] = [k === 'annachi' ? "Annachi's tablet" : k === 'raja' ? 'Packing tablet' : k === 'delivery' ? 'Delivery tablet' : 'Godown tablet', 'KeyT'];
      } else if (riding) st.act = ['Get off', 'KeyF'];
      else if (near(ev.position, 3)) st.act = ['Ride the scooter', 'KeyF'];
      else if (atThreads()) { const who = threadsPerson(); st.act = who ? [`Talk to ${who === 'selvi' ? 'Selvi' : 'Kumar'}`, 'KeyE'] : ['Town Threads', 'KeyT']; }
      return st;
    }, pad, on => { keys.ShiftLeft = on; }, () => { jump = true; });
    if (T.isTouch) $('godHint').textContent = 'God view · tap a dot to see their thoughts · drag to turn · pinch to zoom';
    let sayTimer = 0;
    const near = (p, r) => p && BABYLON.Vector3.Distance(you.holder.position, p) < r;
    function bubble(html) {
      $('say').style.display = 'block'; $('say').innerHTML = html;
      clearTimeout(sayTimer); sayTimer = setTimeout(() => { $('say').style.display = 'none'; }, 6000);
    }
    // move you somewhere else (through a door), with a short fade, GTA-style
    let moves = 0;
    function moveTo(spot, newHeading, goingIn) {
      const fade = $('fade'), mine = ++moves; fade.style.opacity = 1;
      setTimeout(() => {
        if (mine !== moves) return;   // you were sent somewhere else in the meantime
        if (body) {
          body.disablePreStep = false;
          capsule.position.copyFrom(spot.add(V(0, 0.95, 0)));
          body.setLinearVelocity(V(0, 0, 0));
          setTimeout(() => { if (mine !== moves) return; capsule.position.copyFrom(spot.add(V(0, 0.95, 0))); body.setLinearVelocity(V(0, 0, 0)); }, 60);
          setTimeout(() => { if (mine === moves) body.disablePreStep = true; }, 250);
        }
        you.holder.position.copyFrom(spot);
        heading = newHeading;
        camera.target.copyFrom(spot.add(V(0, 1.5, 0)));
        camera.alpha = Math.atan2(-Math.cos(heading), -Math.sin(heading));
        camera.upperRadiusLimit = goingIn ? 4.5 : 60; wantRadius = goingIn ? 3.6 : 9; camera.radius = wantRadius; camera.upperBetaLimit = goingIn ? 1.35 : 1.5;

        if (typeof guide !== 'undefined') guide.jumpTo(spot);
        setTimeout(() => { fade.style.opacity = 0; }, 150);
      }, 350);
    }
    const goIn = () => moveTo(inside.spawn, Math.atan2(-built.outDir.x, -built.outDir.z), true);
    const goOut = () => moveTo(inside.outside, Math.atan2(built.outDir.x, built.outDir.z), false);
    const onBridge = (x, z) => {   // inside the bridge's strip
      const Bd = town.island && town.island.bridge; if (!Bd) return false;
      const [ax, az] = Bd.from, [bx, bz] = Bd.to, vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz, t = ((x - ax) * vx + (z - az) * vz) / L2;
      if (t < -0.05 || t > 1.05) return false;
      return Math.abs(((x - ax) * vz - (z - az) * vx) / Math.sqrt(L2)) < Bd.width / 2 + 0.5;
    };
    const groundAt = (x, z) => {   // the land's height there, or the bridge deck's
      let g = island ? island.height(x, z) : 0; const Bd = town.island && town.island.bridge;
      if (Bd && onBridge(x, z)) { const [ax, az] = Bd.from, [bx, bz] = Bd.to, vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); g = Math.max(g, 0.05 + Bd.rise * Math.sin(Math.PI * t)); }
      return Math.max(g, 0);
    };
    function resetView() {   // back to the normal camera: behind you at the usual distance (or the full island in god view)
      if (god) { thoughts.focus = null; godRadius = watching ? 230 : 520; camera.beta = 0.9; camera.alpha = Math.PI / 2; godT = 0; return; }
      if (eyeView) setEyeView(false);
      wantRadius = indoors ? 3.6 : 9; camera.radius = wantRadius; camera.beta = indoors ? 1.2 : 1.15; lastDrag = -99;
    }
    function placeAt(spot) {   // move you there at once (the physics body needs telling, like moveTo)
      if (!body) { you.holder.position.copyFrom(spot); return; }
      body.disablePreStep = false;
      capsule.position.copyFrom(spot.add(V(0, 0.95, 0))); body.setLinearVelocity(V(0, 0, 0));
      setTimeout(() => { capsule.position.copyFrom(spot.add(V(0, 0.95, 0))); body.setLinearVelocity(V(0, 0, 0)); }, 40);
      setTimeout(() => { body.disablePreStep = true; }, 200);
    }
    // while riding, bend both arms so the hands hold the handlebar grips (a small two-bone reach, done after the walk animation)
    const aimBone = (node, from, to) => {
      const cur = to.subtract(from); if (cur.lengthSquared() < 1e-6) return;
      return cur.normalize();
    };
    function turnBoneTo(node, child, target) {   // worked out in the parent's own space (the model's root is mirrored, so world rotations can't be trusted)
      const parent = node.parent; if (!parent) return;
      parent.computeWorldMatrix(true);
      const inv = parent.getWorldMatrix().clone().invert();
      const tl = BABYLON.Vector3.TransformCoordinates(target, inv);
      const q = node.rotationQuaternion || BABYLON.Quaternion.FromEulerVector(node.rotation);
      const cur = new BABYLON.Vector3(); child.position.rotateByQuaternionToRef(q, cur);
      const want = tl.subtract(node.position);
      if (cur.lengthSquared() < 1e-8 || want.lengthSquared() < 1e-8) return;
      cur.normalize(); want.normalize();
      const dq = new BABYLON.Quaternion(); BABYLON.Quaternion.FromUnitVectorsToRef(cur, want, dq);
      node.rotationQuaternion = dq.multiply(q);
      node.computeWorldMatrix(true); child.computeWorldMatrix(true);
    }
    function holdBars() {
      const B = you.bones; if (!B) return;
      ev.computeWorldMatrix(true);
      const right = V(Math.cos(heading), 0, -Math.sin(heading));
      for (const side of ['left', 'right']) {
        const arm = B[side + 'arm'], fore = B[side + 'forearm'], hand = B[side + 'hand'];
        if (!arm || !fore || !hand) continue;
        arm.computeWorldMatrix(true);
        const sx = BABYLON.Vector3.Dot(arm.getAbsolutePosition().subtract(you.holder.position), right) > 0 ? 1 : -1;
        const grip = BABYLON.Vector3.TransformCoordinates(V(sx * 0.27, 1.22, 0.34), ev.getWorldMatrix());   // each hand to the grip on its own side
        const sh = arm.getAbsolutePosition(), mid = sh.add(grip).scale(0.5).add(right.scale(sx * 0.09)).add(V(0, -0.08, 0));
        try { turnBoneTo(arm, fore, mid); turnBoneTo(fore, hand, grip); } catch (e) { you.bones = null; }
      }
    }
    // people and the parked scooter are solid: you slide around them, and if one walks into you, you are nudged aside
    const solids = [];
    function gatherSolids() {
      solids.length = 0;
      const person = p => { if (p && p.holder.isEnabled()) solids.push([p.holder.position, 0.3]); };
      if (indoors) { [inside.annachi, inside.raja, inside.boy, inside.selvam, inside.driver, ...inside.customers].forEach(person); return; }
      for (const w of walkers) person(w.p);
      standing.forEach(person); person(inside.selvam); person(inside.driver); person(inside.boy);
      if (!riding) for (const k of [-0.6, 0, 0.55]) solids.push([ev.position.add(V(Math.sin(ev.rotation.y) * k, 0, Math.cos(ev.rotation.y) * k)), 0.3]);
    }
    function onGround() {   // something solid right under your feet: no second jump in the air
      const p = capsule.position;
      if (!indoors && p.y - 0.875 - groundAt(p.x, p.z) < 0.3) return true;
      return scene.getPhysicsEngine().raycast(p.add(V(0, -0.9, 0)), p.add(V(0, -1.15, 0))).hasHit;
    }
    function keepOff(flat, mine) {
      gatherSolids();
      const me = capsule.position; let x = flat.x, z = flat.z;
      for (const [p, r] of solids) {
        if (Math.abs(p.y - (me.y - 0.875)) > 1.6) continue;
        let dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz); const gap = d - r - mine;
        if (gap > 0.06 + Math.hypot(flat.x, flat.z) * 0.02) continue;
        if (d < 0.01) { dx = 1; dz = 0; d = 1; }
        dx /= d; dz /= d;
        const into = x * dx + z * dz, out = gap < 0 ? Math.min(2.5, -gap * 8) : 0;   // never towards them; gently out if overlapping
        if (into < out) { x += dx * (out - into); z += dz * (out - into); }
      }
      return V(x, 0, z);
    }
    function toggleRide() {
      if (riding) {   // step off to the side, so you're clearly standing next to it
        riding = false; ev.rotation.z = 0;   // parked where it stands, wheels on the surface
        const off = ev.position.add(V(-Math.cos(heading), 0, Math.sin(heading)).scale(1.3));
        placeAt(off);
        return;
      }
      if (indoors || BABYLON.Vector3.Distance(you.holder.position, ev.position) > 3) return;
      riding = true;
      placeAt(ev.position);
      heading = ev.rotation.y;
    }
    function talk() {
      if (indoors) {
        for (const [who, p, greet] of [
          ['raja', inside.raja, `Vanakkam ${visitor.name}! Naan Raja, packing ellam naan dhaan. Enna therinjikkanum?`],
          ['mani', inside.boy, `Vanakkam ${visitor.name}! Naan Mani, delivery boy. Kelunga!`],
          ['selvam', inside.selvam, `Vaanga ${visitor.name}! Naan Selvam, indha godown en poruppu. Enna venum?`]]) {
          if (p.holder.isEnabled() && near(p.holder.position, 2.3)) { talkTo.open(who, greet, 'inside Annachi Kadai'); return; }
        }
        const k = nearestTablet(1.8);
        if (k && k !== 'annachi') { showTab(k); return; }
        if (near(inside.counter, 2.4)) talkTo.open('annachi', `Vaanga ${visitor.name}! Enna venum? Arisi, paruppu, ennai… ellam irukku.`);
        return;
      }
      const at = threadsPerson();
      if (at === 'selvi') talkTo.open('selvi', `Vaanga ${visitor.name}! Naan Selvi, indha kadai en kadai. Enna therinjikkanum?`, 'inside Town Threads');
      else if (at === 'kumar') talkTo.open('kumar', `Vaanga ${visitor.name}! Naan Kumar, salesman. Kelunga!`, 'inside Town Threads');
    }
    const threadsPerson = () => atThreads() && built.threadsPeople
      ? Object.keys(built.threadsPeople).find(k => near(built.threadsPeople[k], 3.2)) : null;   // Selvi or Kumar, across their counter from you

    const visitor = { id: 'W-' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(36).padStart(2, '0')).join(''), name: 'Visitor' };
    const talkTo = new T.Talk(visitor);
    talkTo.onClose = () => canvas.focus();
    const map = new T.Map(built, town); if (island) setTimeout(() => map.paintLand(island.height), 1500);
    map.onPick = (x, z, name) => {
      if (watching) return;
      if (riding) toggleRide(); if (god) setGod(false);
      if (name) { $('where').textContent = 'Going to ' + name; }
        // go to the nearest street to where you clicked
      let best = null, bd = Infinity;
      for (const r of Object.values(built.roads)) for (const p of r.pts) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
      if (best) moveTo(V(best.x, 0, best.z), heading, false);
    };
    let mapFailed = false;
    map.update(built.spawn, Math.atan2(built.spawnDir.x, built.spawnDir.z));   // draw it once straight away
    let playing = false;
    // the people's skin and clothes are pictures (~4 MB) that keep loading after the shapes: wait for them, so nobody shows up
    // black on a slow phone, but never more than 25 seconds
    status('Dressing the people…');
    await Promise.race([new Promise(r => BABYLON.Texture.WhenAllReady(Object.values(people.texs || {}), r)), new Promise(r => setTimeout(r, 25000))]);
    $('go').disabled = false; status('Walk into the town');
    document.body.classList.remove('loading');   // the town is built: now the welcome box, with your sign-in
    try { const saved = localStorage.getItem('town.look'); const el = saved && document.querySelector(`input[name=look][value=${saved}]`); if (el) el.checked = true; } catch (e) {}
    const mayEnter = () => !(T.auth && T.auth.enabled) || T.auth.valid();   // walking in needs a signed-in Google account (where sign-in is set up)
    function startPanel() {
      const full = room && !room.open, closed = !!(room && room.closed), ok = mayEnter() && !full;
      $('fullBox').style.display = full ? 'block' : 'none'; $('queueBtn').style.display = full && !closed ? 'block' : 'none';
      if (closed) $('fullBox').textContent = 'The town is resting for now: its AI budget for the month is used up. You can still watch it from above.';
      else if (full) $('fullBox').textContent = `The town is full right now: all ${room.places} visitors are inside. Watch from above while you wait in line; we'll call you when it's your turn.`;
      $('go').style.display = ok ? '' : 'none'; $('watch').style.display = full && !closed ? 'none' : '';
      for (const id of ['nameBox', 'lookBox']) $(id).style.display = ok ? '' : 'none';
      $('signinBox').style.display = ok || full ? 'none' : 'block';   // no sign-in while there is no room
      if (!ok && !full) T.auth.render($('signinSlot'));
    }
    // the town holds only so many visitors, each for a limited time (the brain decides; see brain/door.py)
    let room = null, waiting = false, timeUp = 0, until = 0, checkAt = 0, doorBusy = false;
    async function lookAtDoor() {
      if (doorBusy || (playing && !watching)) return;
      doorBusy = true; const d = await talkTo.door(waiting); doorBusy = false;
      if (playing && !watching) return;
      const was = room && room.open; room = d;
      if (watching) showWatch(!was && d && d.open);
      else if (!d || was !== d.open || !room.shown) { if (room) room.shown = true; startPanel(); }
    }
    setInterval(lookAtDoor, 5000);
    function showWatch(justOpened) {
      const full = room && !room.open, yourTurn = waiting && room && room.open;
      const closed = !!(room && room.closed);
      $('turn').textContent = closed ? 'The town is resting for now: its AI budget for the month is used up. Enjoy the view.' : yourTurn ? "It's your turn! Your place is kept for 2 minutes." : full && waiting && room.position ? `You are number ${room.position} in line. We'll call you here.`
        : (Date.now() - timeUp < 30000 ? 'Your time in town is up, so others get a turn. Nandri, marubadiyum vaanga! ' : '') + (full ? `The town is full (${room.places} visitors inside).` : '');
      $('turn').className = yourTurn ? 'yours' : '';
      $('enter').style.display = !full && mayEnter() ? '' : 'none'; $('join').style.display = full && !waiting && !closed ? '' : 'none';
      const ask = !full && !mayEnter(); $('watchSignin').style.display = ask ? '' : 'none';
      if (ask && !$('watchSignin').childElementCount) T.auth.render($('watchSignin'));
      if (yourTurn && justOpened) try { document.title = 'Your turn! · Vetriverse'; } catch (e) {}
    }
    function joinLine() { waiting = true; if (!watching) watch(); lookAtDoor(); }
    async function checkIn() {   // every 30 seconds while inside: keeps your place, and says how long you have left
      const d = await talkTo.enter();
      if (d && playing && !watching) { if (d.ok) until = Date.now() + d.seconds_left * 1000; else { if (d.closed) room = { ...(room || {}), open: false, closed: true }; sendUp(); } }
    }
    function tickVisit() {
      if (!playing || watching || !until) { $('timeLeft').style.display = $('leave').style.display = 'none'; return; }
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      $('timeLeft').style.display = $('leave').style.display = 'block'; $('timeLeft').className = s <= 120 ? 'panel soon' : 'panel';
      $('timeLeft').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left in town`;
      if (s === 0) return sendUp();
      if (Date.now() - checkAt > 30000) { checkAt = Date.now(); checkIn(); }
    }
    setInterval(tickVisit, 500);
    $('leave').onclick = () => { if (playing && !watching && until) sendUp(true); };   // leave before the time is up
    function sendUp(early) {   // the visit is over: close everything and go back to watching from above
      until = 0; talkTo.leave();
      if (talkTo.isOpen) talkTo.close(); if (phoneOpen) togglePhone(false); if (tabOpen) closeTab(); guide.tour = null; guide.close();
      if (riding) toggleRide(); if (eyeView) setEyeView(false);
      if (indoors) { indoors = false; camera.upperRadiusLimit = 60; camera.upperBetaLimit = 1.5; }
      moveTo(built.spawn.clone(), Math.atan2(built.spawnDir.x, built.spawnDir.z), false);
      for (const k in keys) keys[k] = false;
      $('keys').style.display = $('mapkeys').style.display = 'none'; $('timeLeft').style.display = $('leave').style.display = 'none';
      if (!early) timeUp = Date.now(); setTimeout(() => { room = null; watch(); }, 700);
    }
    addEventListener('pagehide', () => { if (playing && !watching && until) talkTo.leave(); });
    startPanel(); lookAtDoor();
    function watch() {
      watching = playing = true; document.body.classList.add('watching'); $('start').style.display = 'none'; $('watchBar').style.display = 'block'; $('minimap').style.display = 'block';
      showWatch(false);
      you.holder.setEnabled(false); setGod(true); resetView(); canvas.focus();
    }
    function stopWatching() {   // back to the start panel, to choose who you are and walk in
      watching = playing = false; document.body.classList.remove('watching'); setGod(false); you.holder.setEnabled(true); wantRadius = 9; $('watchBar').style.display = 'none'; $('minimap').style.display = 'none';
      $('start').style.display = ''; startPanel();
    }
    $('watch').disabled = false; $('watch').onclick = watch; $('queueBtn').onclick = $('join').onclick = joinLine; $('enter').onclick = stopWatching;
    window.addEventListener('town-signed-in', () => { if (watching) stopWatching(); else if (!playing) startPanel(); });
    // the news from below: what the townspeople and their agents are doing right now
    const news = [];
    function drawNews(events) {
      for (const e of events) if (e.kind !== 'talk') news.push(e.text);
      news.splice(0, news.length - 5);
      if (!watching) return;
      $('news').textContent = '';
      for (const t of news) { const li = document.createElement('li'); li.textContent = t; $('news').appendChild(li); }
      if (!news.length) $('news').textContent = 'Waiting for news from the shop…';
    }
    window.addEventListener('town-signed-in', e => { const n = e.detail && e.detail.name; if (n && !$('visitorName').value.trim()) $('visitorName').value = n.slice(0, 24); if (n && playing && visitor.name === 'Visitor') visitor.name = n.slice(0, 24); });
    $('go').onclick = async () => {
      if (!mayEnter()) return startPanel();
      $('go').disabled = true; const d = await talkTo.enter(); $('go').disabled = false;   // no answer means the brain is off: you can still walk around, but nobody can talk
      if (d && !d.ok) { room = { ...d, shown: true }; return startPanel(); }
      until = d ? Date.now() + d.seconds_left * 1000 : 0; checkAt = Date.now(); waiting = false; document.title = 'Vetriverse';
      let look = 'man'; try { look = document.querySelector('input[name=look]:checked').value; localStorage.setItem('town.look', look); } catch (e) {} restyle(look);
      visitor.name = ($('visitorName').value.trim() || 'Visitor').slice(0, 24); $('start').style.display = 'none'; playing = true; canvas.focus(); $('minimap').style.display = 'block'; $('mapkeys').style.display = 'block'; $('keys').style.display = 'flex';
      $('menuhint').onclick = () => guide.toggle(); guide.greet(); };
    $('resetView').onclick = () => { resetView(); canvas.focus(); };
    // Vetri, the AI agent, as a guide drone: press Tab or tap it
    let menuBW = null, slow = 1;
    // the guided tour has its own camera: it frames the person or place being talked about, above the text card, on any screen
    let filming = null, filmTimer = 0;
    const SHOTS = { counter: [4.0, 1.75, 1.7, 4.6, 1.5, 4.3], packing: [3.0, 1.8, 15.6, 5.0, 1.35, 17.6], rack: [4.3, 1.75, 16.2, 7.4, 1.05, 14.3], godown: [-6.2, 1.8, 24.6, 3.4, 1.4, 23.9] };
    const showYou = on => { for (const m of you.holder.getChildMeshes()) m.isVisible = on; };
    const frameShot = () => {
      const [x, y, z, lx, ly, lz] = SHOTS[filming], tall = innerHeight > innerWidth;
      filmCam.fov = tall ? 1.05 : 0.85; filmCam.position.copyFrom(inside.L(x, y, z)); filmCam.setTarget(inside.L(lx, ly, lz));
      if (innerHeight < 500 && !tall) filmCam.rotation.y -= Math.atan(Math.tan(filmCam.fov / 2) * innerWidth / innerHeight * 0.5);   // a phone held sideways: the card is on the left, the picture on the right
      else filmCam.rotation.x += filmCam.fov * (tall ? 0.17 : 0.14);
    };
    const film = place => {
      clearTimeout(filmTimer);
      if (!place) { if (filming) { filming = null; inside.tourBags = 0; document.body.classList.remove('filming'); scene.activeCamera = camera; showYou(true); } return; }
      filmTimer = setTimeout(() => { filming = place; inside.tourBags = 8; document.body.classList.add('filming'); showYou(false); frameShot(); scene.activeCamera = filmCam; }, 330);   // while the screen is dark
    };
    const guide = new T.Guide(scene, built, {
      film,
      filmSpot: () => {   // where Vetri floats in the picture: top right, always in view
        if (!filming) return null;
        const d = 1.5, up = Math.tan(filmCam.fov / 2) * d, side = up * innerWidth / innerHeight, tall = innerHeight > innerWidth;
        return { at: BABYLON.Vector3.TransformCoordinates(V(side * (tall ? 0.6 : innerHeight < 500 ? 0.8 : 0.5), up * (innerHeight < 500 ? 0.3 : 0.5), d), filmCam.getWorldMatrix()), size: tall ? 0.24 : 0.42 };
      },
      name: () => (visitor.name === 'Visitor' ? '' : visitor.name),
      goSpot: place => {   // stand where that step happens, facing it
        const [x, z, fx, fz] = { counter: [4.4, 1.75, 4.6, 3.6], packing: [3.7, 16.3, 5.3, 18.2], rack: [5.4, 14.6, 7.6, 14.85], godown: [-4.6, 24.6, 3.4, 23.6] }[place];
        const at = inside.L(x, 0.06, z), to = inside.L(fx, 0.06, fz);
        if (riding) toggleRide(); if (eyeView) setEyeView(false); if (god) setGod(false);
        moveTo(at, Math.atan2(to.x - at.x, to.z - at.z), true); camera.beta = 1.32;
      },
      tablet: key => { document.body.classList.toggle('film', !!key); if (key) showTab(key); else if (tabOpen) closeTab(); },
      lorry: () => inside.stageLorry(),
      phone: () => togglePhone(true),
      counter: () => { guide.actions.goSpot('counter'); setTimeout(talk, 1200); },
      goInsideShop: () => { if (!indoors) goIn(); },
      goToThreads: () => {   // out in front of Town Threads, facing it, then look in
        if (!built.threads) return;
        moveTo(built.threads, Math.atan2(built.threadsIn.x, built.threadsIn.z), false);
        setTimeout(() => showTab('threads'), 700);
      },
      threadsSpot: at => { if (!built.threadsSpots) return; const d = (built.threadsFace || {})[at] || built.threadsIn; moveTo(built.threadsSpots[at], Math.atan2(d.x, d.z), false); },   // the Town Threads tour
      threadsTablet: () => showTab('threads'),
      messageThreads: () => { closeTab(); togglePhone(true, 'threads'); },
      goOutside: () => { if (indoors) goOut(); },
      askGuide: () => talkTo.open('guide', `Welcome ${visitor.name}! Ask me anything about this town, or how I help in its shops.`, indoors ? 'inside Annachi Kadai' : 'on the bazaar road'),
      menuOpened: () => {   // black and white, slow motion, like GTA
        if (!menuBW) { menuBW = new BABYLON.BlackAndWhitePostProcess('menuBW', 1.0, scene.activeCamera); menuBW.degree = 0.9; }
        slow = 0.15; scene.animationTimeScale = 0.15; $('vignette').style.opacity = 1;
      },
      menuClosed: () => {
        film(null);
        if (menuBW) { menuBW.dispose(); menuBW = null; }
        slow = 1; scene.animationTimeScale = 1; $('vignette').style.opacity = 0; canvas.focus();
      },
    });

    // a counter order: Annachi turns to his tablet and tells Vetri; Vetri bills it and sends it to Raja's queue
    window.addEventListener('vetri-bill', e => {
      const b = e.detail, TA = { 'Toor dal': 'thuvaram paruppu', 'Ponni rice': 'ponni arisi', 'Idli rice': 'idli arisi', 'Sugar': 'sakkarai', 'Rava': 'ravai',
        'Sunflower oil 1L': 'sunflower ennai', 'Groundnut oil 1L': 'kadalai ennai', 'Coconut': 'thengai', 'Tea powder 250g': 'tea thool', 'Nila milk 500 ml': 'Nila paal' };
      const items = b ? b.lines.map(l => `${TA[l.name] || l.name} ${l.qty} ${l.unit === 'kg' ? 'kilo' : l.unit}`).join(', ') : 'indha bill';
      inside.speak('annachi', `Vetri, counter order: ${items}.`);
      setTimeout(() => inside.speak('vetri_counter', `Seri Annachi${b ? `, ₹${b.total}` : ''}. Raja-kku anuppitten.`), 1800);
      setTimeout(() => inside.serve(visitor.name), 2600);
    });

    // ---- the shop's tablets: click one, or stand near it and press T, to see its full view ----
    let lastViews = null, tabOpen = null;
    const TAB_NAMES = { annachi: "Annachi's tablet · Vetri at work", raja: "Raja's packing tablet", delivery: 'Delivery tablet · the bag rack', godown: 'Godown tablet · lorry bill and stock', threads: 'Town Threads · the textile shop',
      threadsCustomer: "Town Threads' WhatsApp · Vetri answers the customers", threadsStaff: "Kumar's tablet · the salesman asks Vetri what's in stock", threadsOwner: "Selvi's tablet · the owner's view" };
    const THREADS_SCREEN = { threads: '', threadsCustomer: '#whatsapp', threadsStaff: '#shelves', threadsOwner: '#owner' };   // the guided tour opens each person's own screen
    const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // Vetri's real screens from Episode 1 run next to the brain. When they're up, a tablet opens the real app.
    const SCREENS = window.TOWN_BRAIN || 'http://127.0.0.1:8766', ROUTE = { annachi: '/owner', raja: '/packing', delivery: '/delivery' };
    let screensUp = false, tabFrame = false, screensAt = -Infinity;   // -Infinity: the first check always runs
    function checkScreens() {
      if (performance.now() - screensAt < 8000) return; screensAt = performance.now();
      fetch(SCREENS + '/healthz', { mode: 'no-cors', cache: 'no-store' }).then(() => { screensUp = true; }, () => { screensUp = false; });
    }
    checkScreens();
    // each tablet's app is loaded once and then kept (hidden when closed), so opening it again is instant
    const frames = {};
    // the Shop floor screen asks Vetri through this page, which holds the visitor's sign-in (see the shop's app.js)
    window.addEventListener('message', async e => {
      const d = e.data || {};
      const f = Object.entries(frames).find(([k, g]) => k in THREADS_SCREEN && g.contentWindow === e.source);
      if (!f || typeof d.threadsAsk !== 'string' || typeof d.id !== 'string') return;
      const answer = await talkTo.askShop(d.threadsAsk.slice(0, 400));
      if (answer.signIn && T.auth && T.auth.enabled) T.auth.prompt();
      e.source.postMessage({ id: d.id, threadsAnswer: answer }, new URL(f[1].src).origin);
    });
    function frameFor(key, url) {
      let f = frames[key];
      if (f && f.dataset.url === url) return f;
      if (f) f.remove();
      f = frames[key] = document.createElement('iframe');
      f.title = TAB_NAMES[key]; f.dataset.url = url; f.src = url; f.style.display = 'none';
      f.onload = () => { f.dataset.ready = '1'; if (tabOpen === key) $('tabLoading').style.display = 'none'; };
      $('tabFrames').appendChild(f);
      return f;
    }
    function showTab(key) {
      const brain = window.TOWN_BRAIN || 'http://127.0.0.1:8765';
      const appUrl = key in THREADS_SCREEN ? brain + '/threads/' + THREADS_SCREEN[key] : key === 'godown' ? (lastViews ? brain + '/godown' : null) : (screensUp ? SCREENS + ROUTE[key] : null);
      if (appUrl) {
        tabOpen = key; tabFrame = true;
        $('tabView').classList.add('app');
        $('tabBody').style.display = 'none'; $('tabFrames').style.display = 'block';
        const f = frameFor(key, appUrl);
        for (const [k, g] of Object.entries(frames)) g.style.display = k === key ? 'block' : 'none';
        $('tabLoading').style.display = f.dataset.ready ? 'none' : 'grid';
        $('tabView').style.display = 'block';
        return;
      }
      tabFrame = false; $('tabView').classList.remove('app');
      $('tabBody').style.display = ''; $('tabFrames').style.display = 'none';
      tabOpen = key;
      const v = lastViews, body = $('tabBody');
      let h = `<h2>${esc(TAB_NAMES[key])}</h2>`;
      if (!v) {
        h += window.TOWN_BRAIN ? '<div class="sub">Connecting…</div><p>The shop is taking a moment to answer. Close this and open it again in a few seconds.</p>' : '<div class="sub">Not connected</div><p>This tablet shows the real shop when the town brain is running. Double-click <b>start-brain.command</b> in the brain folder, then wait a few seconds.</p>';
      } else if (key === 'godown') {
        const L = v.lorry || {};
        h += '<div class="sub">The camera over the shutter lets Vetri count every carton Selvam carries in. Then Selvam comes to this tablet and tells Vetri what the cartons are; Vetri checks the count against the camera and records the stock.</div>';
        h += '<h3>The lorry</h3>' + (L.here ? '<table>' + L.bill.map((b, i) => `<tr class="${i < L.done.length ? 'ok' : ''}"><td>${i < L.done.length ? (L.phase === 'done' ? '✓ recorded' : '✓ counted on camera') : '○ on the lorry'}</td><td>${i < L.done.length && L.phase !== 'done' ? 'carton ' + (i + 1) : esc(b)}</td></tr>`).join('') + '</table>'
          : `<p class="muted">Not here. Next one in about ${Math.max(1, Math.round((L.next_in || 300) / 60))} min.</p>`);
        h += '<h3>Running lowest</h3><table>' + (v.low || []).map(x => `<tr class="${x.percent < 60 ? 'warn' : ''}"><td>${esc(x.name)}</td><td>${esc(x.have)}</td><td>${x.percent}% of a full shelf</td></tr>`).join('') + '</table>';
      } else if (key === 'annachi') {
        const a = v.annachi;
        h += `<div class="sub">Vetri, the AI order agent, reads every WhatsApp message and counter order, checks stock and makes the bill. ${a.orders_today} orders · ${esc(a.sales_today)} today.</div>`;
        h += `<h3>Vetri right now</h3><p>${esc(a.now)}</p>`;
        h += `<h3>Needs Annachi's okay</h3>` + (a.needs_you.length ? a.needs_you.map(n => `<p class="warn">${esc(n)}</p>`).join('') : '<p class="muted">Nothing. Vetri has it handled.</p>');
        h += '<h3>Latest orders</h3><table><tr><th>Order</th><th>Customer</th><th>From</th><th>Items</th><th>Total</th><th>Status</th></tr>'
          + a.orders.map(o => `<tr><td>${esc(o.order)}</td><td>${esc(o.name)}</td><td>${esc(o.from)}</td><td>${esc(o.items)}</td><td>${esc(o.total)}</td><td>${esc(o.status)}</td></tr>`).join('') + '</table>';
      } else if (key === 'raja') {
        const r2 = v.raja;
        h += '<div class="sub">Vetri sends Raja each billed order as a pick list: what to take and from which shelf.</div>';
        if (r2.packing) {
          h += `<h3>Packing ${esc(r2.packing.order)} for ${esc(r2.packing.name)}</h3><table><tr><th></th><th>Item</th><th>Qty</th><th>Shelf</th></tr>`
            + r2.packing.lines.map(l => `<tr class="${l.state === 'packed' ? 'ok' : ''}"><td>${l.state === 'packed' ? '✓' : '○'}</td><td>${esc(l.item)}</td><td>${esc(l.qty)}</td><td>${esc(l.shelf)}</td></tr>`).join('') + '</table>';
        } else h += '<h3>Packing</h3><p class="muted">Nothing to pack right now.</p>';
        h += '<h3>Waiting to be packed</h3>' + (r2.waiting.length ? '<table>' + r2.waiting.map(w => `<tr><td>${esc(w.order)}</td><td>${esc(w.name)}</td><td>${w.items} items</td></tr>`).join('') + '</table>' : '<p class="muted">No one waiting.</p>');
      } else {
        const d = v.delivery;
        h += '<div class="sub">Packed bags wait on the rack in order. Mani, the delivery boy, takes every waiting bag in one trip, and the next trip starts when he is back.</div>';
        h += '<h3>On the rack</h3>' + (d.rack.length ? '<table>' + d.rack.map((o, i) => `<tr><td>${i + 1}</td><td>${esc(o.order)}</td><td>${esc(o.name)}</td><td>${o.counter ? 'collect at the counter' : esc(o.area)}</td></tr>`).join('') + '</table>' : '<p class="muted">The rack is empty.</p>');
        h += '<h3>On the road</h3>' + (d.on_road.length ? '<table>' + d.on_road.map(o => `<tr><td>${esc(o.order)}</td><td>${esc(o.name)}</td><td>${esc(o.area)}</td><td>about ${o.minutes_left} min left</td></tr>`).join('') + '</table>' : '<p class="muted">Mani is in the shop.</p>');
        h += '<h3>Delivered</h3>' + (d.delivered.length ? '<table>' + d.delivered.map(o => `<tr class="ok"><td>${esc(o.order)}</td><td>${esc(o.name)}</td><td>${esc(o.area)}</td></tr>`).join('') + '</table>' : '<p class="muted">None yet today.</p>');
      }
      body.innerHTML = h;
      $('tabView').style.display = 'block';
    }
    function closeTab() { tabOpen = null; tabFrame = false; $('tabBody').innerHTML = ''; $('tabView').style.display = 'none'; canvas.focus(); }
    // the tour opens Annachi's tablet a few steps in: start loading it now, out of sight
    T.preloadTablet = key => {
      if (key in THREADS_SCREEN) return frameFor(key, (window.TOWN_BRAIN || 'http://127.0.0.1:8765') + '/threads/' + THREADS_SCREEN[key]);
      if (screensUp && ROUTE[key]) frameFor(key, SCREENS + ROUTE[key]);
    };
    $('tabClose').onclick = closeTab;
    // Town Threads' screens are for looking; a visitor messages the shop like any customer, and Vetri answers with photos
    // Town Threads' furniture: real models, loaded once the town is up so they don't slow the start. Each model is loaded
    // once and copied to every spot (instances share the geometry and textures).
    (async () => {
      const byFile = {};
      for (const p of built.threadsProps || []) (byFile[p.file] = byFile[p.file] || []).push(p.at);
      for (const [file, spots] of Object.entries(byFile)) {
        try {
          const c = await BABYLON.SceneLoader.LoadAssetContainerAsync(`models/threads/${file}/`, `${file}_1k.gltf`, scene);
          for (const at of spots) {
            const { s, q, p } = T.decompose(at), holder = new BABYLON.TransformNode('threads_' + file, scene);
            holder.position = p; holder.rotationQuaternion = q; holder.scaling = s;
            const made = c.instantiateModelsToScene(n => n, false);
            for (const r of made.rootNodes) r.parent = holder;
            holder.getChildMeshes().forEach(m => { m.isPickable = false; m.receiveShadows = false; m.freezeWorldMatrix(); });
          }
        } catch (e) { console.warn('Town Threads furniture missing:', file, e); }
      }
    })();
    const atThreads = () => !indoors && !riding && !!built.threads && (near(built.threads, 4.5) || near(built.threadsInside, 6.5));   // out front, or anywhere inside
    const nearestTablet = r => {
      let best = null, bd = r;
      for (const [k, t] of Object.entries(inside.tablets)) { const d = BABYLON.Vector3.Distance(you.holder.position, t.at); if (d < bd) { bd = d; best = k; } }
      return best;
    };
    if (T.isTouch) BABYLON.Scene.DragMovementThreshold = 24;   // a finger always slides a little: still a tap
    function tabletUnder(e) {   // a fingertip is wide: the nearest tablet within reach of it counts
      const w = engine.getRenderWidth(), h = engine.getRenderHeight(), box = canvas.getBoundingClientRect(); let best = null, bd = 70;
      for (const [k, t] of Object.entries(inside.tablets)) {
        const p = BABYLON.Vector3.Project(t.at, BABYLON.Matrix.IdentityReadOnly, scene.getTransformMatrix(), new BABYLON.Viewport(0, 0, w, h));
        if (p.z < 0 || p.z > 1) continue;
        const d = Math.hypot(p.x / w * box.width + box.left - e.clientX, p.y / h * box.height + box.top - e.clientY);
        if (d < bd) { bd = d; best = k; }
      }
      return best;
    }
    scene.onPointerObservable.add(pi => {
      if (pi.type !== BABYLON.PointerEventTypes.POINTERTAP || !playing || watching) return;
      const m = pi.pickInfo && pi.pickInfo.pickedMesh; let key = m && m.metadata && m.metadata.tablet;
      if (m && m.metadata && m.metadata.threadsTablet && atThreads()) return showTab(m.metadata.threadsTablet);   // Town Threads: the salesman's or Selvi's tablet
      if (!key && T.isTouch && indoors && !(m && m.metadata && m.metadata.guide)) key = tabletUnder(pi.event);
      if (key && inside.tablets[key] && BABYLON.Vector3.Distance(you.holder.position, inside.tablets[key].at) < 7) showTab(key);
    });

    // ---- your own phone: WhatsApp Annachi Kadai or Town Threads like a real customer; Vetri answers at both ----
    let phoneOpen = false, phoneBusy = false, phoneAt = 0, phoneSeen = -1, phoneShop = 'annachi';
    const threadsChat = [];   // your chat with Town Threads: kept on this page only, so nobody else sees it
    function drawThreads(note) {
      const log = $('phoneLog'); log.textContent = '';
      const add = (cls, text) => { const p = document.createElement('p'); p.className = cls; p.textContent = text; log.appendChild(p); };
      add('note', 'Message Town Threads like a real customer: "arakku soft silk for a wedding, under 3000?" Vetri checks the shelves and sends photos of real pieces.');
      add('shop', `Welcome ${visitor.name}! Town Threads here. Saree, kurti, dhoti, kurta: what are you looking for, and for which occasion?`);
      for (const m of threadsChat) {
        add(m.from === 'you' ? 'you' : m.from === 'note' ? 'note' : 'shop', m.text);
        if (m.cards && m.cards.length) {
          const row = document.createElement('div'); row.className = 'cards';
          for (const c of m.cards) {
            const card = document.createElement('div'); card.className = 'card';
            const img = document.createElement('img'); img.src = talkTo.photo(c.photo); img.alt = c.title || ''; img.loading = 'lazy';
            const info = document.createElement('div'), b = document.createElement('b'), small = document.createElement('small');
            b.textContent = c.title || c.id; small.textContent = `₹${Number(c.pays || c.price || 0).toLocaleString('en-IN')} · ${c.id}`;
            info.append(b, small); card.append(img, info); row.appendChild(card);
          }
          log.appendChild(row);
        }
      }
      if (phoneBusy) add('shop typing', 'typing…');
      if (note) add('note', note);
      log.scrollTop = 1e6;
    }
    function pickShop(shop) {
      phoneShop = shop; phoneSeen = -1;
      document.querySelectorAll('#phoneContacts button').forEach(b => b.classList.toggle('on', b.dataset.shop === shop));
      $('phoneName').textContent = shop === 'threads' ? 'Town Threads' : 'Annachi Kadai';
      if (shop === 'threads') drawThreads(); else refreshPhone();
    }
    document.querySelectorAll('#phoneContacts button').forEach(b => (b.onclick = () => pickShop(b.dataset.shop)));
    function drawPhone(data, note) {
      if (phoneShop !== 'annachi') return;
      const log = $('phoneLog');
      const msgs = (data && data.messages) || [], busy = (data && data.busy) || '';   // what the shop is really doing for you right now
      const seen = msgs.length + busy;
      if (!note && seen === phoneSeen) return;
      phoneSeen = seen; log.textContent = '';
      const add = (cls, text) => { const p = document.createElement('p'); p.className = cls; p.textContent = text; log.appendChild(p); };
      add('note', 'Message Annachi Kadai like a real customer: "Anna 2 kg ponni rice, 1 kg sugar anuppunga". Vetri reads it, bills it, and Raja packs it. Watch the tablets in the shop.');
      // the shop's screens show everyone as "Visitor 123"; on your own phone, only you see the chat, so it uses your name
      const me = data && data.me, myName = (T.auth && T.auth.name) || $('visitorName').value.trim();
      const named = t => (me && myName ? t.split(me).join(myName) : t);
      for (const m of msgs) add(m.from === 'you' ? 'you' : 'shop', named(m.text));
      if (busy === 'typing') add('shop typing', 'typing…'); else if (busy === 'packing') add('note', 'Raja is packing your order');
      if (!data) add('note', window.TOWN_BRAIN ? 'No signal right now. Please try again in a few seconds.' : 'No signal: the town brain is not running. Start brain/start-brain.command.');
      if (note) add('note', note);
      log.scrollTop = 1e6;
    }
    async function refreshPhone() { phoneBusy = true; drawPhone(await talkTo.phoneThread()); phoneBusy = false; }
    function togglePhone(on = !phoneOpen, shop) {
      phoneOpen = on; $('phone').style.display = on ? 'block' : 'none';
      if (on) { pickShop(shop || phoneShop); if (!T.isTouch) setTimeout(() => $('phoneInput').focus(), 0); } else { $('phoneInput').blur(); canvas.focus(); }
    }
    async function sendPhone() {
      const text = $('phoneInput').value.trim(); if (!text || phoneBusy) return;
      $('phoneInput').value = ''; phoneBusy = true;
      if (phoneShop === 'threads') {
        threadsChat.push({ from: 'you', text }); drawThreads();
        const data = await talkTo.threadsSend(text);
        phoneBusy = false;
        threadsChat.push(data ? { from: data.note || data.limited ? 'note' : 'shop', text: data.reply || '…', cards: data.cards || [] }
          : { from: 'note', text: window.TOWN_BRAIN ? 'No signal right now. Please try again in a few seconds.' : 'No signal: the town brain is not running.' });
        if (phoneShop === 'threads') drawThreads();
        return;
      }
      const data = await talkTo.phoneSend(text);
      phoneBusy = false;
      if (data && data.limited) drawPhone(await talkTo.phoneThread(), data.reply);
      else drawPhone(data, data && data.note ? 'Not sent: ' + data.note : '');
    }
    $('phoneSend').onclick = sendPhone; $('phoneClose').onclick = () => togglePhone(false);
    $('phoneInput').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') sendPhone(); if (e.key === 'Escape') togglePhone(false); });

    // Vetri's big screen shows the real shop when the brain is running, the demo otherwise
    let feedAfter = 0, feedBusy = false, feedAt = 0;
    const KIND = { whatsapp: '#bfe8d0', vetri: '#8fd3ff', reply: '#b5f0b0', pack: '#ffd166', out: '#ff9f6b', counter: '#ffb4a2', owner: '#ff6b6b', shop: '#d0d0d0', done: '#d0d0d0' };
    // the lorry honks when it turns up: you hear it if you're anywhere near the shop
    inside.onHonk = at => {
      const d = BABYLON.Vector3.Distance(you.holder.position, at);
      if (d > 45) return;
      try {
        const ac = window._townAudio || (window._townAudio = new AudioContext()), vol = Math.max(0.05, 0.35 * (1 - d / 45));
        [0, 0.45].forEach(t0 => {
          const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
          o.type = o2.type = 'sawtooth'; o.frequency.value = 330; o2.frequency.value = 415;
          g.gain.setValueAtTime(0, ac.currentTime + t0); g.gain.linearRampToValueAtTime(vol, ac.currentTime + t0 + 0.03);
          g.gain.setValueAtTime(vol, ac.currentTime + t0 + 0.3); g.gain.linearRampToValueAtTime(0, ac.currentTime + t0 + 0.38);
          o.connect(g); o2.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t0); o2.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + 0.4); o2.stop(ac.currentTime + t0 + 0.4);
        });
      } catch (e) { /* no sound */ }
    };
    let firstFeed = true;
    // what the shop's people say out loud as the work happens (heard only when you are close)
    function speakFrom(e) {
      const t = e.text; let m;
      if (e.kind === 'stock' && /lorry is here with (\d+)/.test(t)) {
        inside.speak('driver', 'Annachi kadai load vandhachu!');
        setTimeout(() => inside.speak('selvam', 'Vandhutten! Irakki vekkuren.'), 1500);
      }
      else if ((m = t.match(/^Vetri to Selvam: (.+)$/))) inside.speak('vetri', m[1]);
      else if ((m = t.match(/^Selvam to Vetri: (.+)$/))) inside.speak('selvam', m[1]);
      else if (/lorry left/.test(t)) inside.speak('driver', 'Seri anna, kelamburen!');
      else if ((m = t.match(/^Raja is packing (\S+) for (.+) \((\d+) items\)/))) inside.speak('raja', `${m[1]}, ${m[2]}, ${m[3]} items. Vetri list paathu pack panren.`);
      else if ((m = t.match(/^(\S+) is packed/))) inside.speak('raja', `${m[1]} pack aachu! Rack-la vechitten.`);
      else if ((m = t.match(/left with (\S+) for (.+) \((.+)\)/))) inside.speak(t.startsWith('Selvam') ? 'selvam' : 'mani', `${m[1]}, ${m[2]}, ${m[3]}. Kelamburen!`);
      else if (/ready at the counter/.test(t)) inside.speak('annachi', 'Bag ready! Counter-la vaangikonga.');
      else if (e.kind === 'owner') inside.speak('annachi', 'Seri Vetri, naan paakuren.');
      else if (e.kind === 'mind' && (m = t.match(/^(Raja|Mani|Selvam): (.+)$/))) inside.speak(m[1].toLowerCase(), m[2]);
    }
    // the bubbles: over the speaker's head, only within 8 m, for 7 seconds
    const NAMES = { annachi: 'Annachi', raja: 'Raja', mani: 'Mani', selvam: 'Selvam', driver: 'Lorry driver', vetri: 'Vetri · godown tablet', vetri_counter: "Vetri · Annachi's tablet" };
    const bubbleEls = [];
    function drawBubbles() {
      const layer = $('bubbles'), now = inside.t, eng = scene.getEngine();
      const live = inside.bubbles.filter(b => now - b.t < 7);
      const latest = {};
      for (const b of live) latest[b.who === 'vetri' ? 'vetri' : b.who] = b;
      const shown = Object.values(latest);
      while (bubbleEls.length < shown.length) { const d = document.createElement('div'); d.className = 'bubble'; layer.appendChild(d); bubbleEls.push(d); }
      bubbleEls.forEach((el, i) => {
        const b = shown[i], holder = b && inside.speaker(b.who);
        if (!b || !holder || eyeView && false) { el.style.display = 'none'; return; }
        const head = holder.position.add(new BABYLON.Vector3(0, b.who.startsWith('vetri') ? 1.55 : 2.15, 0));
        const dist = BABYLON.Vector3.Distance(you.holder.position, holder.position);
        const cam = scene.activeCamera, toIt = head.subtract(cam.position);
        if (dist > 8 || BABYLON.Vector3.Dot(toIt, cam.getForwardRay().direction) <= 0) { el.style.display = 'none'; return; }
        const sp = BABYLON.Vector3.Project(head, BABYLON.Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(eng.getRenderWidth(), eng.getRenderHeight()));
        const k = canvas.clientWidth / eng.getRenderWidth();
        el.style.display = 'block'; el.style.left = (sp.x * k) + 'px'; el.style.top = (sp.y * k) + 'px';
        el.style.opacity = Math.min(1, (8 - dist) / 2) * Math.min(1, (7 - (now - b.t)) / 1);
        el.className = 'bubble' + (b.who.startsWith('vetri') ? ' vetri' : '');
        el.innerHTML = `<b>${esc(NAMES[b.who])}</b>${esc(b.text)}`;
      });
    }
    async function pollFeed() {
      feedBusy = true;
      const data = await talkTo.feed(feedAfter);
      if (data) {
        if (!inside.live) { inside.live = true; inside.feed = []; }
        for (const e of data.events || []) { feedAfter = Math.max(feedAfter, e.id); inside.feed.push({ text: e.text, color: KIND[e.kind] || '#d0d0d0' }); if (!firstFeed) speakFrom(e); }
        thoughts.hear(data); firstFeed = false; drawNews(data.events || []);
        inside.drawScreen();
        lastViews = data.views || null; inside.setViews(lastViews); if (tabOpen && !tabFrame) showTab(tabOpen);
        checkScreens();
        $('brainState').textContent = 'Brain: ' + (data.vetri_brain || '?');
      } else if (inside.live) { inside.live = false; lastViews = null; inside.setViews(null); thoughts.hear(null); }
      feedBusy = false;
    }
    let fpsAt = 0;
    scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(engine.getDeltaTime() / 1000, 0.05) * slow;
      time += dt;

      // you: turn with left/right, walk with up/down
      let turn = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0) + pad.x;
      let go = (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0) - pad.y;
      if (!playing || guide.isOpen || talkTo.isOpen || god) turn = go = 0;
      heading += turn * (riding ? 1.7 : 2.2) * dt;
      const facing = V(Math.sin(heading), 0, Math.cos(heading));
      const dir = facing.scale(Math.max(-0.6, Math.min(1, go)));
      const speed = (riding ? (keys.ShiftLeft || keys.ShiftRight ? 22 : 13) : (keys.ShiftLeft || keys.ShiftRight ? 6.5 : 2.6)) * dir.length();
      if (body) {
        const v = body.getLinearVelocity();
        let vy = v.y;
        if (jump && Math.abs(v.y) < 0.6 && onGround()) { vy = 4.8; jumpedAt = time; }   // only from the ground
        let flat = dir.length() > 0.01 ? dir.normalizeToNew().scale(speed) : V(0, 0, 0);
        if (island && flat.lengthSquared() > 0.01) {   // stop at the water's edge: river and sea (the bridge is fine)
          const p0 = you.holder.position, ah = flat.normalizeToNew().scale(1.2), ax = p0.x + ah.x, az = p0.z + ah.z;
          if (island.height(ax, az) < -0.7 && !onBridge(ax, az)) flat = V(0, 0, 0);
        }
        flat = keepOff(flat, riding ? 0.75 : 0.34);
        if (island && !indoors && time - jumpedAt > 0.7) {   // keep your feet on the ground: follow the land smoothly (no bouncing off bumps at speed)
          const p0 = you.holder.position, Bd = town.island && town.island.bridge;
          let g = island.height(p0.x, p0.z);
          if (Bd && onBridge(p0.x, p0.z)) { const [ax, az] = Bd.from, [bx, bz] = Bd.to, vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((p0.x - ax) * vx + (p0.z - az) * vz) / (vx * vx + vz * vz))); g = Math.max(g, 0.05 + Bd.rise * Math.sin(Math.PI * t)); }
          const feet = capsule.position.y - 0.875 - 0.06, diff = g - feet;
          if (diff > -1.5 && diff < 2.5) vy = diff > 0 ? Math.min(9, diff * 10) : Math.max(-8, diff * 6);
        }
        body.setLinearVelocity(V(flat.x, vy, flat.z));
        you.holder.position.copyFrom(capsule.position.subtract(V(0, 0.875, 0)));
      } else you.holder.position.addInPlace(dir.scale(speed * dt));
      jump = false;
      you.holder.rotation.y = heading; T.animate(you, riding ? 0 : speed);
      if (riding) {   // the scooter moves with you; you ride standing on its footboard
        if (indoors) riding = false;
        ev.position.copyFrom(you.holder.position); ev.position.y = Math.max(groundAt(ev.position.x, ev.position.z), body ? capsule.position.y - 0.875 + 0.06 : 0) + 0.02; ev.rotation.y = heading;   // wheels on whatever you're on: road, kerb, bridge
        you.holder.position.y = ev.position.y + 0.39;   // feet exactly on the footboard
        holdBars();
        ev.rotation.z = -turn * Math.min(1, speed / 13) * 0.18;   // lean into the turns
      }
      if (eyeView) {   // your eyes, slightly ahead of your face, with a little bob as you walk
        const bob = speed > 0.1 ? Math.sin(time * (speed > 4 ? 13 : 8)) : 0;
        eyes.position.copyFrom(you.holder.position.add(V(0, 1.62 + bob * 0.025, 0)).add(facing.scale(0.12)));
        eyes.rotation.set(pitch, heading, 0);
        for (const { a, side } of armParts) {
          a.position.y = -0.27 + Math.abs(bob) * 0.012;
          a.position.z = 0.12 + (speed > 0.1 ? Math.sin(time * (speed > 4 ? 13 : 8) + (side > 0 ? 0 : Math.PI)) * 0.05 : 0);
        }
      }

      // the camera follows: move its target in place (assigning a new target would leave the camera behind)
      if (god) {   // over the island: the camera glides to the island's centre and stays high
        const who = thoughts.focus;   // the person you clicked, or the whole island
        camera.target.copyFrom(BABYLON.Vector3.Lerp(camera.target, who ? who.at().add(V(0, 1, 0)) : islandCentre.add(V(0, 20, 0)), Math.min(1, dt * (who ? 3 : 1.5))));
        camera.radius += ((who ? focusRadius : godRadius) - camera.radius) * Math.min(1, dt * 2.5);
        scene.fogDensity = 0.3 / Math.max(400, camera.radius);   // light haze: the far edges fade, the village stays clear at any zoom
        godT += dt;
        if (!dragging && time - lastDrag > 4) camera.alpha += (Math.PI / 2 + Math.sin(godT * 0.08) * 0.55 - camera.alpha) * Math.min(1, dt * 0.4);   // a slow sway from left to right, the hills always behind
      } else
      camera.target.copyFrom(BABYLON.Vector3.Lerp(camera.target, you.holder.position.add(V(0, 1.5, 0)), 0.25));
      if (god) { /* the person waits */ }
      else if (!playing) camera.alpha += dt * 0.05;
      else if (!dragging && (time - lastDrag > 1.2 || go !== 0 || turn !== 0)) {
        const behind = Math.atan2(-Math.cos(heading), -Math.sin(heading));
        let diff = behind - camera.alpha; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        camera.alpha += diff * Math.min(1, dt * 4);
      }

      // people walking the footpaths
      const road = built.road;
      for (const w of walkers) {
        const fwd = road.dir(w.road, w.d).scale(w.dir);
        const pos = road.point(w.road, w.d).add(road.left(w.road, w.d).scale(w.offset));
        let blocked = BABYLON.Vector3.Distance(pos, you.holder.position) < 1.3;
        if (w.wait > 0) { w.wait -= dt; blocked = true; }
        if (!blocked) { w.d += w.dir * w.speed * dt; if (w.d > w.b || w.d < w.a) { w.dir *= -1; w.wait = 1 + Math.random() * 2; } }
        w.p.holder.position.set(pos.x, 0.14, pos.z);
        w.p.holder.rotation.y = Math.atan2(fwd.x, fwd.z);
        T.animate(w.p, blocked ? 0 : w.speed);
        if (w.collider) w.collider.position.set(pos.x, 0.99, pos.z);
      }
      for (const p of standing) T.animate(p, 0);
      traffic.update(dt, you.holder.position);

      for (const c of crows) {
        const a = time * c.speed + c.phase;
        c.body.position.set(c.cx + Math.cos(a) * c.r, c.h + Math.sin(a * 2) * 1.5, c.cz + Math.sin(a) * c.r * 0.6);
        c.body.rotation.y = -a + Math.PI;
        const flap = Math.sin(time * 9 + c.phase) * 0.6; c.wings[0].rotation.x = flap; c.wings[1].rotation.x = -flap;
      }


      inside.update(dt, you.holder.position, you.holder);
      drawBubbles(); thoughts.update();
      if (!feedBusy && time - feedAt > 2) { feedAt = time; pollFeed(); }
      if (phoneOpen && phoneShop === 'annachi' && !phoneBusy && time - phoneAt > 2) { phoneAt = time; refreshPhone(); }
      if (filming) { if (god || eyeView) { const e = eyeView; film(null); if (e) scene.activeCamera = eyes; } else frameShot(); }
      const tourLine = guide.update(dt, you.holder.position, heading, indoors);
      for (const r of rings) r.scaling.setAll(1 + Math.sin(time * 4) * 0.06);
      // inside or outside the shop: the camera comes closer indoors
      const nowIn = inside.contains(you.holder.position);
      const aside = nowIn && !god && innerHeight > innerWidth ? 0.3 : innerHeight < 500 ? 0.45 : 0;   // on an upright phone indoors, look past your shoulder, not at the back of your head
      camera.targetScreenOffset.x += (aside - camera.targetScreenOffset.x) * Math.min(1, dt * 4);
      if (nowIn !== indoors) {
        indoors = nowIn;
        if (!god) { camera.upperRadiusLimit = indoors ? 4.5 : 60; wantRadius = indoors ? 3.6 : 9; camera.upperBetaLimit = indoors ? 1.35 : 1.5; }
      }
      $('minimap').style.display = indoors && !god ? 'none' : 'block';   // the map shows outdoors and always in god view
      try { if (!indoors || god || map.open) map.update(you.holder.position, heading); }
      catch (err) { if (!mapFailed) { mapFailed = true; T.error('Map problem: ' + err.message); } }
      // keep the camera in front of walls: look from your head towards the camera, stop at the first wall.
      // Indoors the camera also stays inside the shop's room, so turning around never shows the street through a wall.
      if (!god) {
        const a = camera.alpha, b = camera.beta;
        const dirToCam = new BABYLON.Vector3(Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b));
        const hit = scene.pickWithRay(new BABYLON.Ray(camera.target, dirToCam, wantRadius), m => !!(m.metadata && m.metadata.blocksCamera));
        let r = hit && hit.hit ? hit.distance - 0.3 : wantRadius;
        if (indoors) r = Math.min(r, inside.cameraRoom(camera.target, dirToCam, wantRadius));
        else if (built.threadsInside && near(built.threadsInside, 6)) r = Math.min(r, 3.2);   // inside Town Threads: the camera comes in with you
        r = Math.max(indoors ? 0.45 : 0.8, r);
        camera.radius = r < camera.radius ? r : camera.radius + (r - camera.radius) * 0.1;   // pull in at once, ease back out
        // so close that your own body would fill the screen: hide it until the camera has room again
        const tooClose = camera.radius < 1.0 && !eyeView;
        if (tooClose !== bodyHidden) { bodyHidden = tooClose; you.holder.getChildMeshes().forEach(c => { c.visibility = tooClose ? 0 : 1; }); }
      }
      if (you.holder.position.y < -6) { doorWait = 1; moveTo(indoors ? inside.spawn : built.spawn, heading, indoors); }   // fell somewhere: back to safety
      if (indoors) {
        const k = nearestTablet(2.2);
        const behind = inside.local(you.holder.position)[1] > 3.7;   // on Annachi's side of the counter
        $('where').textContent = T.hint(k === 'annachi' && behind ? "Annachi's tablet · click it or press T to see Vetri at work"
          : near(inside.counter, 2.4) ? 'At the counter · press E to talk to Annachi'
          : k === 'annachi' ? "Annachi's tablet · click it or press T to see Vetri at work"
          : near(inside.raja.holder.position, 2.3) ? 'Raja · press E to talk to him · T for his packing tablet'
          : inside.boy.holder.isEnabled() && near(inside.boy.holder.position, 2.3) ? 'Mani, the delivery boy · press E to talk to him'
          : near(inside.selvam.holder.position, 2.3) ? 'Selvam, the godown · press E to talk to him'
          : k === 'godown' ? 'The godown tablet · press T to see the lorry bill and stock'
          : k === 'raja' ? "Raja's packing table · press T to see his tablet" : k === 'delivery' ? 'The bag rack · press T to see the delivery tablet' : 'Inside Annachi Kadai');
      } else if (riding) {
        $('where').textContent = T.hint('On your EV scooter · ↑ to go · Shift for full speed · F to get off');
      } else if (BABYLON.Vector3.Distance(you.holder.position, ev.position) < 3) {
        $('where').textContent = T.hint('Your EV scooter · press F to ride');
      } else if (atThreads()) {
        const who = threadsPerson();
        $('where').textContent = T.hint(who === 'selvi' ? "Selvi, the owner · press E to talk to her · T for her tablet"
          : who === 'kumar' ? 'Kumar, the salesman · press E to talk to him · T for his tablet'
          : 'Town Threads, the textile shop · press T for its screens · P to message it on your phone');
      } else if (tourLine) {
        $('where').textContent = tourLine;
      } else if (built.counter) {
        const toShop = BABYLON.Vector3.Distance(you.holder.position, built.counter);
        $('where').textContent = toShop < 10 ? 'Walk in through the glass doors' : `Annachi Kadai · ${toShop.toFixed(0)} m`;
      }
      if (time - fpsAt > 0.5) { fpsAt = time; $('stats').textContent = `${kind}${physics ? ' · Havok physics' : ''} · ${engine.getFps().toFixed(0)} fps`; }
    });
    // draw only what matters, twice a second; and on a phone that can't keep up, step down (it remembers for next time)
    const applyTier = () => { sharpness(); if (T.light) scene.shadowsEnabled = tier < 2 && !god; };
    if (T.light) {   // only people, houses and vehicles cast shadows, drawn every second picture
      const map = shadows.getShadowMap(); map.refreshRate = 2;
      map.renderList = map.renderList.filter(m => !/^(palms|shopInside|market|islandPalm|forestTree|real_strands)/.test(m.name));
    }
    const goods = scene.meshes.filter(m => /^goods_/.test(m.name));
    const applyShade = () => { const on = tier < 2 && !god; if (scene.shadowsEnabled !== on) scene.shadowsEnabled = on; };
    applyTier();
    let slowFor = 0, startedAt = 0;
    setInterval(() => {
      const eye = scene.activeCamera.globalPosition;
      if (T.updateForest) T.updateForest(eye);
      const tag = you.holder.getChildMeshes().find(m => /^tag|nameTag/i.test(m.name)); if (tag && tag.isEnabled() === indoors) tag.setEnabled(!indoors);   // indoors your own label is in the way
      if (T.light) { applyShade(); const seen = indoors || near(built.counter, 28); if (goods.length && goods[0].isEnabled() !== seen) goods.forEach(m => m.setEnabled(seen)); }   // the packets on the shelves can't be made out from down the road
      people.cull(eye, god ? (T.light ? 260 : 1e6) : T.light ? [55, 45, 35, 28][tier] : 130);
      if (!T.light || !playing || document.hidden || tabOpen) { slowFor = 0; startedAt = performance.now(); return; }
      if (performance.now() - startedAt < 6000) return;
      slowFor = engine.getFps() < 21 ? slowFor + 1 : 0;
      if (slowFor >= 8 && tier < 3) { tier++; slowFor = 0; startedAt = performance.now(); try { localStorage.setItem('town.tier', tier); } catch (e) {} applyTier(); }
    }, 500);
    engine.runRenderLoop(() => { if (!document.hidden) scene.render(); });
    addEventListener('resize', () => { sharpness(); engine.resize(); });
  };
})(window.T);
