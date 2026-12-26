// Vetri, the AI agent, as a small floating companion beside your shoulder. Copies of Vetri work in the town's
// shops (Annachi Kadai's orders, Town Threads' customers); this copy is your guide. Press Tab or tap it to ask: take me to
// the shops where I work, give me a tour, or what can I do here.
(function (T) {
  const { V, C } = T;
  const $ = id => document.getElementById(id);

  const STOP_TALK = {
    'Town gate': 'Welcome to Vetriverse. This is the bazaar road. Every shop you see runs on real people, and some of them have an AI helper.',
    'Town Threads': "Town Threads, the textile shop. Selvi runs it, and another copy of me is her newest staff member: I answer the customers' WhatsApp with photos of real sarees from the shelves. Walk in through the glass doors and talk to Selvi at her billing counter or Kumar, the salesman, at the long counter. To message the shop, use your phone.",
    'Annachi Kadai': 'Annachi Kadai. Annachi has run this shop since 1987. Another copy of me works inside: I take his WhatsApp orders, check the stock and make the bills. Walk in through the glass doors and you will see me on the big screen.',
    'Tea stall': "Ravi's tea stall. No AI here yet. Just very good tea.",
    'Vegetable market': "The vegetable market. Valli sells here every morning. She is next on the list for an AI helper.",
    'Temple': 'The temple, below the hills. That is the end of the tour. Open the menu any time and I will take you back to the shops where I work.',
  };

  T.Guide = class {
    constructor(scene, built, actions) {
      this.scene = scene; this.built = built; this.actions = actions;
      this.tour = null; this.t = 0;
      // the companion: a white shell floating in the air, a dark glass face with two bright eyes, and a ring of light turning around it
      const root = new BABYLON.TransformNode('vetriGuide', scene);
      const m = (name, hex, glow, alpha = 1) => { const x = new BABYLON.StandardMaterial(name, scene); x.diffuseColor = C(hex); x.specularColor = C(glow ? '#000000' : '#ffffff'); x.specularPower = 90; x.emissiveColor = glow ? C(hex) : C(hex).scale(0.16); if (glow) x.disableLighting = true; x.alpha = alpha; return x; };
      const shell = m('vzShell', '#f3f5f8'), glass = m('vzGlass', '#0b1020'), cyan = m('vzCyan', '#6ff2ff', true), gold = m('vzGold', '#ffc93c', true), dark = m('vzDark', '#2a3142');
      const head = new BABYLON.TransformNode('vzHead', scene); head.parent = root;
      const part = (mesh, mat, x, y, z, parent = head) => { mesh.material = mat; mesh.parent = parent; mesh.position.set(x, y, z); return mesh; };
      const body = part(BABYLON.MeshBuilder.CreateSphere('vzBody', { diameter: 0.34, segments: 14 }, scene), shell, 0, 0, 0); body.scaling.set(1.08, 0.94, 1);
      part(BABYLON.MeshBuilder.CreateSphere('vzFace', { diameter: 0.29, segments: 14 }, scene), glass, 0, 0.005, 0.052).scaling.set(1.0, 0.74, 0.86);
      this.eyes = [-1, 1].map(i => { const e = part(BABYLON.MeshBuilder.CreateSphere('vzEye', { diameter: 0.05, segments: 16 }, scene), cyan, i * 0.052, 0.014, 0.166); e.scaling.set(0.8, 1.25, 0.4); e.rotation.y = i * 0.3; return e; });
      for (const i of [-1, 1]) {   // the ears: small pods with a line of light
        const ear = part(BABYLON.MeshBuilder.CreateCylinder('vzEar', { diameter: 0.13, height: 0.035, tessellation: 32 }, scene), dark, i * 0.187, 0, 0); ear.rotation.z = Math.PI / 2;
        part(BABYLON.MeshBuilder.CreateTorus('vzEarLight', { diameter: 0.09, thickness: 0.012, tessellation: 32 }, scene), gold, i * 0.207, 0, 0).rotation.z = Math.PI / 2;
      }
      part(BABYLON.MeshBuilder.CreateCylinder('vzStem', { diameter: 0.01, height: 0.07, tessellation: 8 }, scene), dark, 0, 0.185, -0.02);
      part(BABYLON.MeshBuilder.CreateSphere('vzTip', { diameter: 0.028, segments: 12 }, scene), gold, 0, 0.226, -0.02);
      this.ring = part(BABYLON.MeshBuilder.CreateTorus('vzRing', { diameter: 0.56, thickness: 0.011, tessellation: 40 }, scene), cyan, 0, -0.03, 0, root);
      this.sat = part(BABYLON.MeshBuilder.CreateSphere('vzSat', { diameter: 0.036, segments: 12 }, scene), gold, 0.28, 0, 0, this.ring);
      this.jet = part(BABYLON.MeshBuilder.CreateCylinder('vzJet', { diameterTop: 0.12, diameterBottom: 0.02, height: 0.12, tessellation: 24 }, scene), m('vzJetMat', '#6ff2ff', true, 0.35), 0, -0.215, 0, root);
      this.head = head;
      root.getChildMeshes().forEach(c => { c.isPickable = true; c.metadata = { guide: true }; });
      this.root = root; this.body = body;
      root.position = built.spawn.add(V(0, 3, 0));

      // tour stops, from the places in the town plan
      const find = name => built.markers.find(mk => mk.name.toLowerCase().includes(name));
      this.stops = [{ name: 'Town gate', pos: built.spawn.clone() }];
      for (const [key, name] of [['threads', 'Town Threads'], ['annachi', 'Annachi Kadai'], ['tea', 'Tea stall'], ['market', 'Vegetable market'], ['temple', 'Temple']]) {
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
    close() { clearTimeout(this.film); $('guideShow').textContent = ''; if (this.isOpen) this.actions.menuClosed && this.actions.menuClosed(); $('guide').style.display = 'none'; }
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
      $('guide').classList.remove('show');
      const name = this.actions.name(), choices = {
        hello: [`Welcome${name ? ' ' + name : ''}! I am Vetri, an AI agent. I work in two shops in this town. Which one shall I show you around?`, [
          ['Annachi Kadai, the grocery', () => this.showOrder(0)],
          ['Town Threads, the textile shop', () => this.showThreads(0)],
          ['No, I will explore on my own', () => this.close()],
          ['What else can I do here?', () => this.menu('main')],
        ]],
        main: ['Welcome! I am Vetri, an AI agent. Copies of me work in the shops of this town, and this one is your guide. Right now I am switched on in Annachi Kadai, where I take the orders, and in Town Threads, the textile shop. What would you like?', [
          ['Guided tour: how an order works in Annachi Kadai', () => this.showOrder(0)],
          ['Guided tour: Town Threads, the textile shop', () => this.showThreads(0)],
          ['Ask me anything', () => { this.close(); this.actions.askGuide(); }],
          ['Take me to the shops where I work', () => this.menu('shops')],
          ['Give me a tour of the town', () => this.startTour()],
          ['What can I do here?', () => this.menu('help')],
          ['I will explore on my own', () => this.close()],
        ]],
        shops: ['Here is where I am working. Go in, talk to Annachi, and see how the shop runs with me:', [
          ['Annachi Kadai · I take the orders here', () => { this.close(); this.actions.goInsideShop(); }],
          ['Town Threads · I help the salesmen here', () => this.showThreads(0)],
          ['Government Hospital · I start here soon', null],
          ['Back', () => this.menu('main')],
        ]],
        help: ['Here is what you can do:', [
          [T.isTouch ? 'Use the circle to walk and turn, drag to look, pinch to zoom' : '↑ walk, ← → turn, Shift run, Space jump', null],
          ['Walk into a yellow circle to go inside', null],
          [T.isTouch ? "At Annachi's counter, tap Talk to order" : "E at Annachi's counter: talk and order", null],
          [T.isTouch ? "At Town Threads, tap its button, or the salesman's or Selvi's tablet" : "T at Town Threads: see its screens · E near Selvi or Kumar: talk to them · P: message the shop on your phone", null],
          [T.isTouch ? 'The buttons on the left: your phone, the map, your eyes, god view' : 'C your own eyes, M the map, G god view', null],
          ['Back', () => this.menu('main')],
        ]],
        touring: [`We are on the tour. Next stop: ${this.tour ? this.stops[this.tour.i].name : ''}.`, [
          ['Skip to the next stop', () => this.next(true)],
          ['Stop the tour', () => { this.tour = null; this.menu('main'); this.close(); }],
          ['Close', () => this.close()],
        ]],
      };
      this.list(...choices[which]);
    }
    list(text, list) {
      const say = $('guideSay'), opts = $('guideOpts');
      clearTimeout(this.film); $('guideShow').textContent = '';
      say.textContent = text;
      opts.innerHTML = '';
      for (const [label, fn] of list) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
        if (fn) b.onclick = fn; else b.disabled = true;
        opts.appendChild(b);
      }
      const first = opts.querySelector('button:not(:disabled)'); if (first) setTimeout(() => first.focus(), 0);
    }
    speak(text) { clearTimeout(this.film); $('guideShow').textContent = ''; if (!this.isOpen) this.actions.menuOpened && this.actions.menuOpened(); $('guide').style.display = 'block'; $('guideSay').textContent = text; $('guideOpts').innerHTML = ''; const b = document.createElement('button'); b.type = 'button'; b.textContent = this.tour ? 'OK, lead on' : 'Thanks'; b.onclick = () => this.close(); $('guideOpts').appendChild(b); setTimeout(() => b.focus(), 0); }

    greet() { this.open(); this.menu('hello'); }   // when you walk into the town
    // the guided tour plays by itself, like a short film: an example order, each step where it happens in the shop
    showOrder(i) {
      const a = this.actions;
      if (i === 0) a.menuClosed();
      const steps = [
        { at: 'counter', say: 'Come with me. Two shops in this town work with an AI agent, and this is the first: Annachi Kadai. This is Annachi. Raja packs, Mani delivers, and Selvam looks after the godown. I am Vetri: I take the orders and keep the stock.' },
        { at: 'counter', say: 'Say you are a customer. You want 2 kg of rice and 2 litres of oil. You just send a WhatsApp message, the way you talk. It looks like this.', chat: [['you', 'Anna, 2 kg ponni arisi, 2 litre sunflower oil venum']] },
        { at: 'counter', tablet: 'annachi', say: "I read it, check the shelves and make the bill: rice ₹96, oil ₹320, total ₹416. This is Annachi's own tablet, live from the shop. I ask him only when I need his okay." },
        { at: 'counter', say: 'A walk-in order works the same way. You tell Annachi what you want, he tells me, and I make the bill. WhatsApp or counter, every order goes into one list.' },
        { at: 'packing', say: 'Raja gets that list on his tablet: what to take, how much, and from which shelf. He ticks each item as he packs, so nothing is forgotten.' },
        { at: 'rack', say: 'The packed bag waits on this rack. Mani takes all the waiting bags in one trip, and the customer gets the bill on WhatsApp.', chat: [['vetri', 'Unga order pack aayiduchu: Ponni rice 2 kg, Sunflower oil 2 L. Bill ₹416. Seekiram veetuku varum.']] },
        { at: 'godown', lorry: true, say: "When something runs low, I notice before the shelf is empty. The wholesaler's lorry brings more, Selvam carries the cartons in, the camera over the shutter counts them, and I update the stock." },
      ];
      if (i >= steps.length) {
        a.tablet(null); a.goSpot('counter'); a.film('counter'); this.shotAt = 'counter';
        this.list('That is how a shop runs with an AI agent. In Town Threads, the textile shop, I do the same for sarees, with photos from the shelves. Do you want to try it yourself?', [
          ['Talk to Annachi and order', () => { this.close(); a.counter(); }],
          ['Send a WhatsApp order', () => { this.close(); a.phone(); }],
          ['Go to Town Threads', () => this.showThreads(0)],
          ['Back', () => this.showOrder(steps.length - 1)],
          ['Watch it again', () => this.showOrder(0)],
          ['I will explore on my own', () => this.close()],
        ]);
        $('guide').classList.add('show'); return;
      }
      const s = steps[i], go = () => { a.tablet(null); this.showOrder(i + 1); };
      if (i === 0 && T.preloadTablet) T.preloadTablet('annachi');   // so it is ready by the time the tour shows it
      if (i === 0 || this.shotAt !== s.at) { a.goSpot(s.at); a.film(s.at); }
      this.shotAt = s.at;
      if (s.lorry) a.lorry();
      const back = () => { a.tablet(null); this.showOrder(i - 1); };
      this.list(s.say, [['Next', go], ...(i ? [['Back', back]] : []), ['Skip the tour', () => { a.tablet(null); this.close(); }]]);
      $('guide').classList.add('show');
      const show = $('guideShow');
      for (const [who, text] of s.chat || []) { const p = document.createElement('p'); p.className = who; p.textContent = text; show.appendChild(p); }
      if (s.tablet) a.tablet(s.tablet);
      const wait = s.lorry ? 19000 : 3500 + s.say.split(' ').length * 300 + (s.chat ? 2500 : 0);   // time to read it without hurrying
      const bar = document.createElement('i'); bar.style.animationDuration = wait + 'ms'; show.appendChild(bar);
      this.film = setTimeout(go, wait);
    }

    // the Town Threads tour: the same kind of short film, walking you through the showroom
    showThreads(i) {
      const a = this.actions;
      if (i === 0) a.menuClosed();
      const steps = [
        { at: 'front', say: "This is Town Threads, Selvi's textile shop. Another copy of me works here as her newest staff member. Come in." },
        { at: 'racks', say: 'Pattu, cotton and soft silk sarees fill the racks. Every piece has a stock number and a photo, and I know its colour by the name shops use, like arakku or mayil kazhuthu.' },
        { at: 'racks', say: 'Say you want a saree for a wedding. You send the shop a WhatsApp message, the way you talk.', chat: [['you', 'Akka, wedding ku arakku pattu venum, 10,000 kulla']] },
        { at: 'racks', tablet: 'threadsCustomer', say: "This is the shop's WhatsApp, live. I search the shelves and answer with photos of real pieces and their prices. If a customer likes one, I keep it aside." },
        { at: 'counter', tablet: 'threadsStaff', say: "This is Kumar the salesman's tablet. While a customer waits, he asks me what we have, and I tell him the price and the shelf. When a new bundle comes, he photographs the supplier's bill and the sarees, and I add each piece." },
        { at: 'billing', say: "This is Selvi's own counter, where customers pay. She owns the shop, and she keeps the bills here." },
        { at: 'billing', tablet: 'threadsOwner', say: "And this is Selvi's tablet: what the AI has cost, what customers asked for that the shop does not have, what is kept aside, and what sold." },
      ];
      if (i === 0) for (const t of ['threadsCustomer', 'threadsStaff', 'threadsOwner']) T.preloadTablet && T.preloadTablet(t);   // ready by the time the tour shows them
      a.tablet(null);
      if (i >= steps.length) {
        this.list('That is how Town Threads works with an AI agent. Do you want to try it?', [
          ['Message the shop on my phone', () => { this.close(); a.messageThreads(); }],
          ["Look at the shop's screens", () => { this.close(); a.threadsTablet(); }],
          ['Back', () => this.showThreads(steps.length - 1)],
          ['Watch it again', () => this.showThreads(0)],
          ['I will explore on my own', () => this.close()],
        ]);
        $('guide').classList.add('show'); return;
      }
      const s = steps[i], go = () => this.showThreads(i + 1);
      if (s.tablet) a.tablet(s.tablet);
      if (i === 0 || this.shotAt !== 'threads-' + s.at) a.threadsSpot(s.at);
      this.shotAt = 'threads-' + s.at;
      this.list(s.say, [['Next', go], ...(i ? [['Back', () => this.showThreads(i - 1)]] : []), ['Skip the tour', () => { a.tablet(null); this.close(); }]]);
      $('guide').classList.add('show');
      const show = $('guideShow');
      for (const [who, text] of s.chat || []) { const p = document.createElement('p'); p.className = who; p.textContent = text; show.appendChild(p); }
      const wait = 3500 + s.say.split(' ').length * 300 + (s.chat ? 2500 : 0);
      const bar = document.createElement('i'); bar.style.animationDuration = wait + 'ms'; show.appendChild(bar);
      this.film = setTimeout(go, wait);
    }

    startTour() {
      this.actions.goOutside();
      this.tour = { i: 0, arrived: false };
      $('guide').classList.remove('show'); this.speak('Follow me! I will fly to each place and wait for you there. ' + STOP_TALK['Town gate']);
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
      const still = this.last && BABYLON.Vector3.Distance(this.last, you) < 0.02 * Math.max(1, dt * 60); this.last = you.clone();
      this.calm = still ? (this.calm || 0) + dt : 0;   // how long you have been standing
      this.ring.rotation.set(0.35 + Math.sin(this.t * 0.9) * 0.12, this.t * 1.6, 0);
      this.jet.scaling.y = 0.85 + Math.sin(this.t * 11) * 0.15;
      const blink = this.t % 4.2 < 0.13 ? 0.12 : 1.25; for (const e of this.eyes) e.scaling.y = blink;
      const facing = V(Math.sin(heading), 0, Math.cos(heading)), right = V(Math.cos(heading), 0, -Math.sin(heading));
      let target, line = null;
      if (this.tour && !indoors) {
        const stop = this.stops[this.tour.i];
        const d = BABYLON.Vector3.Distance(you, stop.pos);
        // lead the way: fly a few metres ahead of you towards the stop, and wait if you fall behind
        const toStop = stop.pos.subtract(you); toStop.y = 0;
        const lead = toStop.length() > 0.1 ? toStop.normalize().scale(Math.min(6, d)) : V(0, 0, 0);
        target = you.add(lead).add(V(0, 3.0, 0));
        line = `Follow Vetri · ${stop.name} · ${d.toFixed(0)} m`;
        if (d < 9) {
          this.speak(STOP_TALK[stop.name] || stop.name);
          this.next(false);
        }
      } else {
        target = you.add(facing.scale(indoors ? 0.7 : 0.25)).add(right.scale(indoors ? 0.62 : 0.72)).add(V(0, indoors ? 1.85 : 2.0, 0));   // beside your head, a little above it
      }
      const pos = this.root.position, k = Math.min(1, dt * 2.5);
      const size = this.root.scaling.x + ((indoors ? 0.55 : 1) - this.root.scaling.x) * k; this.root.scaling.setAll(size);   // smaller indoors, where the camera is close
      pos.copyFrom(BABYLON.Vector3.Lerp(pos, target, k));
      const shot = this.actions.filmSpot && this.actions.filmSpot();
      if (shot) { pos.copyFrom(shot.at); this.root.scaling.setAll(shot.size); pos.y += Math.sin(this.t * 2.4) * 0.01; }
      else pos.y += Math.sin(this.t * 2.4) * 0.003;
      const look = this.tour && !indoors ? this.stops[this.tour.i].pos.subtract(pos) : facing;
      const cam = this.scene.activeCamera, toCam = cam.globalPosition.subtract(pos), greet = this.isOpen || (!this.tour && this.calm > 0.8 && toCam.length() < 14);   // when you stop, it turns round and looks at you
      let turn = (greet ? Math.atan2(toCam.x, toCam.z) : Math.atan2(look.x, look.z)) - this.root.rotation.y; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.root.rotation.y += turn * Math.min(1, dt * 5);
      this.head.rotation.x = greet ? -Math.atan2(toCam.y, Math.hypot(toCam.x, toCam.z)) * 0.7 : 0.08;
      this.root.rotation.z = Math.sin(this.t * 1.7) * 0.06;
      return line;
    }
    jumpTo(p) { this.root.position.copyFrom(p.add(V(0.8, 2.3, -0.8))); }
  };
})(window.T);
