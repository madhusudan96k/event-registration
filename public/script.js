const $ = s => document.querySelector(s), STAT = ['Pending', 'Confirmed', 'Checked in'];
let sessions = [], attendees = [], day = 1, track = 'All', token = null, saved = [];
try { saved = JSON.parse(localStorage.getItem('nx-saved') || '[]'); } catch (e) {}
try { token = sessionStorage.getItem('nx-token'); } catch (e) {}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2600); }

/* every request goes through here so errors are handled in one place */
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token && path.startsWith('/api/admin')) headers.Authorization = 'Bearer ' + token;
  let r;
  try { r = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined }); }
  catch (e) { throw Object.assign(new Error('Cannot reach the server. Check your connection and try again.'), { status: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { status: r.status, fields: d.fields });
  return d;
}

$('#theme').onclick = () => { const d = document.documentElement; d.dataset.theme = getComputedStyle(d).colorScheme === 'dark' ? 'light' : 'dark'; };

/* countdown */
const target = new Date('2027-02-20T09:00:00+05:30');
function tick() { const d = Math.max(0, target - Date.now()) / 1000; $('#cd').textContent = Math.floor(d / 86400); $('#ch').textContent = Math.floor(d % 86400 / 3600); $('#cm').textContent = Math.floor(d % 3600 / 60); $('#cs').textContent = Math.floor(d % 60); }
tick(); setInterval(tick, 1000);

/* stats and schedule */
async function stats() { try { const s = await api('/api/stats'); $('#sReg').textContent = s.registered; $('#sConf').textContent = s.confirmed; $('#sSeats').textContent = s.seatsLeft; $('#sSess').textContent = s.sessions; } catch (e) {} }
async function loadSessions() { try { sessions = await api('/api/sessions'); schedule(); } catch (e) { $('#list').innerHTML = `<p style="color:var(--muted)">${esc(e.message)}</p>`; } }
function schedule() {
  $('#days').innerHTML = [1, 2].map(d => `<button class="tab" aria-pressed="${d === day}" data-d="${d}">Day ${d} · ${d === 1 ? '20' : '21'} Feb</button>`).join('');
  $('#tracks').innerHTML = ['All', ...new Set(sessions.map(s => s.track))].map(t => `<button class="tab" aria-pressed="${t === track}" data-t="${esc(t)}">${esc(t)}</button>`).join('');
  const L = sessions.filter(s => s.day === day && (track === 'All' || s.track === track));
  $('#list').innerHTML = L.length ? L.map((s, i) => `<article class="card sess" style="animation-delay:${i * 70}ms"><time>${esc(s.time)}</time><div><h3>${esc(s.title)}</h3><p><span class="tag">${esc(s.track)}</span>${esc(s.speaker)}</p></div><button class="save" aria-pressed="${saved.includes(s.id)}" aria-label="Save ${esc(s.title)} to my plan" data-s="${s.id}">♥</button></article>`).join('') : '<p style="color:var(--muted)">No sessions for this filter yet. Try another track.</p>';
}
$('#days').onclick = e => { const b = e.target.closest('[data-d]'); if (b) { day = +b.dataset.d; schedule(); } };
$('#tracks').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { track = b.dataset.t; schedule(); } };
$('#list').onclick = e => {
  const b = e.target.closest('[data-s]'); if (!b) return; const id = b.dataset.s;
  saved = saved.includes(id) ? saved.filter(x => x !== id) : [...saved, id];
  try { localStorage.setItem('nx-saved', JSON.stringify(saved)); } catch (err) {}
  schedule(); toast(saved.includes(id) ? 'Added to your plan' : 'Removed from your plan');
};

/* registration */
function setErr(id, msg) { const f = $('#' + id), e = $('#e-' + id); if (!f || !e) return; e.textContent = msg || ''; f.setAttribute('aria-invalid', msg ? 'true' : 'false'); }
function validate() {
  const n = $('#name').value.trim(), m = $('#email').value.trim().toLowerCase(), p = $('#phone').value.replace(/\s/g, '');
  const E = {
    name: n.length < 2 ? 'Enter your full name (at least 2 characters).' : '',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m) ? 'Enter a valid email, like name@example.com.' : '',
    phone: !/^[6-9]\d{9}$/.test(p) ? 'Enter a 10-digit Indian mobile number starting with 6–9.' : '',
    agree: $('#agree').checked ? '' : 'Please accept to continue.'
  };
  Object.entries(E).forEach(([k, v]) => setErr(k, v));
  return Object.values(E).every(v => !v) ? { n, m, p } : null;
}
['name', 'email', 'phone'].forEach(i => $('#' + i).addEventListener('blur', validate));
$('#regForm').onsubmit = async e => {
  e.preventDefault(); const out = $('#regOut'), v = validate();
  if (!v) { out.innerHTML = '<div class="note no">Fix the highlighted fields and try again.</div>'; return; }
  const btn = e.submitter; btn.disabled = true;
  try {
    const a = await api('/api/register', { method: 'POST', body: { name: v.n, email: v.m, phone: v.p, ticketType: $('#ticket').value.split(' –')[0], consent: true } });
    e.target.reset();
    out.innerHTML = `<div class="note ok">🎉 You’re in, ${esc(a.name.split(' ')[0])}! Your ticket ID is <b>${esc(a.ticketId)}</b>. Status: Pending confirmation.</div>`;
    stats(); toast('Registration saved');
  } catch (err) {
    const map = { consent: 'agree', ticketType: 'ticket' };
    Object.entries(err.fields || {}).forEach(([k, m]) => setErr(map[k] || k, m));
    out.innerHTML = `<div class="note no">${esc(err.message)}</div>`;
  } finally { btn.disabled = false; }
};

