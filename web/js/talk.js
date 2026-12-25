// Talking to the town: Annachi at his counter and Vetri the guide, both through the town's brain server
// (brain/server.py, the same one the Godot version uses). Also reads Vetri's live order feed for the
// big screen in the shop. If the brain isn't running, it says so plainly.
(function (T) {
  const BRAIN = 'http://127.0.0.1:8765';
  const $ = id => document.getElementById(id);

  const PEOPLE = {
    annachi: { name: 'Annachi', title: 'அண்ணாச்சி · Annachi', path: '/talk',
      hint: 'Order the way you would in a real shop: "2 kilo ponni arisi", "arai kilo sakkarai". Say "pothum" when you are done. Or ask him about Vetri.' },
    guide: { name: 'Vetri', title: 'வெற்றி · Vetri, your guide', path: '/guide', hint: 'Ask anything: what is this place? how do you help Annachi? is this real?' },
    raja: { name: 'Raja', title: 'ராஜா · Raja, packing', path: '/staff', hint: 'Ask Raja about his work: "Vetri unga velaiku eppadi help pannudhu?"' },
    mani: { name: 'Mani', title: 'மணி · Mani, deliveries', path: '/staff', hint: 'Ask Mani about deliveries and how Vetri helps him.' },
    selvam: { name: 'Selvam', title: 'செல்வம் · Selvam, the godown', path: '/staff', hint: 'Ask Selvam about the stock, the lorry, and how Vetri helps him.' },
  };
  T.Talk = class {
    constructor(visitor) {
      this.visitor = visitor;      // { id, name }
      this.who = null; this.busy = false; this.onClose = null;
      $('chatSend').onclick = () => this.send();
      $('chatInput').addEventListener('keydown', e => {
        e.stopPropagation();       // typing must not walk you around
        if (e.key === 'Enter') this.send();
        if (e.key === 'Escape') this.close();
      });
      $('chatClose').onclick = () => this.close();
      this.setupVoice();
    }
    async phoneThread() {
      try {
        const r = await fetch(`${BRAIN}/phone?visitor_id=${encodeURIComponent(this.visitor.id)}`);
        return r.ok ? await r.json() : null;
      } catch (e) { return null; }
    }
    async phoneSend(text) {
      try {
        const r = await fetch(`${BRAIN}/phone`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitor_id: this.visitor.id, name: this.visitor.name, text }) });
        return r.ok ? await r.json() : null;
      } catch (e) { return null; }
    }
    // ---- voice: speak to them (the browser's speech recognition, Tamil or English) and hear them answer ----
    setupVoice() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.canListen = !!SR; this.listening = false; this.convo = false; this.heard = '';
      try { $('micLang').value = localStorage.getItem('town.micLang') || 'ta-IN'; } catch (e) {}
      $('micLang').onchange = () => { try { localStorage.setItem('town.micLang', $('micLang').value); } catch (e) {} };
      if (!SR) { $('micBtn').disabled = true; $('micState').textContent = 'Voice needs Chrome or Edge'; }
      else {
        const rec = this.rec = new SR();
        rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
        rec.onresult = e => {
          let text = '';
          for (const r of e.results) text += r[0].transcript;
          this.heard = text;
          $('chatInput').value = text;
          clearTimeout(this.pause);
          if (text.trim()) this.pause = setTimeout(up, 900);   // you stopped talking: send it
        };
        rec.onerror = e => { this.listening = false; this.micUi(); if (e.error === 'not-allowed') $('micState').textContent = 'Allow the microphone in Chrome to talk'; else if (e.error !== 'no-speech' && e.error !== 'aborted') $('micState').textContent = 'Could not hear: ' + e.error; };
        rec.onend = () => {
          this.listening = false; this.micUi();
          // sent only after you let go: speech recognition hears "Vetri" as "battery", "betri"... fix that first
          const text = (this.heard || '').replace(/\b(battery|batteri|betri|bettry|vetry|wetri|vetti|vettri)\b/gi, 'Vetri').replace(/பேட்டரி|பெட்ரி|வெட்டி/g, 'வெற்றி').trim();
          this.heard = '';
          if (this.sendOnEnd && text.length > 1) { $('chatInput').value = text; this.send(); }
          this.sendOnEnd = false;
        };
        const up = () => { if (this.listening) { this.sendOnEnd = true; this.stopListening(); } };
        // tap to start talking, tap again to send (it also sends by itself after you pause for a moment)
        $('micBtn').addEventListener('click', e => { e.preventDefault(); if (this.listening) up(); else this.listen(); });
        // or hold the Option (Alt) key while the chat is open
        addEventListener('keydown', e => { if (e.key === 'Alt' && this.isOpen && !e.repeat) { e.preventDefault(); this.listen(); } }, true);
        addEventListener('keyup', e => { if (e.key === 'Alt') up(); }, true);
      }
      $('chatInput').addEventListener('input', () => { if (!this.listening) this.convo = false; });   // typing means no auto-listening
      this.voices = []; const load = () => { this.voices = speechSynthesis.getVoices(); };
      if ('speechSynthesis' in window) { load(); speechSynthesis.onvoiceschanged = load; }
    }
    listen() {
      if (!this.rec || this.listening || !this.isOpen || this.busy) return;
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      if (this.audio) { this.audio.pause(); this.audio = null; }
      this.rec.lang = $('micLang').value;
      try { this.rec.start(); this.listening = true; $('micState').textContent = $('micLang').value === 'ta-IN' ? 'பேசுங்க… நிறுத்தியதும் அனுப்பும்' : 'Speak… it sends when you pause'; } catch (e) { this.listening = false; }
      this.micUi();
    }
    stopListening() { if (this.rec && this.listening) { try { this.rec.stop(); } catch (e) {} } this.listening = false; this.micUi(); }
    micUi() { $('micBtn').classList.toggle('on', this.listening); $('micBtn').textContent = this.listening ? '🎤 Listening… (tap to send)' : '🎤 Tap to talk'; if (!this.listening && /Listening|கேட்கிறேன்/.test($('micState').textContent)) $('micState').textContent = ''; }
    // Each person always has the same voice. The brain makes natural Google voices (Gemini speech); if it can't,
    // the computer's own male Indian-English voice is used for everyone, and Tamil-script replies are shown, not read.
    async say(who, text, then) {
      const done = () => { if (then) then(); };
      if (!$('voiceOn').checked || !text) return done();
      if (this.audio) { this.audio.pause(); this.audio = null; }
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      if (this.naturalVoices !== false) {
        try {
          const r = await fetch(BRAIN + '/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visitor_id: this.visitor.id, name: this.visitor.name, who, text }) });
          if (r.ok) {
            const d = await r.json();
            const a = this.audio = new Audio(`data:${d.mime};base64,${d.audio}`);
            a.onended = a.onerror = done;
            await a.play();
            this.naturalVoices = true;
            return;
          }
          if (r.status === 503) { this.naturalVoices = false; $('micState').textContent = 'Natural voices are off (the brain needs its Google login)'; }
        } catch (e) { /* brain not running: fall through */ }
      }
      if (!('speechSynthesis' in window)) return done();
      const clean = text.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, '').replace(/₹/g, ' rupees ');
      if (/[\u0B80-\u0BFF]/.test(clean)) return done();   // no consistent Tamil male voice on this computer
      const v = this.voices, male = /rishi|male|ravi|aditya|prabhat/i;
      const voice = v.find(x => /en[-_]IN/i.test(x.lang) && male.test(x.name)) || v.find(x => /en[-_]IN/i.test(x.lang)) || v.find(x => male.test(x.name));
      const u = new SpeechSynthesisUtterance(clean);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IN';
      const tone = { annachi: [0.85, 0.95], raja: [1.1, 1.05], mani: [1.05, 1.08], selvam: [0.92, 0.95], guide: [1.0, 1.0] }[who] || [1, 1];
      u.pitch = tone[0]; u.rate = tone[1];
      u.onend = u.onerror = done;
      speechSynthesis.speak(u);
    }
    // after someone finishes speaking, listen again, so you can just keep talking
    afterSpeech() { /* push-to-talk: no automatic listening, so nothing else in the room gets picked up */ }

    get isOpen() { return $('chat').style.display === 'block'; }

    open(who, greeting, where) {
      this.who = who; this.where = where || '';
      const P = T.Talk.PEOPLE[who];
      $('chatTitle').textContent = P.title;
      $('chatHint').textContent = P.hint;
      $('chatLog').innerHTML = '';
      $('chatBill').style.display = who === 'annachi' ? 'block' : 'none';
      this.line(P.name, greeting);
      $('chat').style.display = 'block';
      setTimeout(() => $('chatInput').focus(), 0);
      this.say(who, greeting, () => this.afterSpeech());
    }
    close() { this.stopListening(); if ('speechSynthesis' in window) speechSynthesis.cancel(); if (this.audio) { this.audio.pause(); this.audio = null; } $('chat').style.display = 'none'; $('chatInput').blur(); if (this.onClose) this.onClose(); }

    line(who, text, cls = '') {
      const p = document.createElement('p'); p.className = cls;
      const b = document.createElement('b'); b.textContent = who + ': ';
      p.appendChild(b); p.appendChild(document.createTextNode(text));
      $('chatLog').appendChild(p); $('chatLog').scrollTop = 1e6;
    }
    async send() {
      const text = $('chatInput').value.trim();
      if (!text || this.busy) return;
      $('chatInput').value = ''; this.line('You', text, 'you');
      this.busy = true; $('chatSend').disabled = true;
      const P = T.Talk.PEOPLE[this.who];
      const thinking = document.createElement('p'); thinking.className = 'note'; thinking.textContent = P.name + ' is thinking…';
      $('chatLog').appendChild(thinking);
      try {
        const r = await fetch(BRAIN + P.path, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitor_id: this.visitor.id, name: this.visitor.name, text, where: this.where, who: this.who }),
        });
        if (!r.ok) throw new Error('brain said ' + r.status);
        const data = await r.json();
        thinking.remove();
        for (const d of data.did || []) this.line('·', d, 'note');
        if (data.bill && data.bill.lines && data.bill.lines.length) this.lastBill = data.bill;
        if ((data.did || []).some(d => /Sent the bill/.test(d))) { window.dispatchEvent(new CustomEvent('vetri-bill', { detail: this.lastBill || null })); this.lastBill = null; }
        this.line(P.name, data.reply || '…');
        this.say(this.who, data.reply || '', () => this.afterSpeech());
        if (this.onReply) this.onReply(this.who, data.reply || '');
        if (data.bill) this.bill(data.bill);
        $('brainState').textContent = 'Brain: ' + (data.brain || '?');
      } catch (e) {
        thinking.remove();
        this.line(P.name,
          "(I can't think right now: the town's brain isn't running on this computer. Double-click brain/start-brain.command in the our-town folder, then try again.)", 'note');
      }
      this.busy = false; $('chatSend').disabled = false; $('chatInput').focus();
    }
    bill(b) {
      const el = $('chatBill');
      if (!b.lines || !b.lines.length) { el.textContent = el.textContent.startsWith('YOUR BILL') ? 'Bill sent to Vetri. Raja is packing it.' : 'Your bill is empty.'; return; }
      el.textContent = 'YOUR BILL\n' + b.lines.map(l => `${l.name}  ${l.qty} ${l.unit}   ₹${l.rupees}`).join('\n') + `\nTOTAL  ₹${b.total}`;
    }

    // Vetri's live feed from the shop (orders, packing, deliveries). Returns null if the brain isn't there.
    async feed(after) {
      try {
        const r = await fetch(`${BRAIN}/vetri?after=${after}`, { cache: 'no-store' });
        return r.ok ? await r.json() : null;
      } catch (e) { return null; }
    }
  };
  T.Talk.PEOPLE = PEOPLE;
})(window.T);
