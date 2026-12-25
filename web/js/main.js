// Our Town in the browser: engine, light, physics, you, the camera, and the loop that runs every frame.
(function (T) {
  const { V, C, M } = T;
  const $ = id => document.getElementById(id);
  const mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1000);
  const HAVOK_WASM = 'https://cdn.jsdelivr.net/npm/@babylonjs/havok@1/lib/esm/HavokPhysics.wasm';
  const status = t => { $('go').textContent = t; };

  async function makeEngine(canvas) {
    let ok = false;
    try { ok = !!navigator.gpu && await BABYLON.WebGPUEngine.IsSupportedAsync; } catch (e) { ok = false; }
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
    if (!strong) engine.setHardwareScalingLevel(Math.max(1, (window.devicePixelRatio || 1) / 1.5));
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
    const shadows = new BABYLON.CascadedShadowGenerator(strong ? 2048 : 1024, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = strong ? BABYLON.ShadowGenerator.QUALITY_HIGH : BABYLON.ShadowGenerator.QUALITY_LOW;
    shadows.lambda = 0.85; shadows.shadowMaxZ = 160; shadows.stabilizeCascades = true; shadows.bias = 0.004; shadows.numCascades = strong ? 4 : 2;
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

    status('Building the hills…');
    await new Promise(r => setTimeout(r, 0));
    T.hills(scene, town, shadows);
    T.sea(scene, town, engine);
    { // the land itself
      const seaX = (town.sea || {}).starts_at_x || 178, b = new T.Batch(), d = T.drawer(b, BABYLON.Matrix.Identity());
      d.box(seaX + 900, 1, 2000, (seaX - 900) / 2, -0.5, 0, C('#a3a874'));
      const g = b.build('land', scene, townMat); g.receiveShadows = true; g.freezeWorldMatrix();
      addCollider(seaX + 900, 1, 2000, M((seaX - 900) / 2, -0.5, 0));
      addCollider(60, 1, 2000, M(seaX + 10, -0.5, 0));
    }
    status('Building the town…');
    await new Promise(r => setTimeout(r, 0));
    const built = T.buildTown(scene, town, { shadows, addCollider, townMat, sign, nameTag });

    status('Bringing people in…');
    const people = new T.People(scene, shadows, nameTag);
    if (!await people.load()) T.error('The people could not load, so simple figures are used.');
    const standing = built.people.map(s => {
      const p = people.make(s.look, s.name);
      p.holder.position = s.at.clone();
      const d = s.faceTo.subtract(s.at); p.holder.rotation.y = Math.atan2(d.x, d.z);
      return p;
    });
    const walkers = built.walkPaths.slice(0, strong ? 40 : 16).map((w, i) => {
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
    addCollider(4, 20, 600, M(seaX + 8, 10, 0)); addCollider(4, 20, 600, M(-175, 10, 0));
    addCollider(600, 20, 4, M(0, 10, -100)); addCollider(600, 20, 4, M(0, 10, 110));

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
    const you = people.make('shirt', 'You');
    you.holder.position = built.spawn.clone();
    let heading = Math.atan2(built.spawnDir.x, built.spawnDir.z);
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
    canvas.addEventListener('wheel', e => { wantRadius = Math.max(2.5, Math.min(indoors ? 4.5 : 60, wantRadius * (1 + e.deltaY * 0.0012))); e.preventDefault(); }, { passive: false });
    camera.attachControl(canvas, true);
    let dragging = false, lastDrag = -10, time = 0;
    canvas.addEventListener('pointerdown', () => { dragging = true; });
    addEventListener('pointerup', () => { dragging = false; lastDrag = time; });

    // eye view (press C): a camera at your eyes, with your arms in front of you
    const eyes = new BABYLON.UniversalCamera('eyes', built.spawn.add(V(0, 1.62, 0)), scene);
    eyes.minZ = 0.05; eyes.maxZ = 5000; eyes.fov = 1.05; eyes.inputs.clear();
    let eyeView = false, pitch = 0.05, bodyHidden = false;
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
    canvas.addEventListener('pointermove', e => {
      if (!eyeView || !(e.buttons & 1)) return;
      heading += e.movementX * 0.004;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + e.movementY * 0.003));
    });

    // the finishing look
    try {
      const pipe = new BABYLON.DefaultRenderingPipeline('look', true, scene, [camera, eyes]);
      pipe.samples = strong ? 4 : 1; pipe.fxaaEnabled = true;
      pipe.bloomEnabled = true; pipe.bloomThreshold = 0.9; pipe.bloomWeight = 0.18; pipe.bloomScale = 0.5;
      pipe.imageProcessingEnabled = true; pipe.imageProcessing.toneMappingEnabled = true;
      pipe.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
      pipe.imageProcessing.exposure = 1.1; pipe.imageProcessing.contrast = 1.15;
      pipe.sharpenEnabled = strong; if (strong) pipe.sharpen.edgeAmount = 0.2;
    } catch (e) { console.warn('No post effects', e); }
    if (strong) {
      try { const ao = new BABYLON.SSAO2RenderingPipeline('ao', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [camera, eyes], true); ao.radius = 1.6; ao.totalStrength = 1.1; ao.samples = 16; ao.maxZ = 120; }
      catch (e) { console.warn('No ambient occlusion', e); }
    }

    // controls: arrows (or W A S D), Shift to run, Space to jump, E to talk
    const keys = {};
    let jump = false;
    addEventListener('keydown', e => {
      if (e.target && e.target.tagName === 'INPUT') return;   // typing in a box, not playing
      if (typeof guide !== 'undefined' && guide.key(e.code)) { e.preventDefault(); return; }
      keys[e.code] = true;
      if (e.code === 'Space') { jump = true; e.preventDefault(); }
      if (e.code === 'KeyE') talk();
      if (e.code === 'KeyM' && map) map.toggle();
      if (e.code === 'KeyC') setEyeView(!eyeView);
      if (e.code === 'KeyP' && playing) togglePhone();
      if (e.code === 'Escape' && tabOpen) closeTab();
      if (e.code === 'KeyT' && playing) { if (tabOpen) closeTab(); else { const k = nearestTablet(2.6); if (k) showTab(k); } }
      if ((e.code === 'KeyG' || e.code === 'Tab') && playing) { guide.toggle(); e.preventDefault(); }
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', e => { keys[e.code] = false; });
    const pad = { x: 0, y: 0 };
    if (matchMedia('(pointer: coarse)').matches) {
      const el = $('pad'), knob = el.firstElementChild; el.style.display = 'block'; $('jump').style.display = 'block';
      $('help').textContent = 'Circle: up to walk, sideways to turn · drag the town to look · pinch to zoom';
      const move = e => { const r = el.getBoundingClientRect(); let x = (e.clientX - r.left - 60) / 50, y = (e.clientY - r.top - 60) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } pad.x = x; pad.y = y; knob.style.transform = `translate(${x * 40}px, ${y * 40}px)`; };
      el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); move(e); e.stopPropagation(); });
      el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) move(e); });
      el.addEventListener('pointerup', () => { pad.x = pad.y = 0; knob.style.transform = ''; });
      $('jump').addEventListener('pointerdown', e => { jump = true; e.stopPropagation(); });
    }
    let sayTimer = 0;
    const near = (p, r) => p && BABYLON.Vector3.Distance(you.holder.position, p) < r;
    function bubble(html) {
      $('say').style.display = 'block'; $('say').innerHTML = html;
      clearTimeout(sayTimer); sayTimer = setTimeout(() => { $('say').style.display = 'none'; }, 6000);
    }
    // move you somewhere else (through a door), with a short fade, GTA-style
    function moveTo(spot, newHeading, goingIn) {
      const fade = $('fade'); fade.style.opacity = 1;
      setTimeout(() => {
        if (body) {
          body.disablePreStep = false;
          capsule.position.copyFrom(spot.add(V(0, 0.95, 0)));
          body.setLinearVelocity(V(0, 0, 0));
          setTimeout(() => { capsule.position.copyFrom(spot.add(V(0, 0.95, 0))); body.setLinearVelocity(V(0, 0, 0)); }, 60);
          setTimeout(() => { body.disablePreStep = true; }, 250);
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
    }

    const visitor = { id: 'W-' + Math.floor(1000 + Math.random() * 9000), name: 'Visitor' };
    const talkTo = new T.Talk(visitor);
    talkTo.onClose = () => canvas.focus();
    const map = new T.Map(built, town);
    let mapFailed = false;
    map.update(built.spawn, Math.atan2(built.spawnDir.x, built.spawnDir.z));   // draw it once straight away
    let playing = false;
    $('go').disabled = false; status('Explore from the town gate');
    $('go').onclick = () => { visitor.name = ($('visitorName').value.trim() || 'Visitor').slice(0, 24); $('start').style.display = 'none'; playing = true; canvas.focus(); $('minimap').style.display = 'block'; $('mapkeys').style.display = 'block'; $('keys').style.display = 'flex';
      $('menuhint').onclick = () => guide.toggle(); guide.open(); };
    // Vetri, the AI agent, as a guide drone: press Tab or tap it
    let menuBW = null, slow = 1;
    const guide = new T.Guide(scene, built, {
      goInsideShop: () => { if (!indoors) goIn(); },
      goOutside: () => { if (indoors) goOut(); },
      askGuide: () => talkTo.open('guide', `Vanakkam ${visitor.name}! Ask me anything about this town, or how I help Annachi.`, indoors ? 'inside Annachi Kadai' : 'on the bazaar road'),
      menuOpened: () => {   // black and white, slow motion, like GTA
        if (!menuBW) { menuBW = new BABYLON.BlackAndWhitePostProcess('menuBW', 1.0, scene.activeCamera); menuBW.degree = 0.9; }
        slow = 0.15; scene.animationTimeScale = 0.15; $('vignette').style.opacity = 1;
      },
      menuClosed: () => {
        if (menuBW) { menuBW.dispose(); menuBW = null; }
        slow = 1; scene.animationTimeScale = 1; $('vignette').style.opacity = 0; canvas.focus();
      },
    });

    // a counter order: Annachi turns to his tablet and tells Vetri; Vetri bills it and sends it to Raja's queue
    window.addEventListener('vetri-bill', e => {
      const b = e.detail, TA = { 'Toor dal': 'thuvaram paruppu', 'Ponni rice': 'ponni arisi', 'Idli rice': 'idli arisi', 'Sugar': 'sakkarai', 'Rava': 'ravai',
        'Sunflower oil 1L': 'sunflower ennai', 'Groundnut oil 1L': 'kadalai ennai', 'Coconut': 'thengai', 'Tea powder 250g': 'tea thool', 'Aavin milk 500 ml': 'Aavin paal' };
      const items = b ? b.lines.map(l => `${TA[l.name] || l.name} ${l.qty} ${l.unit === 'kg' ? 'kilo' : l.unit}`).join(', ') : 'indha bill';
      inside.speak('annachi', `Vetri, counter order: ${items}.`);
      setTimeout(() => inside.speak('vetri_counter', `Seri Annachi${b ? `, ₹${b.total}` : ''}. Raja-kku anuppitten.`), 1800);
      setTimeout(() => inside.serve(visitor.name), 2600);
    });

    // ---- the shop's tablets: click one, or stand near it and press T, to see its full view ----
    let lastViews = null, tabOpen = null;
    const TAB_NAMES = { annachi: "Annachi's tablet · Vetri at work", raja: "Raja's packing tablet", delivery: 'Delivery tablet · the bag rack', godown: 'Godown tablet · lorry bill and stock' };
    const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // Vetri's real screens from Episode 1 run next to the brain. When they're up, a tablet opens the real app.
    const SCREENS = 'http://127.0.0.1:8766', ROUTE = { annachi: '/owner', raja: '/packing', delivery: '/delivery' };
    let screensUp = false, tabFrame = false, screensAt = 0;
    function checkScreens() {
      if (performance.now() - screensAt < 8000) return; screensAt = performance.now();
      fetch(SCREENS + '/healthz', { mode: 'no-cors', cache: 'no-store' }).then(() => { screensUp = true; }, () => { screensUp = false; });
    }
    checkScreens();
    function showTab(key) {
      const appUrl = key === 'godown' ? (lastViews ? 'http://127.0.0.1:8765/godown' : null) : (screensUp ? SCREENS + ROUTE[key] : null);
      if (appUrl) {
        tabOpen = key; tabFrame = true;
        $('tabView').classList.add('app');
        $('tabBody').innerHTML = `<iframe title="${esc(TAB_NAMES[key])}" src="${appUrl}"></iframe>`;
        $('tabView').style.display = 'block';
        return;
      }
      tabFrame = false; $('tabView').classList.remove('app');
      tabOpen = key;
      const v = lastViews, body = $('tabBody');
      let h = `<h2>${esc(TAB_NAMES[key])}</h2>`;
      if (!v) {
        h += '<div class="sub">Not connected</div><p>This tablet shows the real shop when the town brain is running. Double-click <b>start-brain.command</b> in the brain folder, then wait a few seconds.</p>';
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
    $('tabClose').onclick = closeTab;
    const nearestTablet = r => {
      let best = null, bd = r;
      for (const [k, t] of Object.entries(inside.tablets)) { const d = BABYLON.Vector3.Distance(you.holder.position, t.at); if (d < bd) { bd = d; best = k; } }
      return best;
    };
    scene.onPointerObservable.add(pi => {
      if (pi.type !== BABYLON.PointerEventTypes.POINTERTAP || !playing) return;
      const m = pi.pickInfo && pi.pickInfo.pickedMesh, key = m && m.metadata && m.metadata.tablet;
      if (key && inside.tablets[key] && BABYLON.Vector3.Distance(you.holder.position, inside.tablets[key].at) < 7) showTab(key);
    });

    // ---- your own phone: WhatsApp the shop like a real customer; Vetri answers ----
    let phoneOpen = false, phoneBusy = false, phoneAt = 0, phoneSeen = -1;
    function drawPhone(data, note) {
      const log = $('phoneLog');
      const msgs = (data && data.messages) || [];
      if (!note && msgs.length === phoneSeen) return;
      phoneSeen = msgs.length; log.textContent = '';
      const add = (cls, text) => { const p = document.createElement('p'); p.className = cls; p.textContent = text; log.appendChild(p); };
      add('note', 'Message Annachi Kadai like a real customer: "Anna 2 kg ponni rice, 1 kg sugar anuppunga". Vetri reads it, bills it, and Raja packs it. Watch the tablets in the shop.');
      for (const m of msgs) add(m.from === 'you' ? 'you' : 'shop', m.text);
      if (!data) add('note', 'No signal: the town brain is not running. Start brain/start-brain.command.');
      if (note) add('note', note);
      log.scrollTop = 1e6;
    }
    async function refreshPhone() { phoneBusy = true; drawPhone(await talkTo.phoneThread()); phoneBusy = false; }
    function togglePhone(on = !phoneOpen) {
      phoneOpen = on; $('phone').style.display = on ? 'block' : 'none';
      if (on) { phoneSeen = -1; refreshPhone(); setTimeout(() => $('phoneInput').focus(), 0); } else { $('phoneInput').blur(); canvas.focus(); }
    }
    async function sendPhone() {
      const text = $('phoneInput').value.trim(); if (!text || phoneBusy) return;
      $('phoneInput').value = ''; phoneBusy = true;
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
        firstFeed = false;
        inside.drawScreen();
        lastViews = data.views || null; inside.setViews(lastViews); if (tabOpen && !tabFrame) showTab(tabOpen);
        checkScreens();
        $('brainState').textContent = 'Brain: ' + (data.vetri_brain || '?');
      } else if (inside.live) { inside.live = false; lastViews = null; inside.setViews(null); }
      feedBusy = false;
    }
    let fpsAt = 0;
    scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(engine.getDeltaTime() / 1000, 0.05) * slow;
      time += dt;

      // you: turn with left/right, walk with up/down
      let turn = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0) + pad.x;
      let go = (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0) - pad.y;
      if (!playing || guide.isOpen || talkTo.isOpen) turn = go = 0;
      heading += turn * 2.2 * dt;
      const facing = V(Math.sin(heading), 0, Math.cos(heading));
      const dir = facing.scale(Math.max(-0.6, Math.min(1, go)));
      const speed = (keys.ShiftLeft || keys.ShiftRight ? 6.5 : 2.6) * dir.length();
      if (body) {
        const v = body.getLinearVelocity();
        let vy = v.y;
        if (jump && Math.abs(v.y) < 0.15) vy = 4.8;   // only from the ground
        const flat = dir.length() > 0.01 ? dir.normalizeToNew().scale(speed) : V(0, 0, 0);
        body.setLinearVelocity(V(flat.x, vy, flat.z));
        you.holder.position.copyFrom(capsule.position.subtract(V(0, 0.875, 0)));
      } else you.holder.position.addInPlace(dir.scale(speed * dt));
      jump = false;
      you.holder.rotation.y = heading; T.animate(you, speed);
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
      camera.target.copyFrom(BABYLON.Vector3.Lerp(camera.target, you.holder.position.add(V(0, 1.5, 0)), 0.25));
      if (!playing) camera.alpha += dt * 0.05;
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
      drawBubbles();
      if (!feedBusy && time - feedAt > 2) { feedAt = time; pollFeed(); }
      if (phoneOpen && !phoneBusy && time - phoneAt > 2) { phoneAt = time; refreshPhone(); }
      const tourLine = guide.update(dt, you.holder.position, heading, indoors);
      for (const r of rings) r.scaling.setAll(1 + Math.sin(time * 4) * 0.06);
      // inside or outside the shop: the camera comes closer indoors
      const nowIn = inside.contains(you.holder.position);
      if (nowIn !== indoors) {
        indoors = nowIn;
        camera.upperRadiusLimit = indoors ? 4.5 : 60; wantRadius = indoors ? 3.6 : 9; camera.upperBetaLimit = indoors ? 1.35 : 1.5;
        $('minimap').style.display = indoors ? 'none' : 'block';
      }
      try { if (!indoors) map.update(you.holder.position, heading); }
      catch (err) { if (!mapFailed) { mapFailed = true; T.error('Map problem: ' + err.message); } }
      // keep the camera in front of walls: look from your head towards the camera, stop at the first wall.
      // Indoors the camera also stays inside the shop's room, so turning around never shows the street through a wall.
      {
        const a = camera.alpha, b = camera.beta;
        const dirToCam = new BABYLON.Vector3(Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b));
        const hit = scene.pickWithRay(new BABYLON.Ray(camera.target, dirToCam, wantRadius), m => !!(m.metadata && m.metadata.blocksCamera));
        let r = hit && hit.hit ? hit.distance - 0.3 : wantRadius;
        if (indoors) r = Math.min(r, inside.cameraRoom(camera.target, dirToCam, wantRadius));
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
        $('where').textContent = k === 'annachi' && behind ? "Annachi's tablet · click it or press T to see Vetri at work"
          : near(inside.counter, 2.4) ? 'At the counter · press E to talk to Annachi'
          : k === 'annachi' ? "Annachi's tablet · click it or press T to see Vetri at work"
          : near(inside.raja.holder.position, 2.3) ? 'Raja · press E to talk to him · T for his packing tablet'
          : inside.boy.holder.isEnabled() && near(inside.boy.holder.position, 2.3) ? 'Mani, the delivery boy · press E to talk to him'
          : near(inside.selvam.holder.position, 2.3) ? 'Selvam, the godown · press E to talk to him'
          : k === 'godown' ? 'The godown tablet · press T to see the lorry bill and stock'
          : k === 'raja' ? "Raja's packing table · press T to see his tablet" : k === 'delivery' ? 'The bag rack · press T to see the delivery tablet' : 'Inside Annachi Kadai';
      } else if (tourLine) {
        $('where').textContent = tourLine;
      } else if (built.counter) {
        const toShop = BABYLON.Vector3.Distance(you.holder.position, built.counter);
        $('where').textContent = toShop < 10 ? 'Walk in through the glass doors' : `Annachi Kadai · ${toShop.toFixed(0)} m`;
      }
      if (time - fpsAt > 0.5) { fpsAt = time; $('stats').textContent = `${kind}${physics ? ' · Havok physics' : ''} · ${engine.getFps().toFixed(0)} fps`; }
    });
    engine.runRenderLoop(() => scene.render());
    addEventListener('resize', () => engine.resize());
  };
})(window.T);
