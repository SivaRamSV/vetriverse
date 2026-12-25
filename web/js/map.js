// The map: a small radar in the corner that turns with you, and a big map of the whole town (press M).
(function (T) {
  T.Map = class {
    constructor(built, town) {
      this.built = built; this.town = town;
      this.mini = document.getElementById('minimap'); this.big = document.getElementById('bigmap');
      // make sure the radar can be seen: fixed in the bottom right corner, above everything else in the game
      Object.assign(this.mini.style, { position: 'fixed', right: '18px', bottom: '18px', zIndex: 50, display: 'block' });
      this.big.style.zIndex = 60;
      this.mg = this.mini.getContext('2d'); this.bg = this.big.getContext('2d');
      this.open = false;
      this.mini.addEventListener('click', () => this.toggle());
      document.getElementById('mapClose').addEventListener('click', () => this.toggle());
      this.big.addEventListener('click', e => {   // tap a place (or a street) on the big map to go there
        const v = this.view, rect = this.big.getBoundingClientRect(), k = devicePixelRatio;
        if (!v || !this.onPick) return;
        const px = (e.clientX - rect.left) * k, py = (e.clientY - rect.top) * k;
        let best = null, bd = 12 * k;
        for (const h of this.hits || []) {   // the dot or its name
          const d = Math.max(h.x0 - px, 0, px - h.x1) + Math.max(h.y0 - py, 0, py - h.y1);
          if (d < bd) { bd = d; best = h.m; }
        }
        if (best) { this.onPick(best.pos.x, best.pos.z, best.name); this.toggle(); return; }
        this.onPick(...v.back(px, py), ''); this.toggle();
      });
      // the town's extent, for the big map
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const r of Object.values(built.roads)) for (const p of r.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      this.box = { x0: x0 - 30, x1: x1 + 30, z0: z0 - 30, z1: z1 + 30 };
    }
    toggle() { this.open = !this.open; for (const el of [this.big, document.getElementById('mapClose')]) el.style.display = this.open ? 'block' : 'none'; }
    // the island as it really is: its land, beaches and hills, painted once from the town's own ground
    paintLand(height) {
      const b = this.box, pad = 260, step = 3, x0 = b.x0 - pad, z1 = b.z1 + pad, w = Math.ceil((b.x1 - b.x0 + 2 * pad) / step), h = Math.ceil((b.z1 - b.z0 + 2 * pad) / step);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
      const shades = [[-0.95, 79, 154, 184], [-0.12, 234, 215, 166], [6, 185, 201, 143], [22, 159, 180, 126], [48, 127, 154, 106], [Infinity, 106, 132, 90]];
      let j = 0;
      const some = () => {   // a few rows at a time, so nothing stutters
        const t = performance.now();
        for (; j < h && performance.now() - t < 6; j++) for (let i = 0; i < w; i++) { const y = height(x0 + i * step, z1 - j * step), s = shades.find(q => y < q[0]), o = (j * w + i) * 4; im.data[o] = s[1]; im.data[o + 1] = s[2]; im.data[o + 2] = s[3]; im.data[o + 3] = 255; }
        if (j < h) setTimeout(some, 16); else { g.putImageData(im, 0, 0);
          const big = document.createElement('canvas'), k = 3; big.width = w * k; big.height = h * k; const bg = big.getContext('2d');   // soft edges
          bg.imageSmoothingQuality = 'high'; bg.filter = 'blur(3px)'; bg.drawImage(c, 0, 0, big.width, big.height); this.land = { c: big, x0, z1, step: step / k };
        }
      };
      some();
    }
    // draw the roads and places with a given world-to-screen function
    drawWorld(g, toScreen, scale, labels) {
      const seaX = (this.town.sea || {}).starts_at_x || 178, I = this.town.island;
      if (this.land) {
        const L = this.land, o = toScreen(L.x0, L.z1), px = toScreen(L.x0 + L.step, L.z1), pz = toScreen(L.x0, L.z1 - L.step);
        g.fillStyle = '#4f9ab8'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
        g.save(); g.transform(px[0] - o[0], px[1] - o[1], pz[0] - o[0], pz[1] - o[1], o[0], o[1]); g.imageSmoothingEnabled = true; g.drawImage(L.c, 0, 0); g.restore();
        if (I && I.mainland) { g.strokeStyle = '#6b6457'; g.lineWidth = Math.max(2, 7 * scale); g.beginPath(); I.mainland.pass_road.forEach(([x, z], i) => { const p = toScreen(x, z); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke(); }
      } else if (I) {   // the island: sea all round, sand at the edge, the mountain on its side
        g.fillStyle = '#4f9ab8'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
        const c = toScreen(I.center[0], I.center[1]), e = toScreen(I.center[0] + I.radius, I.center[1]), rr = Math.hypot(e[0] - c[0], e[1] - c[1]);
        g.fillStyle = '#ead7a6'; g.beginPath(); g.arc(c[0], c[1], rr, 0, 6.283); g.fill();
        g.fillStyle = '#b9c98f'; g.beginPath(); g.arc(c[0], c[1], rr * 0.9, 0, 6.283); g.fill();
        if (I.mainland) {   // the mainland to the north, with the ghat road
          const q = [toScreen(-4000, I.center[1] - I.mainland.north_of + 40), toScreen(4000, I.center[1] - I.mainland.north_of + 40), toScreen(4000, -6000), toScreen(-4000, -6000)];
          g.fillStyle = '#9fb47e'; g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
          g.strokeStyle = '#6b6457'; g.lineWidth = Math.max(2, 7 * scale); g.beginPath();
          I.mainland.pass_road.forEach(([x, z], i) => { const p = toScreen(x, z); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
        }
        const m = toScreen(I.mountain.at[0], I.mountain.at[1]), me = toScreen(I.mountain.at[0] + I.mountain.radius * 0.8, I.mountain.at[1]);
        const mr = Math.hypot(me[0] - m[0], me[1] - m[1]);
        g.fillStyle = '#7f9a6a'; g.beginPath(); g.arc(m[0], m[1], mr, 0, 6.283); g.fill();
        g.fillStyle = '#6a845a'; g.beginPath(); g.arc(m[0], m[1], mr * 0.55, 0, 6.283); g.fill();
      } else {
      g.fillStyle = '#b9c98f'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      const sea = [toScreen(seaX, -2000), toScreen(seaX, 2000), toScreen(6000, 2000), toScreen(6000, -2000)];
      g.fillStyle = '#4f9ab8'; g.beginPath(); sea.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      const hill = [toScreen(-3000, -150), toScreen(3000, -150), toScreen(3000, -3000), toScreen(-3000, -3000)];
      g.fillStyle = '#7f9a6a'; g.beginPath(); hill.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      }
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const pass of [['#6b6457', 2.6], ['#f4efe2', 0]]) {
        for (const r of Object.values(this.built.roads)) {
          g.strokeStyle = pass[0]; g.lineWidth = Math.max(2, (r.width + pass[1] * 2) * scale);
          g.beginPath();
          r.pts.forEach((p, i) => { const q = toScreen(p.x, p.z); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
          g.stroke();
        }
      }
      const k = labels ? devicePixelRatio : 1, taken = [], hits = [];
      const free = q => q.x0 > 4 && q.x1 < g.canvas.width - 4 && !taken.some(t => q.x0 < t.x1 && q.x1 > t.x0 && q.y0 < t.y1 && q.y1 > t.y0);
      const dots = this.built.markers.map(m => { const [x, y] = toScreen(m.pos.x, m.pos.z), r = (m.main ? 8 : 5.5) * k; return { m, x, y, r }; });
      if (labels) for (const { x, y, r } of dots) taken.push({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
      for (const { m, x, y, r } of dots.sort((a, b) => !!b.m.main - !!a.m.main)) {
        g.fillStyle = m.color; g.strokeStyle = '#2b2118'; g.lineWidth = 2 * k;
        g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.stroke();
        hits.push({ m, x0: x - r, x1: x + r, y0: y - r, y1: y + r });
        if (!labels && !m.main) continue;
        const size = labels ? (m.main ? 17 : 14) * k : 11;
        g.font = `700 ${size}px Poppins, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
        const w = g.measureText(m.name).width, gap = r + 4 * k;
        let at = [x + gap, y];
        if (labels) {   // the first spot round the dot where the name covers nothing else
          const spots = [];
          for (const dy of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6, 4.8, -4.8]) spots.push([x + gap, y + dy * size], [x - gap - w, y + dy * size], [x - w / 2, y + (dy || 1.3) * size]);
          at = spots.find(([ax, ay]) => free({ x0: ax - 3, x1: ax + w + 3, y0: ay - size * 0.6, y1: ay + size * 0.6 }));
          if (!at) continue;
          const q = { m, x0: at[0] - 3, x1: at[0] + w + 3, y0: at[1] - size * 0.6, y1: at[1] + size * 0.6 }; taken.push(q); hits.push(q);
          if (Math.abs(at[1] - y) > size) { g.strokeStyle = 'rgba(43,33,24,.45)'; g.lineWidth = k; g.beginPath(); g.moveTo(x, y); g.lineTo(Math.max(q.x0, Math.min(x, q.x1)), at[1]); g.stroke(); }
        }
        g.lineWidth = 4 * k; g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineJoin = 'round'; g.strokeText(m.name, at[0], at[1]); g.fillStyle = '#2b2118'; g.fillText(m.name, at[0], at[1]);
      }
      if (labels) {
        this.hits = hits;
        for (const r of Object.values(this.built.roads)) {   // road names, where there is room
          const p = r.pts[Math.floor(r.pts.length / 2)], [x, y] = toScreen(p.x, p.z);
          g.font = `italic 600 ${12 * k}px Poppins, sans-serif`; const w = g.measureText(r.name).width, q = { x0: x - w / 2, x1: x + w / 2, y0: y - 8 * k, y1: y + 8 * k };
          if (!free(q)) continue; taken.push(q);
          g.textAlign = 'center'; g.lineWidth = 4 * k; g.strokeStyle = 'rgba(244,239,226,.95)'; g.strokeText(r.name, x, y); g.fillStyle = '#5a5245'; g.fillText(r.name, x, y);
        }
      }
    }
    arrow(g, x, y, angle, size) {
      g.save(); g.translate(x, y); g.rotate(angle);
      g.fillStyle = '#f2731f'; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -size); g.lineTo(size * 0.7, size * 0.8); g.lineTo(0, size * 0.35); g.lineTo(-size * 0.7, size * 0.8); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    update(pos, heading) {
      // the radar: centred on you, turned so the way you face is up
      const g = this.mg, W = this.mini.width, H = this.mini.height, scale = 1.1;
      const cos = Math.cos(heading), sin = Math.sin(heading);
      const toScreen = (x, z) => { const dx = x - pos.x, dz = z - pos.z; const rx = dx * cos - dz * sin, ry = dx * sin + dz * cos; return [W / 2 + rx * scale, H / 2 - ry * scale]; };
      g.save(); g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 3, 0, 6.283); g.clip();
      this.drawWorld(g, toScreen, scale, false);
      this.arrow(g, W / 2, H / 2, 0, 9);
      g.restore();
      g.strokeStyle = '#2b2118'; g.lineWidth = 4; g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 3, 0, 6.283); g.stroke();
      // the big map
      if (this.open) {
        const c = this.big, bg = this.bg;
        if (c.width !== c.clientWidth * devicePixelRatio) { c.width = c.clientWidth * devicePixelRatio; c.height = c.clientHeight * devicePixelRatio; }
        const b = this.box, k = devicePixelRatio, s = Math.min(c.width / (b.x1 - b.x0), c.height / (b.z1 - b.z0)) * 0.95;
        const ox = (c.width - (b.x1 - b.x0) * s) / 2, oy = (c.height - (b.z1 - b.z0) * s) / 2;
        const ts = (x, z) => [ox + (x - b.x0) * s, oy + (b.z1 - z) * s];
        this.view = { s, back: (px, py) => [b.x0 + (px - ox) / s, b.z1 - (py - oy) / s] };
        bg.setTransform(1, 0, 0, 1, 0, 0);
        this.drawWorld(bg, ts, s, true);
        const p = ts(pos.x, pos.z); this.arrow(bg, p[0], p[1], heading, 12 * k);
        bg.font = `700 ${15 * k}px Poppins, sans-serif`; bg.fillStyle = '#2b2118'; bg.textAlign = 'left'; bg.textBaseline = 'middle';
        bg.fillText(T.isTouch ? (c.clientWidth < 500 ? 'Map · tap to go there' : 'Map · tap anywhere to go there') : 'Map · click anywhere to go there · M to close', 14 * k, 26 * k);
      }
    }
  };
})(window.T);
