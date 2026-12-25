// People: one motion-captured character (Mixamo's X Bot), dressed per person.
// Clothes are simple shapes fixed to the character's bones, so they move with the real captured motion:
// a saree or veshti around the legs, a shirt or blouse on the body, sleeves, hair, a moustache.
(function (T) {
  const { V, C } = T;
  const CHARACTER = { root: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/', file: 'Xbot.glb' };

  // The realistic people (Microsoft Rocketbox, MIT licence, see models/people), each with their own idle, walk and run.
  const PEOPLE = 'models/people/';

  T.People = class {
    constructor(scene, shadows, nameTag) { this.crowd = [];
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
    // the realistic people: two men and a woman. Whoever can't load is drawn as the simple figure instead
    async loadReal() {
      this.real = {}; this.hair = this.strandTexture(); this.realMats = {};
      const pbr = (name, color, normal, rough) => {
        const m = new BABYLON.PBRMaterial(name, this.scene); m.metallic = 0; m.roughness = rough; m.albedoTexture = this.tex(color); if (normal) m.bumpTexture = this.tex(normal);
        m.emissiveTexture = m.albedoTexture; m.emissiveColor = new BABYLON.Color3(0.3, 0.3, 0.3);   // soft light from the sky and ground, so nobody is black in the shade
        return m;
      };
      this.realMat = (kind, part, cloth) => {
        const key = kind + part + (/body|head/.test(part) ? cloth : '');
        if (this.realMats[key]) return this.realMats[key];
        let m;
        const layer = /strands(\d+)/.exec(part);
        if (layer) {   // hair: nine thin layers, each keeping only the strands long enough to reach it
          const f = (Number(layer[1]) + 1) / 9, c1 = 0.006 + 0.085 * f * f;
          m = new BABYLON.PBRMaterial(key, this.scene); m.metallic = 0; m.roughness = 0.78; m.albedoTexture = this.hair; m.albedoColor = new BABYLON.Color3(c1 * 1.15, c1, c1 * 0.95);
          m.emissiveColor = new BABYLON.Color3(c1 * 0.25, c1 * 0.22, c1 * 0.2); m.useAlphaFromAlbedoTexture = true; m.transparencyMode = 1; m.alphaCutOff = 0.04 + 0.78 * (f - 1 / 9); m.backFaceCulling = false;
        } else if (part === 'opacity') {   // loose hair and lashes
          const g = kind === 'woman' ? 0.42 : 0.3;
          m = new BABYLON.PBRMaterial(key, this.scene); m.metallic = 0; m.roughness = 0.62; m.albedoTexture = this.tex(kind + '_opacity.png', true); m.albedoColor = new BABYLON.Color3(g, g * 0.94, g * 0.94);
          m.emissiveTexture = m.albedoTexture; m.emissiveColor = new BABYLON.Color3(g / 4, g / 4.3, g / 4.3); m.useAlphaFromAlbedoTexture = true; m.transparencyMode = 1; m.alphaCutOff = 0.5; m.backFaceCulling = false;
        } else m = pbr(key, part === 'body' ? `${kind}_${cloth}.jpg` : cloth === 'body' ? `${kind}_head.jpg` : `${kind}_${cloth}_head.jpg`, `${kind}_${part}_normal.jpg`, part === 'body' ? 0.85 : 0.62);
        return (this.realMats[key] = m);
      };
      await Promise.all(['man', 'man2', 'woman'].map(async kind => {
        try { const c = await BABYLON.SceneLoader.LoadAssetContainerAsync(PEOPLE, kind + '.glb?v=2', this.scene); c.animationGroups.forEach(g => g.stop()); this.real[kind] = c; }
        catch (e) { console.warn('No realistic ' + kind + ', using the simple figure', e); }
      }));
    }
    tex(file, alpha) {
      this.texs = this.texs || {};
      if (!this.texs[file]) { const t = new BABYLON.Texture(PEOPLE + file + '?v=3', this.scene, false, true); t.hasAlpha = !!alpha; t.anisotropicFilteringLevel = 8; this.texs[file] = t; }
      return this.texs[file];
    }
    // who plays each part: [which person, which version of them]. Each version has its own face (skin tone, moustache, beard,
    // grey hair) and clothes. Everyone gets a turn before anyone is repeated, so neighbours don't look alike.
    next(kind) {
      const ALL = { woman: ['body', 'rose', 'yellow', 'plum'].map(c => ['woman', c]), man: [...['blue', 'white', 'mustard', 'maroon', 'green'].map(c => ['man', c]), ...['cream', 'sky', 'rust', 'olive'].map(c => ['man2', c])] };
      const bags = this.bags = this.bags || {};
      if (!bags[kind] || !bags[kind].length) { const b = ALL[kind].slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } bags[kind] = b; }
      return bags[kind].pop();
    }
    cast(look) {
      const r = this.rnd, woman = () => this.next('woman'), man = () => this.next('man');
      switch (look) {
        case 'you': return ['man', 'body'];
        case 'youWoman': return ['woman', 'body'];
        case 'annachi': return ['man2', 'cream'];
        case 'shopboy': return ['man', 'mustard'];
        case 'mani': return ['man2', 'rust'];
        case 'selvam': return ['man', 'green'];
        case 'kid': return null;   // no children in this set yet
        case 'saree': case 'churidar': return woman();
        case 'random': return r() < 0.42 ? woman() : man();
        default: return man();
      }
    }
    // white strands on a tile; how solid a spot is says how far out that strand reaches
    strandTexture() {
      const N = 512, t = new BABYLON.DynamicTexture('strands', { width: N, height: N }, this.scene, true), g = t.getContext(), img = g.createImageData(N, N), a = new Float32Array(N * N), rnd = T.random(909);
      const lock = Array.from({ length: 64 }, () => 0.45 + rnd() * 0.55);   // some locks are longer than others
      for (let k = 0; k < 1500; k++) {
        const cx = rnd() * N, cy = rnd() * N, tall = lock[(Math.floor(cy / 64) * 8 + Math.floor(cx / 64)) % 64] * (0.55 + rnd() * 0.45), r = 3 + rnd() * 3, lean = (rnd() - 0.5) * 0.7;
        for (let y = -22; y <= 22; y++) for (let x = -14; x <= 14; x++) {
          const q = 1 - Math.hypot((x - y * lean) / r, y / 20); if (q <= 0) continue;
          const i = ((Math.floor(cy + y) + N) % N) * N + ((Math.floor(cx + x) + N) % N); a[i] = Math.max(a[i], tall * Math.pow(q, 0.7));
        }
      }
      for (let i = 0; i < N * N; i++) { const s = 90 + 165 * a[i]; img.data.set([s, s, s, Math.max(24, 255 * a[i])], i * 4); }
      g.putImageData(img, 0, 0); t.update(true, false); t.hasAlpha = true; t.anisotropicFilteringLevel = 8;
      return t;
    }
    // hide and stop the people who are too far away to see
    cull(eye, reach) {
      for (const p of this.crowd) {
        const far = BABYLON.Vector3.Distance(p.holder.absolutePosition, eye) > reach * (p.far ? 0.95 : 1);
        if (far !== !!p.far) { p.far = far; p.root.setEnabled(!far); }
      }
    }
    makeReal([kind, cloth], label, you) {
      const scene = this.scene, n = this.count++, tall = { man: [1.74, 1.825], man2: [1.71, 1.8], woman: [1.62, 1.735] }[kind];
      const k = 0.01 * tall[0] / tall[1] * (you ? 1 : 0.96 + this.rnd() * 0.08);   // the models are in centimetres
      const holder = new BABYLON.TransformNode('person' + n, scene), p = { holder, anims: {}, speed: 0, real: true };
      const wide = you ? 1 : kind === 'woman' ? 0.95 + this.rnd() * 0.12 : 0.92 + this.rnd() * 0.2;   // slim to stout
      holder.scaling = V(k * wide, k, k * wide);
      const inst = this.real[kind].instantiateModelsToScene(name => name + '_' + n, false, { doNotInstantiate: true });
      const root = inst.rootNodes[0]; root.parent = holder;
      for (const m of root.getChildMeshes()) {
        const part = /real_([a-z]+\d?)/.exec(m.name)[1];
        if (/strands/.test(part) && !you && (cloth === 'green' || !/strands[147]/.test(part))) { m.dispose(); continue; }   // all nine layers of hair only for you: it's the head you see up close
        m.material = this.realMat(kind, part, cloth);
        m.receiveShadows = true; m.isPickable = false; if (you) m.alwaysSelectAsActiveMesh = true;
        if (!/opacity|strands/.test(part)) this.shadows.addShadowCaster(m);
      }
      p.bones = {}; p.root = root; p.rootY = root.position.y; p.lift = 0; p.on = { idle: true, walk: true, run: true }; if (!you) this.crowd.push(p);
      for (const d of root.getDescendants(false)) p.bones[d.name.replace(/_\d+$/, '').replace(/^Bip01_?/, '').toLowerCase() || 'root'] = d;
      for (const [s, q] of [['left', 'l_'], ['right', 'r_']]) { p.bones[s + 'arm'] = p.bones[q + 'upperarm']; p.bones[s + 'forearm'] = p.bones[q + 'forearm']; p.bones[s + 'hand'] = p.bones[q + 'hand']; }   // the names the scooter uses
      for (const g of inst.animationGroups) {
        g.stop(); const key = ['idle', 'walk', 'run'].find(q => g.name.toLowerCase().includes(q));
        if (key) { p.anims[key] = g; g.start(true, 1, g.from, g.to, false); g.setWeightForAllAnimatables(key === 'idle' ? 1 : 0); if (!you) g.goToFrame(g.from + this.rnd() * (g.to - g.from)); }
      }
      if (label) this.nameTag(label, holder, (tall[0] + 0.31) / k);
      return p;
    }
    mat(hex) {
      if (!this.mats[hex]) { const m = new BABYLON.StandardMaterial('cloth' + hex, this.scene); m.diffuseColor = C(hex); m.specularColor = new BABYLON.Color3(0.04, 0.04, 0.04); this.mats[hex] = m; }
      return this.mats[hex];
    }
    // look: annachi, shopboy, saree, veshti, lungi, shirt, kid, random
    outfit(look) {
      const r = this.rnd, pick = a => a[Math.floor(r() * a.length)], P = T.PALETTE;
      if (look === 'random') look = pick(['shirt', 'shirt', 'shirt', 'churidar', 'churidar', 'churidar', 'saree', 'veshti', 'lungi', 'tshirt']);
      const skin = pick(P.skin);
      switch (look) {
        case 'annachi': return { skin: '#734a2e', top: '#f7f7f2', sleeves: 'half', lower: 'veshti', lowerColor: '#f5f3ea', border: '#c9a227', hair: 'short', moustache: true, towel: '#d9331f', belly: true };
        case 'shopboy': return { skin, top: '#fccc1a', sleeves: 'half', lower: 'pants', lowerColor: '#2f3a52', hair: 'short' };
        case 'saree': { const s = pick(P.saree); return { skin, top: pick(['#f2c21a', '#1a59b3', '#26734d', '#cc1a4d']), sleeves: 'short', lower: 'saree', lowerColor: s, border: '#e6c23a', pallu: s, hair: 'long', flowers: r() < 0.6 }; }
        case 'veshti': return { skin, top: pick(['#ffffff', '#f2f2f2', '#e6eef7']), sleeves: 'half', lower: 'veshti', lowerColor: '#f5f3ea', border: pick(['#c9a227', '#1a8a3a', '#2a5ab3']), hair: 'short', moustache: r() < 0.7 };
        case 'lungi': return { skin, top: pick(['#ffffff', '#8cb3e6', '#e6d999']), sleeves: 'half', lower: 'lungi', lowerColor: pick(['#2a5ab3', '#1a7a5a', '#7a2a2a']), hair: 'short', moustache: r() < 0.8 };
        case 'churidar': { const k = pick(['#c8326e', '#2a7a8a', '#e6a51a', '#6a4ab3', '#d9541f', '#2f8a4a']); return { skin, top: k, sleeves: r() < 0.5 ? 'full' : 'half', lower: 'pants', kurta: true, lowerColor: pick(['#f2ead8', '#ffffff', '#e8d8b8', '#2b2b2b']), hair: 'long', flowers: r() < 0.3 }; }
        case 'tshirt': return { skin, top: pick(['#d93a2a', '#2a5ab3', '#f2c21a', '#1a8a5a', '#2b2b2b', '#ffffff']), sleeves: 'short', lower: 'pants', lowerColor: pick(['#2f3a52', '#1f2a44', '#5a4a3a']), hair: 'short' };
        case 'kid': return { skin, top: '#ffffff', sleeves: 'short', lower: 'shorts', lowerColor: '#1a3a7a', hair: 'short', small: true };
        default: return { skin, top: pick(P.shirt), sleeves: r() < 0.5 ? 'full' : 'half', lower: 'pants', lowerColor: pick(['#2f3a52', '#3a3a3a', '#5a4a3a', '#1f2a44']), hair: 'short', moustache: r() < 0.5 };
      }
    }

    make(look, label) {
      const part = this.cast(look), you = look === 'you' || look === 'youWoman';
      if (part && this.real && this.real[part[0]]) return this.makeReal(part, label, you);
      look = { you: 'shirt', youWoman: 'churidar', mani: 'lungi', selvam: 'veshti' }[look] || look;   // the simple figures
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
        p.bones = bones; this.dress(p, o, bones, face);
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
        else if (w === 'thigh') c = o.kurta ? top : lower;   // a kurta comes down to the knee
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
      // (no faces for now: a clean, toy-like look reads better than half-real features)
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
    if (p.real) {   // his steps keep pace with the ground: he walks up to 3 m/s, then breaks into a run
      const s = p.speed, run = Math.max(0, Math.min(1, (s - 3) / 1.6)), move = Math.min(1, s / 0.9), w = { idle: 1 - move, walk: move * (1 - run), run: move * run };
      for (const k in w) if (p.anims[k]) {
        const on = !p.far && w[k] > 0.01;   // a movement nobody sees, or that isn't used now, costs nothing
        if (p.on[k] !== on) { p.on[k] = on; if (on) p.anims[k].play(true); else p.anims[k].pause(); p.anims[k].setWeightForAllAnimatables(on ? w[k] : 0); }
        if (on) p.anims[k].setWeightForAllAnimatables(w[k]);
      }
      if (p.far) return;
      if (p.anims.walk) p.anims.walk.speedRatio = Math.max(0.7, Math.min(1.7, s / 1.4));
      if (p.anims.run) p.anims.run.speedRatio = Math.max(0.8, Math.min(1.6, s / 2.75));
      // the recorded steps push the toes a little below the ground: raise the body by as much, so no shoe sinks in
      const a = p.bones.l_toe0, b = p.bones.r_toe0;
      if (a && b) {
        const low = Math.min(a.absolutePosition.y, b.absolutePosition.y) - p.holder.absolutePosition.y - p.lift;   // as last drawn
        p.lift = Math.max(0, Math.min(0.1, -low)); p.root.position.y = p.rootY + p.lift / p.holder.scaling.y;
      }
      return;
    }
    const s = p.speed, w = { idle: Math.max(0, 1 - s / 1.4), walk: s < 1.4 ? s / 1.4 : Math.max(0, 1 - (s - 1.4) / 3), run: Math.max(0, Math.min(1, (s - 1.4) / 3)) };
    for (const k in w) if (p.anims[k]) p.anims[k].setWeightForAllAnimatables(w[k]);
  };
})(window.T);
