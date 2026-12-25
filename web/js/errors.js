// Shows a problem on the page instead of failing silently. Loaded before everything else of ours.
window.T = window.T || {};
T.error = msg => { const e = document.getElementById('error'); e.style.display = 'block'; e.textContent += msg + '\n'; };
addEventListener('error', e => T.noEngine || T.error('Error: ' + e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')));
addEventListener('unhandledrejection', e => T.noEngine || T.error('Error: ' + (e.reason && e.reason.message || e.reason)));

// Some private browsers (Firefox Focus, strict blockers) block the 3D engine, which loads from a CDN.
// Say so plainly instead of showing "BABYLON is not defined".
if (typeof BABYLON === 'undefined') {
  T.noEngine = true;
  document.getElementById('loadStep').textContent = 'Vetriverse isn\'t supported in this browser. Please open it in Chrome, Safari, Edge or Firefox.';
  document.querySelector('.loadbar').style.display = 'none';
}
