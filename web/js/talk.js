// Talking to the town: Annachi at his counter and Vetri the guide, both through the town's brain server
// (brain/server.py, the same one the Godot version uses). Also reads Vetri's live order feed for the
// big screen in the shop. If the brain isn't running, it says so plainly.
(function (T) {
  const BRAIN = window.TOWN_BRAIN || 'http://127.0.0.1:8765';   // config.js sets the hosted brain; locally it's this machine
  // private test: the secret link (?key=...) unlocks talking; kept for this browser tab only
  const KEY = (() => { try { const k = new URLSearchParams(location.search).get('key'); if (k) sessionStorage.setItem('townKey', k); return k || sessionStorage.getItem('townKey') || ''; } catch (e) { return ''; } })();
  const headers = () => ({ 'Content-Type': 'application/json', ...(KEY ? { 'x-town-key': KEY } : {}), ...(T.auth ? T.auth.header() : {}) });
  const $ = id => document.getElementById(id);

  const PEOPLE = {
    annachi: { name: 'Annachi', title: 'அண்ணாச்சி · Annachi', path: '/talk',
      hint: 'Order the way you would in a real shop: "2 kilo ponni arisi", "arai kilo sakkarai". Say "pothum" when you are done. Or ask him about Vetri.' },
    guide: { name: 'Vetri', title: 'வெற்றி · Vetri, your guide', path: '/guide', hint: 'Ask anything: what is this place? how do you help Annachi? is this real?' },
    raja: { name: 'Raja', title: 'ராஜா · Raja, packing', path: '/staff', hint: 'Ask Raja about his work: "Vetri unga velaiku eppadi help pannudhu?"' },
    mani: { name: 'Mani', title: 'மணி · Mani, deliveries', path: '/staff', hint: 'Ask Mani about deliveries and how Vetri helps him.' },
    threads: { name: 'Vetri', title: 'Town Threads · WhatsApp, answered by Vetri', path: '/threads',
      hint: 'Write like a customer: "arakku soft silk for a wedding, under 3000?" Vetri checks the real stock and sends photos.' },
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
    }
    // ---- the town's gate: is there room, walk in, check in, leave (brain/door.py) ----
    async door(join) {
      try { const r = await fetch(`${BRAIN}/door?ticket=${this.visitor.id}${join ? '&join=1' : ''}`, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; }
    }
    async enter() {
      try { const r = await fetch(BRAIN + '/enter', { method: 'POST', headers: headers(), body: JSON.stringify({ visitor_id: this.visitor.id, ticket: this.visitor.id }) }); if (r.status === 503) return { ok: false, closed: true }; return r.ok ? await r.json() : null; } catch (e) { return null; }
    }
    leave() { try { fetch(BRAIN + '/leave', { method: 'POST', headers: headers(), keepalive: true, body: JSON.stringify({ visitor_id: this.visitor.id }) }).catch(() => {}); } catch (e) {} }
    async phoneThread() {
      try {
        const r = await fetch(`${BRAIN}/phone?visitor_id=${encodeURIComponent(this.visitor.id)}`, { headers: headers(), cache: 'no-store' });
        return r.ok ? await r.json() : null;
      } catch (e) { return null; }
    }
    async phoneSend(text) {
      try {
        const r = await fetch(`${BRAIN}/phone`, { method: 'POST', headers: headers(),
          body: JSON.stringify({ visitor_id: this.visitor.id, name: this.visitor.name, text }) });
        return r.ok ? await r.json() : null;
      } catch (e) { return null; }
    }
    get isOpen() { return $('chat').style.display === 'block'; }

    open(who, greeting, where) {
      this.who = who; this.where = where || '';
      this.greeted = greeting;     // sent with the first message, so they remember having said it
      const P = T.Talk.PEOPLE[who];
      $('chatTitle').textContent = P.title;
      $('chatHint').textContent = P.hint;
      $('chatLog').innerHTML = '';
      $('chatBill').style.display = who === 'annachi' ? 'block' : 'none';
      this.line(P.name, greeting);
      $('chat').style.display = 'block';
      if (!T.isTouch) setTimeout(() => $('chatInput').focus(), 0);   // on a touch screen the keyboard comes when you tap the box
    }
    close() { $('chat').style.display = 'none'; $('chatInput').blur(); if (this.onClose) this.onClose(); }

    line(who, text, cls = '') {
      const p = document.createElement('p'); p.className = cls;
      const b = document.createElement('b'); b.textContent = who + ': ';
      p.appendChild(b); p.appendChild(document.createTextNode(text));
      $('chatLog').appendChild(p); $('chatLog').scrollTop = 1e6;
    }
    async send() {
      const text = $('chatInput').value.trim();
      if (!text || this.busy || !this.who) return;
      $('chatInput').value = ''; this.line('You', text, 'you');
      this.busy = true; $('chatSend').disabled = true;
      const P = T.Talk.PEOPLE[this.who];
      const thinking = document.createElement('p'); thinking.className = 'note typing'; thinking.textContent = P.name + ' is thinking…';
      $('chatLog').appendChild(thinking); $('chatLog').scrollTop = 1e6;
      const slow1 = setTimeout(() => { if (thinking.isConnected) { thinking.textContent = P.name + ' is still checking…'; $('chatLog').scrollTop = 1e6; } }, 8000);
      const slow2 = setTimeout(() => { if (thinking.isConnected) { thinking.textContent = P.name + ' is taking a little longer…'; $('chatLog').scrollTop = 1e6; } }, 20000);
      const doneThinking = () => { clearTimeout(slow1); clearTimeout(slow2); thinking.remove(); };
      try {
        const r = await fetch(BRAIN + P.path, {
          method: 'POST', headers: headers(),
          body: JSON.stringify({ visitor_id: this.visitor.id, name: this.visitor.name, text, where: this.where, who: this.who, greeted: this.greeted || '' }),
        });
        if (r.status === 401 || r.status === 403) {   // not signed in, or a private test: say so, and offer Google sign-in
          const info = await r.json().catch(() => ({}));
          doneThinking();
          this.line(P.name, info.reply || 'Please sign in to talk.', 'note');
          if (r.status === 401 && T.auth && T.auth.enabled) {
            const slot = document.createElement('div'); slot.className = 'signin-slot'; slot.style.margin = '6px 0 10px';
            $('chatLog').appendChild(slot); T.auth.render(slot); T.auth.prompt();
            const again = () => { window.removeEventListener('town-signed-in', again); this.line('·', 'Signed in. Say it again and ' + P.name + ' will answer.', 'note'); };
            window.addEventListener('town-signed-in', again);
          }
          this.busy = false; $('chatSend').disabled = false;
          return;
        }
        if (!r.ok) throw new Error('brain said ' + r.status);
        const data = await r.json();
        this.greeted = '';
        doneThinking();
        for (const d of data.did || []) this.line('·', d, 'note');
        if (data.bill && data.bill.lines && data.bill.lines.length) this.lastBill = data.bill;
        if ((data.did || []).some(d => /Sent the bill/.test(d))) { window.dispatchEvent(new CustomEvent('vetri-bill', { detail: this.lastBill || null })); this.lastBill = null; }
        this.line(P.name, data.reply || '…');
        if (data.cards && data.cards.length) this.cards(data.cards);
        if (this.onReply) this.onReply(this.who, data.reply || '');
        if (data.bill) this.bill(data.bill);
        $('brainState').textContent = 'Brain: ' + (data.brain || '?');
      } catch (e) {
        doneThinking();
        this.line(P.name,
          window.TOWN_BRAIN ? "(I can't think right now. The town's brain isn't answering; please try again in a moment.)"
            : "(I can't think right now: the town's brain isn't running on this computer. Double-click brain/start-brain.command in the our-town folder, then try again.)", 'note');
      }
      this.busy = false; $('chatSend').disabled = false; if (!T.isTouch) $('chatInput').focus();
    }
    cards(list) {   // the pieces Vetri chose at Town Threads, with their photos
      const row = document.createElement('div'); row.className = 'cards';
      for (const c of list) {
        const card = document.createElement('div'); card.className = 'card';
        const img = document.createElement('img'); img.src = BRAIN + c.photo; img.alt = c.title || ''; img.loading = 'lazy';
        const info = document.createElement('div'), b = document.createElement('b'), small = document.createElement('small');
        b.textContent = c.title || c.id;
        small.textContent = `₹${Number(c.pays || c.price || 0).toLocaleString('en-IN')} · ${c.id}`;
        info.append(b, small); card.append(img, info); row.appendChild(card);
      }
      $('chatLog').appendChild(row); $('chatLog').scrollTop = 1e6;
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
