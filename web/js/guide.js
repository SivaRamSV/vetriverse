// Vetri, the AI agent, as a little drone that flies above your shoulder. Copies of Vetri work in the town's
// shops (one runs Annachi Kadai's orders); this copy is your guide. Press Tab or tap it to ask: take me to
// the shops where I work, give me a tour, or what can I do here.
(function (T) {
  const { V, C } = T;
  const $ = id => document.getElementById(id);

  const STOP_TALK = {
    'Town gate': 'Welcome to Our Town. This is the bazaar road. Every shop you see runs on real people, and some of them have an AI helper.',
    'Bus stand': 'The bus stand. Buses to Nagercoil and Kanyakumari leave from here. Soon, an AI agent will tell people when their bus is really coming.',
    'Annachi Kadai': 'Annachi Kadai. Annachi has run this shop since 1987. Another copy of me works inside: I take his WhatsApp orders, check the stock and make the bills. Walk in through the glass doors and you will see me on the big screen.',
    'Tea stall': "Ravi's tea stall. No AI here yet. Just very good tea.",
    'Vegetable market': "The vegetable market. Valli sells here every morning. She is next on the list for an AI helper.",
    'Temple': 'The temple, below the hills. That is the end of the tour. Press Tab any time and I will take you back to Annachi Kadai.',
  };

  T.Guide = class {
    constructor(scene, built, actions) {
      this.scene = scene; this.built = built; this.actions = actions;
      this.tour = null; this.t = 0;
      // the drone: a small body, four arms with spinning rotors, a glowing eye
      const root = new BABYLON.TransformNode('vetriGuide', scene);
      const m = (hex, glow) => { const x = new BABYLON.StandardMaterial('vz' + hex, scene); x.diffuseColor = C(hex); if (glow) { x.emissiveColor = C(hex); x.disableLighting = true; } return x; };
      const body = BABYLON.MeshBuilder.CreateSphere('vzBody', { diameter: 0.32, segments: 12 }, scene);
      body.scaling = V(1, 0.55, 1.2); body.material = m('#f2f2f0'); body.parent = root;
      const band = BABYLON.MeshBuilder.CreateTorus('vzBand', { diameter: 0.3, thickness: 0.03, tessellation: 24 }, scene);
      band.material = m('#ffc93c', true); band.parent = root; band.scaling = V(1, 1, 1.2);
      const eye = BABYLON.MeshBuilder.CreateSphere('vzEye', { diameter: 0.09, segments: 8 }, scene);
      eye.material = m('#3ddc84', true); eye.parent = root; eye.position = V(0, 0, 0.17);
      this.rotors = [];
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * Math.PI / 2, x = Math.sin(a) * 0.26, z = Math.cos(a) * 0.26;
        const arm = BABYLON.MeshBuilder.CreateBox('vzArm', { width: 0.03, height: 0.03, depth: 0.28 }, scene);
        arm.material = m('#2b2b2b'); arm.parent = root; arm.position = V(x / 2, 0.02, z / 2); arm.rotation.y = a;
        const rotor = BABYLON.MeshBuilder.CreateBox('vzRotor', { width: 0.24, height: 0.006, depth: 0.03 }, scene);
        rotor.material = m('#555555'); rotor.parent = root; rotor.position = V(x, 0.06, z);
        this.rotors.push(rotor);
      }
      root.getChildMeshes().forEach(c => { c.isPickable = true; c.metadata = { guide: true }; });
      this.root = root; this.body = body;
      root.position = built.spawn.add(V(0, 3, 0));

      // tour stops, from the places in the town plan
      const find = name => built.markers.find(mk => mk.name.toLowerCase().includes(name));
      this.stops = [{ name: 'Town gate', pos: built.spawn.clone() }];
      for (const [key, name] of [['bus', 'Bus stand'], ['annachi', 'Annachi Kadai'], ['tea', 'Tea stall'], ['market', 'Vegetable market'], ['temple', 'Temple']]) {
        const mk = find(key); if (mk) this.stops.push({ name, pos: mk.pos.clone() });
      }

      // clicking the drone opens its menu
      scene.onPointerObservable.add(pi => {
        if (pi.type === BABYLON.PointerEventTypes.POINTERTAP && pi.pickInfo && pi.pickInfo.hit && pi.pickInfo.pickedMesh && pi.pickInfo.pickedMesh.metadata && pi.pickInfo.pickedMesh.metadata.guide) this.open();
      });
      $('guidebtn').onclick = () => this.toggle();
      this.menu('main');
    }

    get isOpen() { return $('guide').style.display === 'block'; }
    toggle() { this.isOpen ? this.close() : this.open(); }
    // like GTA's menus: the world goes black and white and slows down behind the menu
    open() { if (!this.isOpen) this.actions.menuOpened && this.actions.menuOpened(); $('guide').style.display = 'block'; this.menu(this.tour ? 'touring' : 'main'); }
    close() { if (this.isOpen) this.actions.menuClosed && this.actions.menuClosed(); $('guide').style.display = 'none'; }
    // up/down and Enter to choose, like a game menu
    key(code) {
      if (!this.isOpen) return false;
      const btns = [...$('guideOpts').querySelectorAll('button:not(:disabled)')];
      if (!btns.length) return false;
      let i = btns.indexOf(document.activeElement);
      if (code === 'ArrowDown') { btns[(i + 1) % btns.length].focus(); return true; }
      if (code === 'ArrowUp') { btns[(i - 1 + btns.length) % btns.length].focus(); return true; }
      if (code === 'Escape') { this.close(); return true; }
      return false;
    }

    // what the drone says, and the choices it offers
    menu(which) {
      const say = $('guideSay'), opts = $('guideOpts');
      const choices = {
        main: ['Vanakkam! I am Vetri, an AI agent. Copies of me work in the shops of this town, and this one is your guide. Right now I am switched on in Annachi Kadai, where I take the orders. What would you like?', [
          ['Ask me anything', () => { this.close(); this.actions.askGuide(); }],
          ['Take me to the shops where I work', () => this.menu('shops')],
          ['Give me a tour of the town', () => this.startTour()],
          ['What can I do here?', () => this.menu('help')],
        ]],
        shops: ['Here is where I am working. Go in, talk to Annachi, and see how the shop runs with me:', [
          ['Annachi Kadai · I take the orders here', () => { this.close(); this.actions.goInsideShop(); }],
          ['Sri Lakshmi Textiles · I start here soon', null],
          ['Government Hospital · I start here soon', null],
          ['Back', () => this.menu('main')],
        ]],
        help: ['Here is what you can do:', [
          ['↑ walk, ← → turn, Shift run, Space jump', null],
          ['Walk into a yellow circle to go inside', null],
          ["E at Annachi's counter: talk and order", null],
          ['C your own eyes, M the map, G me', null],
          ['Back', () => this.menu('main')],
        ]],
        touring: [`We are on the tour. Next stop: ${this.tour ? this.stops[this.tour.i].name : ''}.`, [
          ['Skip to the next stop', () => this.next(true)],
          ['Stop the tour', () => { this.tour = null; this.menu('main'); this.close(); }],
          ['Close', () => this.close()],
        ]],
      };
      const [text, list] = choices[which];
      say.textContent = text;
      opts.innerHTML = '';
      for (const [label, fn] of list) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
        if (fn) b.onclick = fn; else b.disabled = true;
        opts.appendChild(b);
      }
      const first = opts.querySelector('button:not(:disabled)'); if (first) setTimeout(() => first.focus(), 0);
    }
    speak(text) { if (!this.isOpen) this.actions.menuOpened && this.actions.menuOpened(); $('guide').style.display = 'block'; $('guideSay').textContent = text; $('guideOpts').innerHTML = ''; const b = document.createElement('button'); b.type = 'button'; b.textContent = this.tour ? 'OK, lead on' : 'Thanks'; b.onclick = () => this.close(); $('guideOpts').appendChild(b); setTimeout(() => b.focus(), 0); }

    startTour() {
      this.actions.goOutside();
      this.tour = { i: 0, arrived: false };
      this.speak('Follow me! I will fly to each place and wait for you there. ' + STOP_TALK['Town gate']);
      this.tour.i = 1;
    }
    next(skip) {
      if (!this.tour) return;
      this.tour.i++;
      if (this.tour.i >= this.stops.length) { this.tour = null; this.close(); return; }
      if (skip) this.menu('touring');
    }

    // follow you, or lead the tour; returns a line for the top of the screen while touring
    update(dt, you, heading, indoors) {
      this.t += dt;
      for (const r of this.rotors) r.rotation.y += dt * 40;
      const facing = V(Math.sin(heading), 0, Math.cos(heading)), right = V(Math.cos(heading), 0, -Math.sin(heading));
      let target, line = null;
      if (this.tour && !indoors) {
        const stop = this.stops[this.tour.i];
        const d = BABYLON.Vector3.Distance(you, stop.pos);
        // lead the way: fly a few metres ahead of you towards the stop, and wait if you fall behind
        const toStop = stop.pos.subtract(you); toStop.y = 0;
        const lead = toStop.length() > 0.1 ? toStop.normalize().scale(Math.min(6, d)) : V(0, 0, 0);
        target = you.add(lead).add(V(0, 3.0, 0));
        line = `Follow Vazhi · ${stop.name} · ${d.toFixed(0)} m`;
        if (d < 9) {
          this.speak(STOP_TALK[stop.name] || stop.name);
          this.next(false);
        }
      } else {
        target = you.add(facing.scale(-0.9)).add(right.scale(0.75)).add(V(0, indoors ? 2.1 : 2.4, 0));
      }
      const pos = this.root.position, k = Math.min(1, dt * 2.5);
      pos.copyFrom(BABYLON.Vector3.Lerp(pos, target, k));
      pos.y += Math.sin(this.t * 2.4) * 0.004;
      const look = this.tour && !indoors ? this.stops[this.tour.i].pos.subtract(pos) : facing;
      this.root.rotation.y = Math.atan2(look.x, look.z);
      this.root.rotation.z = Math.sin(this.t * 1.7) * 0.06;
      return line;
    }
    jumpTo(p) { this.root.position.copyFrom(p.add(V(0.8, 2.3, -0.8))); }
  };
})(window.T);
