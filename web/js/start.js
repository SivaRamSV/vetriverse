if (!T.noEngine) T.start().catch(e => { T.error('The town could not start: ' + (e && e.message || e)); console.error(e); });
