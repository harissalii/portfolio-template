// Runs before first paint so there is no colour flash.
document.documentElement.classList.add('js');
try { const t = localStorage.getItem('theme'); if (t === 'spidey' || t === 'white') document.documentElement.dataset.theme = t; } catch (e) { /* storage blocked */ }
try { const m = localStorage.getItem('motion'); if (m === 'off' || m === 'on') document.documentElement.dataset.motion = m; } catch (e) { /* storage blocked */ }
