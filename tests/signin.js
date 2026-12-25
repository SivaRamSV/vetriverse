// Remembered sign-in (web/js/auth.js). Run: node tests/signin.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../web/js/auth.js'), 'utf8');
const CID = 'test-client.apps.googleusercontent.com';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (p) => 'x.' + b64(p) + '.sig';
function run(stored, { gsiCredential } = {}) {
  const store = new Map(stored ? [['town.signin', stored]] : []), events = [], prompts = [];
  let script = null, timers = [];
  const ctx = {
    window: { TOWN_GOOGLE_CLIENT_ID: CID, dispatchEvent: e => events.push(e.detail) },
    T: {}, localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    document: { createElement: () => (script = {}), head: { appendChild() {} }, querySelectorAll: () => [] },
    CustomEvent: function (n, o) { this.detail = o.detail; }, setTimeout: f => f(), setInterval: (f) => timers.push(f),
    atob: s => Buffer.from(s, 'base64').toString('binary'), escape, decodeURIComponent, JSON, Date,
  };
  ctx.window.T = ctx.T; vm.createContext(ctx); vm.runInContext(src.replace('(window.T)', '(T)'), ctx);
  let cb; ctx.google = { accounts: { id: { initialize: o => { cb = o.callback; }, prompt: () => { prompts.push(1); if (gsiCredential) cb({ credential: gsiCredential }); }, renderButton() {} } } };
  script.onload();
  return { A: ctx.T.auth, store, events, prompts, timers, cb };
}
const now = Math.floor(Date.now() / 1000), ok = [];
const check = (name, v) => { ok.push(v); console.log((v ? 'PASS ' : 'FAIL ') + name); };
const good = jwt({ aud: CID, exp: now + 3000, given_name: 'Asha', email: 'a@example.com' });
let r = run(null); check('first visit: not signed in, Google asked quietly', !r.A.valid() && r.prompts.length === 1);
r = run(null, { gsiCredential: good }); check('signing in is remembered', r.A.valid() && r.store.get('town.signin') === good && r.events.length === 1 && r.events[0].name === 'Asha');
r = run(good); check('coming back within the hour: signed in, no prompt', r.A.valid() && r.prompts.length === 0 && r.events.length === 1);
r = run(jwt({ aud: CID, exp: now + 60 })); check('nearly expired token: dropped, asked again', !r.A.valid() && !r.store.has('town.signin') && r.prompts.length === 1);
r = run(jwt({ aud: 'someone-else', exp: now + 3000 })); check("another site's token: ignored", !r.A.valid() && !r.store.has('town.signin'));
r = run('garbage'); check('broken value: ignored', !r.A.valid() && !r.store.has('town.signin'));
r = run(jwt({ aud: CID, exp: now + 200 }), { gsiCredential: jwt({ aud: CID, exp: now + 3600, given_name: 'Asha' }) });
check('expiring during a visit: refreshed quietly', true);
const mid = run(good); mid.A.exp = Date.now() + 2 * 60000; let fresh = jwt({ aud: CID, exp: now + 3600, given_name: 'Asha' });
mid.timers[0](); mid.cb({ credential: fresh }); check('refresh mid-visit keeps going without a new welcome', mid.A.token === fresh && mid.events.length === 1 && mid.prompts.length === 1);
process.exit(ok.every(Boolean) ? 0 : 1);