/* ticket status */
$('#statForm').onsubmit = async e => {
  e.preventDefault(); const q = $('#q').value.trim(), o = $('#statOut');
  if (!q) { o.innerHTML = '<div class="note no">Enter a ticket ID or email first.</div>'; return; }
  try {
    const a = await api('/api/status?q=' + encodeURIComponent(q)), i = STAT.indexOf(a.status);
    o.innerHTML = `<p style="margin:16px 0 0"><b>${esc(a.name)}</b> · ${esc(a.ticketId)} · ${esc(a.ticketType)}</p><div class="steps">${['Registered', 'Confirmed', 'Checked in'].map((l, n) => `<div class="${n <= i ? 'on' : ''}"><i>${n <= i ? '✓' : n + 1}</i>${l}</div>`).join('')}</div>`;
  } catch (err) { o.innerHTML = `<div class="note no">${esc(err.message)}</div>`; }
};

/* admin */
function showAdmin(on) { $('#gate').hidden = on; $('#adminBody').hidden = !on; }
function signOut(msg) { token = null; try { sessionStorage.removeItem('nx-token'); } catch (e) {} showAdmin(false); if (msg) toast(msg); }
function adminError(e) { if (e.status === 401) signOut('Session expired. Sign in again.'); else toast(e.message); }
async function loadAdmin() { try { attendees = await api('/api/admin/attendees'); rows(); } catch (e) { adminError(e); } }
function rows() {
  $('#empty').style.display = attendees.length ? 'none' : 'block';
  $('#rows').innerHTML = attendees.map(a => `<tr><td>${esc(a.ticketId)}</td><td>${esc(a.name)}</td><td>${esc(a.email)}</td><td>${esc(a.ticketType)}</td><td><select data-st="${esc(a.ticketId)}" aria-label="Status for ${esc(a.name)}">${STAT.map(x => `<option ${x === a.status ? 'selected' : ''}>${x}</option>`).join('')}</select></td><td><button class="del" data-del="${esc(a.ticketId)}" aria-label="Remove ${esc(a.name)}">Remove</button></td></tr>`).join('');
}
$('#pinForm').onsubmit = async e => {
  e.preventDefault(); $('#e-pin').textContent = '';
  try {
    token = (await api('/api/admin/login', { method: 'POST', body: { password: $('#pin').value } })).token;
    try { sessionStorage.setItem('nx-token', token); } catch (x) {}
    e.target.reset(); showAdmin(true); loadAdmin();
  } catch (err) { $('#e-pin').textContent = err.message; }
};
$('#out').onclick = () => signOut('Signed out');
$('#rows').onchange = async e => {
  const id = e.target.dataset.st; if (!id) return;
  try { await api('/api/admin/attendees/' + encodeURIComponent(id), { method: 'PATCH', body: { status: e.target.value } }); toast('Status updated'); stats(); }
  catch (err) { adminError(err); loadAdmin(); }
};
$('#rows').onclick = async e => {
  const id = e.target.dataset.del; if (!id || !confirm('Remove this attendee? This cannot be undone.')) return;
  try { await api('/api/admin/attendees/' + encodeURIComponent(id), { method: 'DELETE' }); toast('Attendee removed'); loadAdmin(); stats(); }
  catch (err) { adminError(err); }
};
$('#sessForm').onsubmit = async e => {
  e.preventDefault(); const err = $('#e-sess');
  try {
    await api('/api/admin/sessions', { method: 'POST', body: { title: $('#sTitle').value, speaker: $('#sSpeaker').value, time: $('#sTime').value, day: $('#sDay').value, track: $('#sTrack').value } });
    err.textContent = ''; e.target.reset(); loadSessions(); stats(); toast('Session published');
  } catch (x) { if (x.status === 401) adminError(x); else err.textContent = x.message; }
};

/* scroll reveal and start-up */
const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: .12 });
document.querySelectorAll('.reveal').forEach(el => io.observe(el));
stats(); loadSessions();
if (token) { showAdmin(true); loadAdmin(); }
