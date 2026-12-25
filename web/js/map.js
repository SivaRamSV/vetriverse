// The map: a small radar in the corner that turns with you, and a big map of the whole town (press M).
(function (T) {
  T.Map = class {
    constructor(built, town) {
      this.built = built; this.town = town;
      this.mini = document.getElementById('minimap'); this.big = document.getElementById('bigmap');
      // make sure the radar can be seen: fixed in the bottom right corner, above everything else in the game
      Object.assign(this.mini.style, { position: 'fixed', right: '18px', bottom: '18px', width: '210px', height: '210px', zIndex: 50, display: 'block' });
      this.big.style.zIndex = 60;
      this.mg = this.mini.getContext('2d'); this.bg = this.big.getContext('2d');
      this.open = false;
      this.mini.addEventListener('click', () => this.toggle());
      this.big.addEventListener('click', () => this.toggle());
      // the town's extent, for the big map
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const r of Object.values(built.roads)) for (const p of r.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      this.box = { x0: x0 - 30, x1: x1 + 30, z0: z0 - 30, z1: z1 + 30 };
    }
    toggle() { this.open = !this.open; this.big.style.display = this.open ? 'block' : 'none'; }
    // draw the roads and places with a given world-to-screen function
    drawWorld(g, toScreen, scale, labels) {
      const seaX = (this.town.sea || {}).starts_at_x || 178;
      g.fillStyle = '#b9c98f'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      const sea = [toScreen(seaX, -2000), toScreen(seaX, 2000), toScreen(6000, 2000), toScreen(6000, -2000)];
      g.fillStyle = '#4f9ab8'; g.beginPath(); sea.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      const hill = [toScreen(-3000, -150), toScreen(3000, -150), toScreen(3000, -3000), toScreen(-3000, -3000)];
      g.fillStyle = '#7f9a6a'; g.beginPath(); hill.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const pass of [['#6b6457', 2.6], ['#f4efe2', 0]]) {
        for (const r of Object.values(this.built.roads)) {
          g.strokeStyle = pass[0]; g.lineWidth = Math.max(2, (r.width + pass[1] * 2) * scale);
          g.beginPath();
          r.pts.forEach((p, i) => { const q = toScreen(p.x, p.z); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
          g.stroke();
        }
      }
      for (const m of this.built.markers) {
        const [x, y] = toScreen(m.pos.x, m.pos.z), r = m.main ? 7 : 5;
        g.fillStyle = m.color; g.strokeStyle = '#2b2118'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.stroke();
        if (labels || m.main) {
          g.font = `700 ${labels ? 13 : 11}px Poppins, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
          g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(m.name, x + r + 3, y); g.fillStyle = '#2b2118'; g.fillText(m.name, x + r + 3, y);
        }
      }
      if (labels) for (const r of Object.values(this.built.roads)) {   // road names along the middle of each road
        const p = r.pts[Math.floor(r.pts.length / 2)], q = toScreen(p.x, p.z);
        g.font = 'italic 500 11px Poppins, sans-serif'; g.fillStyle = '#5a5245'; g.textAlign = 'center'; g.fillText(r.name, q[0], q[1] - 9);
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
        const b = this.box, s = Math.min(c.width / (b.x1 - b.x0), c.height / (b.z1 - b.z0)) * 0.95;
        const ox = (c.width - (b.x1 - b.x0) * s) / 2, oy = (c.height - (b.z1 - b.z0) * s) / 2;
        const ts = (x, z) => [ox + (x - b.x0) * s, oy + (b.z1 - z) * s];
        bg.setTransform(1, 0, 0, 1, 0, 0);
        this.drawWorld(bg, ts, s, true);
        const p = ts(pos.x, pos.z); this.arrow(bg, p[0], p[1], heading, 12 * devicePixelRatio);
        bg.font = `700 ${16 * devicePixelRatio}px Poppins, sans-serif`; bg.fillStyle = '#2b2118'; bg.textAlign = 'left';
        bg.fillText('Map · press M or tap to close', 16 * devicePixelRatio, 26 * devicePixelRatio);
      }
    }
  };
})(window.T);
