// Google sign-in (only when config.js sets TOWN_GOOGLE_CLIENT_ID). Exploring is free; talking to the people needs a
// signed-in Google account, so each person gets their own fair share and the brain can't be used anonymously.
// The token goes to our brain with each message; the brain checks it with Google. The brain keeps a private
// list for the site's owner: name, email, when they came and for how long (brain/visits.py). The start screen says so.
(function (T) {
  const CID = window.TOWN_GOOGLE_CLIENT_ID || '';
  const A = T.auth = { enabled: !!CID, token: '', name: '', email: '', exp: 0, ready: false, pending: [] };
  A.valid = () => !!A.token && Date.now() < A.exp - 60000;
  A.header = () => (A.valid() ? { Authorization: 'Bearer ' + A.token } : {});
  A.render = el => {
    if (!A.enabled || !el) return;
    if (A.valid()) { el.innerHTML = ''; const n = document.createElement('span'); n.className = 'signed-in'; n.textContent = 'Signed in' + (A.name ? ' as ' + A.name : ''); el.appendChild(n); return; }
    if (!A.ready) { A.pending.push(el); return; }
    el.innerHTML = '';
    google.accounts.id.renderButton(el, { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'pill' });
  };
  A.prompt = () => { if (A.ready) try { google.accounts.id.prompt(); } catch (e) {} };
  if (!CID) return;
  // Remember the sign-in on this device until Google's token runs out (about an hour), like other sites do, so a
  // refresh or coming back later doesn't ask again. After that Google signs a returning person back in by itself
  // (auto_select) when it can; otherwise they press the button once more. The brain still checks every token.
  const KEEP = 'town.signin';
  const take = t => {
    try {
      const p = JSON.parse(decodeURIComponent(escape(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
      if (p.aud !== CID || !p.exp) return false;
      A.token = t; A.name = p.given_name || p.name || ''; A.email = p.email || ''; A.exp = p.exp * 1000;
      return true;
    } catch (e) { return false; }
  };
  const announce = () => {
    document.querySelectorAll('.signin-slot').forEach(el => { el.innerHTML = ''; const n = document.createElement('span'); n.className = 'signed-in'; n.textContent = 'Signed in' + (A.name ? ' as ' + A.name : ''); el.appendChild(n); });
    window.dispatchEvent(new CustomEvent('town-signed-in', { detail: { name: A.name } }));
  };
  try { const t = localStorage.getItem(KEEP); if (t && !(take(t) && Date.now() < A.exp - 3 * 60000)) { A.token = ''; A.exp = 0; localStorage.removeItem(KEEP); } } catch (e) {}
  const kept = A.valid();
  if (kept) setTimeout(announce, 0);
  // a visit lasts up to 30 minutes, so a kept token can run out halfway: get a fresh one quietly a few minutes before
  setInterval(() => { if (A.token && Date.now() > A.exp - 5 * 60000) A.prompt(); }, 60000);
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => {
    google.accounts.id.initialize({
      client_id: CID, auto_select: true, cancel_on_tap_outside: false,
      callback: r => {
        const was = A.valid();
        if (!take(r.credential || '')) return;
        try { localStorage.setItem(KEEP, A.token); } catch (e) {}
        if (!was) announce();   // a quiet refresh during a visit changes nothing on screen
      },
    });
    A.ready = true;
    A.pending.splice(0).forEach(A.render);
    if (!A.valid()) A.prompt();   // a returning person: Google may sign them straight back in
  };
  document.head.appendChild(s);
})(window.T);
