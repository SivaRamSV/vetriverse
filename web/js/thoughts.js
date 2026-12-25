// From above: a dot over everyone in town. Click one and the camera goes to them, with a bubble saying what is on their mind.
// Raja, Mani and Selvam think with their own AI brain (brain/minds.py) and Annachi's bubble is Vetri's live work, so theirs are real.
// People on the street follow a route for now; their bubble says where that route is really taking them, nothing made up.
(function (T) {
  const { V, C } = T;
  const $ = id => document.getElementById(id);
  const DOING = { packing_table: 'Waiting at the packing table for the next order', refill_shelf: 'Refilling a shelf that is running low', help_front: 'Helping customers at the front',
    help_counter: 'Helping Annachi at the counter', talk_to: 'Off to have a word', tea_break: 'Taking a tea break in the yard', wait_at_rack: 'Waiting by the rack for bags to deliver',
    check_scooter: 'Checking the scooter', help_packing: 'Helping Raja pack', deliver: 'Taking the bags out for delivery' };

  T.Thoughts = class {
    constructor(scene, canvas, built, ctx) {
      this.scene = scene; this.canvas = canvas; this.built = built; this.on = false; this.focus = null; this.minds = null; this.vetri = '';
      const { walkers, standing, traffic, inside } = ctx, shop = built.markers.find(m => m.main).pos;
      const world = h => h.getAbsolutePosition();
      this.all = [];
      const add = (name, at, says, ai) => this.all.push({ name, at, says, ai });
      ctx.standing.forEach((p, i) => { const s = built.people[i], place = this.near(s.at, 45); add((s.name || '').replace(/ \(.*/, '') || 'Someone in town', () => world(p.holder), () => this.waiting(s, place)); });
      for (const w of walkers) add('Someone walking', () => world(w.p.holder), () => {
        const place = this.near(built.road.point(w.road, w.dir > 0 ? w.b : w.a), 60), to = place ? `the ${this.the(place)}` : 'the far end of this street';
        return w.wait > 0 ? `Stopping for a moment. Then on towards ${to}.` : `I'm walking towards ${to}.`;
      });
      for (const v of traffic.list) if (v.driver || v.kind === 'bus') add({ bus: 'Bus driver', auto: 'Auto driver', scooter: 'On a scooter' }[v.kind] || 'Driver', () => world(v.root).add(V(0, v.hgt / 2, 0)), () => {
        const len = built.road.length(v.road), place = this.near(built.road.point(v.road, v.dir > 0 ? Math.min(len, v.d + 60) : Math.max(0, v.d - 60)), 60);
        return place ? `Driving towards the ${this.the(place)}.` : 'Driving on, nobody to drop here.';
      });
      // the shop's own people: they are under a roof, so their dots sit in a row above it
      [['annachi', 'Annachi'], ['raja', 'Raja'], ['mani', 'Mani'], ['selvam', 'Selvam']].forEach(([who, name], i) => add(name, () => shop.add(V((i - 1.5) * 5, 9, 0)), () => this.worker(who), true));

      const m = new BABYLON.StandardMaterial('thoughtDot', scene); m.disableLighting = true; m.emissiveColor = C('#ffffff'); m.fogEnabled = false;
      const ma = m.clone('thoughtDotAi'); ma.emissiveColor = C('#ffcf56');
      const base = [m, ma].map((mat, i) => { const d = BABYLON.MeshBuilder.CreateDisc('thoughtDot' + i, { radius: 1, tessellation: 20 }, scene); d.material = mat; d.isVisible = false; d.isPickable = false; return d; });
      this.dots = this.all.map((p, i) => { const d = base[p.ai ? 1 : 0].createInstance('dot' + i); d.billboardMode = 7; d.isPickable = false; d.setEnabled(false); return d; });

      this.el = document.createElement('div'); this.el.className = 'bubble thought'; this.el.style.display = 'none';
      this.head = document.createElement('b'); this.text = document.createElement('span'); this.el.append(this.head, this.text); $('bubbles').appendChild(this.el);
      let down = null;
      canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
      canvas.addEventListener('pointerup', e => { if (this.on && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) this.pick(e.clientX, e.clientY, e.pointerType === 'touch' ? 36 : 24); down = null; });
      canvas.addEventListener('pointermove', e => { if (this.on && !e.buttons) canvas.style.cursor = this.nearest(e.clientX, e.clientY, 24) ? 'pointer' : ''; });
    }
    the(name) { return name.replace(/^the /i, ''); }
    near(p, reach) {
      let best = null, bd = reach;
      for (const m of this.built.markers) { const d = Math.hypot(m.pos.x - p.x, m.pos.z - p.z); if (d < bd) { bd = d; best = m.name; } }
      return best;
    }
    waiting(s, place) {
      if (/tea/.test(s.name || '')) return 'Making tea for the next customer.';
      if (/vegetables/.test(s.name || '')) return 'Selling vegetables at the market.';
      if (s.name) return `Looking after the ${this.the(place || 'shop')}.`;
      if (s.look === 'kid') return 'Playing with my friends.';
      return place ? `I'm at the ${this.the(place)}.` : 'Just standing here for a while.';
    }
    worker(who) {
      if (!this.minds) return 'The town\'s brain isn\'t connected, so I can\'t think right now.';
      if (who === 'annachi') return `At the counter. My agent Vetri: ${this.vetri || 'waiting for orders'}`;
      const m = this.minds[who]; if (!m) return '…';
      const doing = m.action === 'busy' ? 'Busy: ' + m.note : (DOING[m.action] || '') + (m.item ? ` (${m.item})` : '');
      return m.say ? `“${m.say}” ${doing}.` : doing + '.';
    }
    hear(data) { this.minds = data && data.views ? data.views.minds : null; this.vetri = data ? data.now : ''; }
    show(on) { this.on = on; if (!on) { this.focus = null; this.el.style.display = 'none'; this.canvas.style.cursor = ''; for (const d of this.dots) d.setEnabled(false); } }
    screen(p) {
      const cam = this.scene.activeCamera, eng = this.scene.getEngine(), k = this.canvas.clientWidth / eng.getRenderWidth();
      if (BABYLON.Vector3.Dot(p.subtract(cam.globalPosition), cam.getForwardRay().direction) <= 0) return null;
      const s = BABYLON.Vector3.Project(p, BABYLON.Matrix.Identity(), this.scene.getTransformMatrix(), cam.viewport.toGlobal(eng.getRenderWidth(), eng.getRenderHeight()));
      return { x: s.x * k, y: s.y * k };
    }
    nearest(cx, cy, reach) {
      const r = this.canvas.getBoundingClientRect(); let best = null, bd = reach;
      this.all.forEach((p, i) => { const s = this.screen(this.dots[i].position); if (!s) return; const d = Math.hypot(s.x + r.left - cx, s.y + r.top - cy); if (d < bd) { bd = d; best = p; } });
      return best;
    }
    pick(x, y, reach) { this.focus = this.nearest(x, y, reach); if (this.onFocus) this.onFocus(this.focus); }
    update() {
      if (!this.on) return;
      const cam = this.scene.activeCamera, size = Math.max(0.12, cam.radius * 0.0042);
      this.all.forEach((p, i) => { const d = this.dots[i]; d.setEnabled(true); d.position.copyFrom(p.at()); d.position.y += 2.1 + size * 1.5; d.scaling.setAll(p === this.focus ? size * 1.5 : size); });
      const f = this.focus, s = f && this.screen(this.dots[this.all.indexOf(f)].position);
      if (!s) { this.el.style.display = 'none'; return; }
      const says = f.says(), head = f.name + (f.ai && f.name !== 'Annachi' ? ' · thinking with AI' : '');
      if (this.head.textContent !== head) this.head.textContent = head;
      if (this.text.textContent !== says) this.text.textContent = says;
      this.el.style.display = 'block'; this.el.style.left = Math.max(140, Math.min(this.canvas.clientWidth - 140, s.x)) + 'px'; this.el.style.top = Math.max(120, s.y - 14) + 'px';
    }
  };
})(window.T);
