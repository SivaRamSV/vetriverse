// Touch controls for tablets and phones: a stick to walk, Run and Jump, one big button for whatever is next to you
// (talk, open a tablet, ride), and small buttons for everything the keyboard does. They press the same keys inside.
(function (T) {
  const $ = id => document.getElementById(id);
  T.isTouch = matchMedia('(pointer: coarse)').matches || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || /[?&]touch=1/.test(location.search);   // an iPad says it is a Mac; ?touch=1 is for trying it on a computer
  if (T.isTouch) document.body.classList.add('touch');
  // an iPad's keyboard covers the page instead of making it smaller: lift the chat and the phone above it
  if (T.isTouch && window.visualViewport) {
    const vv = visualViewport, lift = () => document.documentElement.style.setProperty('--kb', (vv.scale > 1.05 ? 0 : Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop))) + 'px');
    vv.addEventListener('resize', lift); vv.addEventListener('scroll', lift);
  }
  // the line at the top, without the keys a touch screen doesn't have
  T.hint = text => !T.isTouch ? text : text.replace(/ · (click it or )?press [A-Z] .*$/, '').replace(/ · ↑ to go.*$/, '');

  T.TouchControls = class {
    constructor(state, pad, setRun, jump) {   // state() says what you can do right now
      if (!T.isTouch) return;
      this.state = state; this.setRun = setRun; this.running = false;
      const press = code => dispatchEvent(new KeyboardEvent('keydown', { code }));
      const tap = (id, fn) => $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
      const stick = $('pad'), knob = stick.firstElementChild;
      const move = e => {
        const r = stick.getBoundingClientRect(), half = r.width / 2;
        let x = (e.clientX - r.left - half) / (half * 0.8), y = (e.clientY - r.top - half) / (half * 0.8); const l = Math.hypot(x, y);
        if (l > 1) { x /= l; y /= l; }
        pad.x = Math.abs(x) < 0.15 ? 0 : x; pad.y = Math.abs(y) < 0.12 ? 0 : y;   // a small slip of the thumb doesn't turn you
        knob.style.transform = `translate(${x * half * 0.66}px, ${y * half * 0.66}px)`;
      };
      this.letGo = () => { pad.x = pad.y = 0; knob.style.transform = ''; };
      stick.addEventListener('pointerdown', e => { stick.setPointerCapture(e.pointerId); move(e); e.stopPropagation(); });
      stick.addEventListener('pointermove', e => { if (stick.hasPointerCapture(e.pointerId)) move(e); });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(n, this.letGo);
      $('jump').addEventListener('pointerdown', e => { jump(); e.stopPropagation(); });
      tap('run', () => this.run(!this.running));
      tap('act', () => { const s = this.state(); if (s.act) press(s.act[1]); });
      tap('act2', () => { const s = this.state(); if (s.act2) press(s.act2[1]); });
      for (const b of $('touchBar').children) b.addEventListener('click', () => { press(b.dataset.key); b.blur(); this.update(); });
      document.addEventListener('contextmenu', e => { if (!/INPUT/.test(e.target.tagName)) e.preventDefault(); });   // a long press isn't a right-click here
      setInterval(() => this.update(), 150);
    }
    run(on) { this.running = on; this.setRun(on); $('run').setAttribute('aria-pressed', on); }
    update() {
      const s = this.state(), c = document.body.classList, show = (id, a) => { const el = $(id); el.style.display = a ? 'block' : 'none'; if (a && el.textContent !== a[0]) el.textContent = a[0]; };
      c.toggle('t-on', s.playing && !s.busy); c.toggle('t-walk', s.playing && !s.busy && !s.god);
      if ((!s.playing || s.busy || s.god) && !$('pad').matches(':active')) this.letGo();
      if (!s.playing && this.running) this.run(false);
      show('act', s.god ? null : s.act); show('act2', s.god ? null : s.act2);
      const label = (key, text) => { const b = $('touchBar').querySelector(`[data-key=${key}]`); if (b.textContent !== text) b.textContent = text; };
      label('KeyG', s.god ? 'Back to the street' : 'God view'); label('KeyC', s.eyes ? 'Normal view' : 'Your eyes');
      $('run').textContent = s.riding ? 'Fast' : 'Run';
      for (const b of $('touchBar').children) b.hidden = (s.god && !['KeyG', 'KeyR'].includes(b.dataset.key)) || (s.indoors && b.dataset.key === 'KeyG') || (s.eyes && b.dataset.key === 'KeyG');
    }
  };
})(window.T);
