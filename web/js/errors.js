// Shows a problem on the page instead of failing silently. Loaded before everything else of ours.
window.T = window.T || {};
T.error = msg => { const e = document.getElementById('error'); e.style.display = 'block'; e.textContent += msg + '\n'; };
addEventListener('error', e => T.error('Error: ' + e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')));
addEventListener('unhandledrejection', e => T.error('Error: ' + (e.reason && e.reason.message || e.reason)));
