// People: one motion-captured character (Mixamo's X Bot), dressed per person.
// Clothes are simple shapes fixed to the character's bones, so they move with the real captured motion:
// a saree or veshti around the legs, a shirt or blouse on the body, sleeves, hair, a moustache.
(function (T) {
  const { V, C } = T;
  const CHARACTER = { root: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/', file: 'Xbot.glb' };

  T.People = class {
    constructor(scene, shadows, nameTag) {
      this.scene = scene; this.shadows = shadows; this.nameTag = nameTag;
      this.container = null; this.height = 1.8; this.feet = 0; this.count = 0; this.mats = {};
      this.rnd = T.random(4242);
    }
    async load() {
      try {
        this.container = await BABYLON.SceneLoader.LoadAssetContainerAsync(CHARACTER.root, CHARACTER.file, this.scene);
        const probe = this.container.instantiateModelsToScene(n => 'probe_' + n, false, { doNotInstantiate: true });
        const bb = probe.rootNodes[0].getHierarchyBoundingVectors(true);
        this.height = Math.max(0.5, bb.max.y - bb.min.y); this.feet = bb.min.y;
        probe.rootNodes.forEach(n => n.dispose()); probe.animationGroups.forEach(g => g.dispose()); probe.skeletons.forEach(s => s.dispose());
      } catch (e) { console.warn('No character model', e); }
      return !!this.container;
    }
    mat(hex) {
      if (!this.mats[hex]) { const m = new BABYLON.StandardMaterial('cloth' + hex, this.scene); m.diffuseColor = C(hex); m.specularColor = new BABYLON.Color3(0.04, 0.04, 0.04); this.mats[hex] = m; }
      return this.mats[hex];
    }
    // look: annachi, shopboy, saree, veshti, lungi, shirt, kid, random
    outfit(look) {
      const r = this.rnd, pick = a => a[Math.floor(r() * a.length)], P = T.PALETTE;
      if (look === 'random') look = pick(['saree', 'saree', 'veshti', 'lungi', 'shirt', 'shirt']);
      const skin = pick(P.skin);
      switch (look) {
        case 'annachi': return { skin: '#734a2e', top: '#f7f7f2', sleeves: 'half', lower: 'veshti', lowerColor: '#f5f3ea', border: '#c9a227', hair: 'short', moustache: true, towel: '#d9331f', belly: true };
        case 'shopboy': return { skin, top: '#fccc1a', sleeves: 'half', lower: 'pants', lowerColor: '#2f3a52', hair: 'short' };
        case 'saree': { const s = pick(P.saree); return { skin, top: pick(['#f2c21a', '#1a59b3', '#26734d', '#cc1a4d']), sleeves: 'short', lower: 'saree', lowerColor: s, border: '#e6c23a', pallu: s, hair: 'long', flowers: r() < 0.6 }; }
        case 'veshti': return { skin, top: pick(['#ffffff', '#f2f2f2', '#e6eef7']), sleeves: 'half', lower: 'veshti', lowerColor: '#f5f3ea', border: pick(['#c9a227', '#1a8a3a', '#2a5ab3']), hair: 'short', moustache: r() < 0.7 };
        case 'lungi': return { skin, top: pick(['#ffffff', '#8cb3e6', '#e6d999']), sleeves: 'half', lower: 'lungi', lowerColor: pick(['#2a5ab3', '#1a7a5a', '#7a2a2a']), hair: 'short', moustache: r() < 0.8 };
        case 'kid': return { skin, top: '#ffffff', sleeves: 'short', lower: 'shorts', lowerColor: '#1a3a7a', hair: 'short', small: true };
        default: return { skin, top: pick(P.shirt), sleeves: r() < 0.5 ? 'full' : 'half', lower: 'pants', lowerColor: pick(['#2f3a52', '#3a3a3a', '#5a4a3a', '#1f2a44']), hair: 'short', moustache: r() < 0.5 };
      }
    }

    make(look, label) {
      const scene = this.scene, holder = new BABYLON.TransformNode('person' + this.count, scene);
      const p = { holder, anims: {}, speed: 0 };
      const o = this.outfit(look || 'random');
      const scale = (o.small ? 1.25 : 1.72) / this.height;
      holder.scaling = V(scale, scale, scale);
      if (this.container) {
        const n = this.count;
        const inst = this.container.instantiateModelsToScene(name => name + '_' + n, true, { doNotInstantiate: true });
        const root = inst.rootNodes[0];
        root.parent = holder; root.position.y -= this.feet;
        let face = null;
        for (const m of root.getChildMeshes()) {
          m.receiveShadows = true; this.shadows.addShadowCaster(m); m.isPickable = false;
          // the clothes are painted onto the body itself, so they bend with it and leave no gaps
          const f = this.paint(m, o);
          if (f && !face) face = { mesh: m, ...f };
          const mat = m.material;
          if (mat) {
            if ('albedoColor' in mat) { mat.albedoColor = new BABYLON.Color3(1, 1, 1); mat.metallic = 0; mat.roughness = 0.82; }
            else { mat.diffuseColor = new BABYLON.Color3(1, 1, 1); mat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05); }
          }
        }
        holder.computeWorldMatrix(true);
        root.getDescendants(false).forEach(d => d.computeWorldMatrix && d.computeWorldMatrix(true));
        const bones = {};
        for (const d of root.getDescendants(false)) {
          const key = d.name.replace(/_\d+$/, '').replace(/^mixamorig:?/i, '').toLowerCase();
          if (!bones[key]) bones[key] = d;
        }
        this.dress(p, o, bones, face);
        for (const g of inst.animationGroups) {
          g.stop();
          const nm = g.name.toLowerCase();
          for (const key of ['idle', 'walk', 'run']) if (nm.includes(key) && !p.anims[key]) p.anims[key] = g;
        }
        for (const key of ['idle', 'walk', 'run']) {
          const g = p.anims[key];
          if (g) { g.start(true, 0.9 + this.rnd() * 0.2, g.from, g.to, false); g.setWeightForAllAnimatables(key === 'idle' ? 1 : 0); g.goToFrame(g.from + this.rnd() * (g.to - g.from)); }
        }
      } else {
        const body = BABYLON.MeshBuilder.CreateCapsule('simple', { height: 1.7 / scale, radius: 0.25 / scale }, scene);
        body.material = this.mat(o.top); body.parent = holder; body.position.y = 0.85 / scale; this.shadows.addShadowCaster(body);
      }
      if (label) this.nameTag(label, holder, 2.15 / scale);
      this.count++;
      return p;
    }

    // Paints each vertex of the body by the bone that moves it: head and hands are skin, the chest and arms are the
    // shirt or blouse, the legs are trousers or the wrap underneath, the top and back of the head is hair.
    // Returns where the face is (in the mesh's own space) so eyes and a moustache can be placed on it.
    paint(mesh, o) {
      const sk = mesh.skeleton, pos = mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
      const idx = mesh.getVerticesData(BABYLON.VertexBuffer.MatricesIndicesKind), wts = mesh.getVerticesData(BABYLON.VertexBuffer.MatricesWeightsKind);
      if (!sk || !pos || !idx || !wts) return null;
      mesh.makeGeometryUnique();
      const part = sk.bones.map(b => {
        const n = b.name.replace(/^mixamorig:?/i, '').replace(/_\d+$/, '').toLowerCase();
        if (/head|neck|eye/.test(n)) return 'head';
        if (/hand|thumb|index|middle|ring|pinky/.test(n)) return 'hand';
        if (/forearm/.test(n)) return 'forearm';
        if (/arm|shoulder/.test(n)) return 'arm';
        if (/spine/.test(n)) return 'chest';
        if (/toe/.test(n)) return 'toe';
        if (/foot/.test(n)) return 'foot';
        if (/upleg|hips/.test(n)) return 'thigh';
        if (/leg/.test(n)) return 'shin';
        return 'chest';
      });
      const n = pos.length / 3, which = new Array(n);
      let hb = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }, armY = [], toe = [0, 0], heel = [0, 0];
      for (let v = 0; v < n; v++) {
        let best = 0; for (let k = 1; k < 4; k++) if (wts[v * 4 + k] > wts[v * 4 + best]) best = k;
        which[v] = part[idx[v * 4 + best]];
        if (which[v] === 'toe') { toe[0] += pos[v * 3 + 2]; toe[1]++; } else if (which[v] === 'foot') { heel[0] += pos[v * 3 + 2]; heel[1]++; }
        if (which[v] === 'head') { const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
          hb = { x0: Math.min(hb.x0, x), x1: Math.max(hb.x1, x), y0: Math.min(hb.y0, y), y1: Math.max(hb.y1, y), z0: Math.min(hb.z0, z), z1: Math.max(hb.z1, z) }; }
      }
      // which way the face points: the way the toes point
      const hy = hb.y1 - hb.y0, cz = (hb.z0 + hb.z1) / 2, front = toe[1] && heel[1] ? (toe[0] / toe[1] >= heel[0] / heel[1] ? 1 : -1) : 1;
      const col = (hex) => { const c = C(hex); return [c.r, c.g, c.b]; };
      const skin = col(o.skin), top = col(o.top), lower = col(o.lowerColor || '#2f3a52'), hair = col('#16110e'), sandal = col('#4a3020');
      const lipC = col(T.lerpColor ? '#5a2e22' : '#5a2e22');
      const colors = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) {
        const y = pos[v * 3 + 1], z = pos[v * 3 + 2], w = which[v];
        let c = skin;
        if (w === 'head') {
          const up = (y - hb.y0) / hy, back = (z - cz) * front;
          // hair: the crown, and down the back of the head (longer for long hair)
          if (up > 0.78 || (back < -0.01 && up > (o.hair === 'long' ? 0.25 : 0.45)) || (up > 0.62 && back < 0.035)) c = hair;
          else if (up < 0.22) c = skin;   // neck
        }
        else if (w === 'chest') c = top;
        else if (w === 'arm') c = o.sleeves === 'short' && armY.length ? top : top;
        else if (w === 'forearm') c = o.sleeves === 'full' ? top : skin;
        else if (w === 'thigh') c = lower;
        else if (w === 'shin') c = o.lower === 'shorts' ? skin : lower;
        else if (w === 'foot' || w === 'toe') c = o.small ? skin : sandal;
        colors[v * 4] = c[0]; colors[v * 4 + 1] = c[1]; colors[v * 4 + 2] = c[2]; colors[v * 4 + 3] = 1;
      }
      mesh.setVerticesData(BABYLON.VertexBuffer.ColorKind, colors, false);
      mesh.useVertexColors = true; mesh.hasVertexAlpha = false;
      if (hb.x0 > hb.x1) return null;
      return { cx: (hb.x0 + hb.x1) / 2, cy: hb.y0 + hy * 0.58, cz, front, frontZ: front > 0 ? hb.z1 : hb.z0, width: hb.x1 - hb.x0, hy, lip: lipC };
    }

    // Loose clothes on top (a saree, veshti or lungi wrap, the pallu, a towel), and a face: eyes, eyebrows, a moustache.
    dress(p, o, bones, face) {
      const scene = this.scene, b = k => bones[k];
      const at = node => node ? node.getAbsolutePosition().clone() : null;
      const put = (mesh, bone, hex) => {
        mesh.material = this.mat(hex); mesh.isPickable = false; mesh.receiveShadows = true;
        this.shadows.addShadowCaster(mesh);
        if (bone) mesh.setParent(bone);
      };
      // a tube from one bone to the next, like a sleeve or trouser leg
      const tube = (fromKey, toKey, r1, r2, hex, shorten = 1, name = 'tube') => {
        const A = b(fromKey), B = b(toKey); if (!A || !B) return;
        const a = at(A), c = at(B), dir = c.subtract(a), len = dir.length() * shorten;
        if (len < 0.01) return;
        const m = BABYLON.MeshBuilder.CreateCylinder(name, { height: len, diameterTop: r1 * 2, diameterBottom: r2 * 2, tessellation: 10 }, scene);
        m.position = a.add(dir.normalize().scale(len / 2));
        const up = BABYLON.Axis.Y, axis = BABYLON.Vector3.Cross(up, dir.normalize()), ang = Math.acos(Math.max(-1, Math.min(1, BABYLON.Vector3.Dot(up, dir.normalize()))));
        m.rotationQuaternion = axis.length() < 1e-4 ? BABYLON.Quaternion.Identity() : BABYLON.Quaternion.RotationAxis(axis.normalize(), ang);
        put(m, A, hex);
      };
      const hips = at(b('hips')), neck = at(b('neck')), head = at(b('head'));
      if (!hips || !neck || !head) return;
      const s = o.small ? 0.75 : 1;

      // the lower half
      const ankle = at(b('leftfoot')) || hips.subtract(V(0, 0.85, 0));
      if (o.lower === 'pants' || o.lower === 'shorts') {
        /* painted on the legs */
      } else {
        // saree, veshti or lungi: a wrap from the waist down, fixed to the hips so it sways with them
        const top = hips.y + (o.lower === 'saree' ? 0.2 : 0.06) * s, bottom = ankle.y + (o.lower === 'lungi' ? 0.12 : 0.03);
        const wrap = BABYLON.MeshBuilder.CreateCylinder('wrap', { height: top - bottom, diameterTop: 0.36 * s, diameterBottom: (o.lower === 'saree' ? 0.56 : 0.48) * s, tessellation: 16 }, scene);
        wrap.position = V(hips.x, (top + bottom) / 2, hips.z); wrap.scaling.z = 0.8;
        put(wrap, b('hips'), o.lowerColor);
        if (o.lower === 'lungi') wrap.material = this.checks(o.lowerColor);
        if (o.border) {
          const band = BABYLON.MeshBuilder.CreateCylinder('border', { height: 0.07, diameter: (o.lower === 'saree' ? 0.57 : 0.49) * s, tessellation: 16 }, scene);
          band.position = V(hips.x, bottom + 0.05, hips.z); band.scaling.z = 0.8;
          put(band, b('hips'), o.border);
        }
      }
      if (o.pallu) {   // the end of the saree, over the left shoulder and across the body
        const sh = at(b('leftshoulder')) || neck;
        const pallu = BABYLON.MeshBuilder.CreateBox('pallu', { width: 0.16, height: 0.62, depth: 0.27 }, scene);
        pallu.position = V((sh.x + hips.x) / 2, (sh.y + hips.y + 0.2) / 2, (sh.z + hips.z) / 2);
        pallu.rotation.z = 0.5;
        put(pallu, b('spine2') || b('spine1'), o.pallu);
      }
      if (o.towel) {
        const sh = at(b('rightshoulder')) || neck;
        const towel = BABYLON.MeshBuilder.CreateBox('towel', { width: 0.1, height: 0.05, depth: 0.42 }, scene);
        towel.position = sh.add(V(0, 0.04, 0));
        put(towel, b('rightshoulder') || b('spine2'), o.towel);
      }

      // the head: a bun with jasmine for long hair, and the face
      const hb = b('head'), hc = head.add(V(0, 0.1 * s, 0));
      if (o.hair === 'long') {
        const bun = BABYLON.MeshBuilder.CreateSphere('bun', { diameter: 0.12 * s, segments: 10 }, scene);
        bun.position = hc.subtract(V(0, 0, 1).scale(0.11 * s)).add(V(0, -0.02, 0));
        put(bun, hb, '#16110e');
        if (o.flowers) {
          const jasmine = BABYLON.MeshBuilder.CreateTorus('jasmine', { diameter: 0.13 * s, thickness: 0.028, tessellation: 14 }, scene);
          jasmine.position = bun.getAbsolutePosition().clone(); jasmine.rotation.x = Math.PI / 2;
          put(jasmine, hb, '#fbfbf2');
        }
      }
      if (face && hb) {
        // positions found on the body's own head, then turned into world positions (the character is in its rest pose now)
        const wm = face.mesh.getWorldMatrix(), at3 = (x, y, z) => BABYLON.Vector3.TransformCoordinates(V(x, y, z), wm);
        const fz = face.frontZ, F = face.front, wd = face.width, hy = face.hy, ey = face.cy + hy * 0.06;
        const dot = (name, x, y, z, w, h, d, hex) => {
          const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
          const p0 = at3(x, y, z), p1 = at3(x, y, z + F); m.position = p0;
          m.lookAt(p1); put(m, hb, hex); m.receiveShadows = false;
          return m;
        };
        for (const sx of [-1, 1]) {
          const ex = face.cx + sx * wd * 0.2;
          const eye = BABYLON.MeshBuilder.CreateSphere('eye', { diameter: wd * 0.13, segments: 6 }, scene);
          eye.position = at3(ex, ey, fz - F * wd * 0.07); eye.scaling = V(1, 0.75, 0.5); put(eye, hb, '#1a1210');
          dot('brow', ex, ey + hy * 0.075, fz - F * wd * 0.06, wd * 0.2, hy * 0.022, wd * 0.05, '#1a1210');
        }
        if (o.moustache) dot('moustache', face.cx, face.cy - hy * 0.12, fz - F * wd * 0.08, wd * 0.34, hy * 0.035, wd * 0.08, '#16110e');
        dot('mouth', face.cx, face.cy - hy * 0.18, fz - F * wd * 0.09, wd * 0.2, hy * 0.018, wd * 0.05, '#5a2e22');
        if (!o.small && o.lower === 'saree') {   // a pottu on the forehead
          const pottu = BABYLON.MeshBuilder.CreateSphere('pottu', { diameter: wd * 0.06, segments: 6 }, scene);
          pottu.position = at3(face.cx, ey + hy * 0.13, fz - F * wd * 0.03); put(pottu, hb, '#c8102e');
        }
      }
    }
    // a checked lungi
    checks(hex) {
      const key = 'checks' + hex;
      if (!this.mats[key]) {
        const t = new BABYLON.DynamicTexture(key, { width: 128, height: 128 }, this.scene, true), g = t.getContext();
        g.fillStyle = hex; g.fillRect(0, 0, 128, 128);
        g.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < 128; k += 32) { g.fillRect(k, 0, 6, 128); g.fillRect(0, k, 128, 6); }
        g.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 16; k < 128; k += 32) { g.fillRect(k, 0, 3, 128); g.fillRect(0, k, 128, 3); }
        t.update(); t.uScale = 4; t.vScale = 3;
        const m = new BABYLON.StandardMaterial(key, this.scene); m.diffuseTexture = t; m.specularColor = new BABYLON.Color3(0.04, 0.04, 0.04);
        this.mats[key] = m;
      }
      return this.mats[key];
    }
    // which way a bone faces, in the world (the character faces +Z before it is turned)
    forwardOf() { return V(0, 0, 1); }
  };

  // blend idle, walk and run by speed (metres per second)
  T.animate = (p, speed) => {
    p.speed += (speed - p.speed) * 0.15;
    const s = p.speed, w = { idle: Math.max(0, 1 - s / 1.4), walk: s < 1.4 ? s / 1.4 : Math.max(0, 1 - (s - 1.4) / 3), run: Math.max(0, Math.min(1, (s - 1.4) / 3)) };
    for (const k in w) if (p.anims[k]) p.anims[k].setWeightForAllAnimatables(w[k]);
  };
})(window.T);
