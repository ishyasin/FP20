// FP10 Manager 4 by ED&G™ — shared client code

const APP_VERSION = '4.9.2';

const SUPABASE_URL = 'https://jzutnyjmtdnatczuvsos.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_UP46j-CFhMJtRLj0YRzzxw_7v9rYQtC';

// Must match LOGIN_EMAIL_DOMAIN in the signup Edge Function. Accounts are
// identified by User ID; this domain only forms the internal sign-in email.
const LOGIN_EMAIL_DOMAIN = 'users.edandg.com';
const SUPPORT_EMAIL = 'support@edandg.com';
const SESSION_HOURS = 24;

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage },
});

// ── Small helpers ───────────────────────────────────────────────────────────
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}
function $(id) { return document.getElementById(id); }
function formatDateGB(d = new Date()) { return new Date(d).toLocaleDateString('en-GB'); }
function formatDateTimeGB(d = new Date()) {
  return new Date(d).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function availableUntil(createdAt) {
  return formatDateTimeGB(new Date(new Date(createdAt).getTime() + SESSION_HOURS * 3600 * 1000));
}
function logoUrl(path) {
  return path ? sb.storage.from('trust-logos').getPublicUrl(path).data.publicUrl : null;
}
function showAlert(el, message, type = 'error') {
  const box = typeof el === 'string' ? $(el) : el;
  if (!box) return;
  box.innerHTML = message ? `<div class="alert alert-${type}" role="${type === 'error' ? 'alert' : 'status'}">${escapeHtml(message)}</div>` : '';
}
function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label || 'Working…'; btn.disabled = true; }
  else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
}

// ── Edge Function calls ─────────────────────────────────────────────────────
async function callFn(fn, body, { auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY };
  if (auth) {
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('Your session has expired. Please sign in again.');
    headers.Authorization = `Bearer ${token}`;
  } else {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  let out = {};
  try { out = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && auth) { await sb.auth.signOut(); location.href = 'index.html'; }
    throw new Error(out.error || 'Something went wrong. Please try again.');
  }
  return out;
}
// The developer account names the trust it is working for on every save.
const DEV_TRUST_KEY = 'fp10_dev_trust';
function devTrustId() { try { return sessionStorage.getItem(DEV_TRUST_KEY) || ''; } catch { return ''; } }
const fp10 = (action, body = {}) => callFn('fp10-logic', { action, ...(devTrustId() ? { trustId: devTrustId() } : {}), ...body });
const adminApi = (action, body = {}) => callFn('admin', { action, ...body });
const signupApi = (action, body = {}) => callFn('signup', { action, ...body }, { auth: false });
const emailApi = (action, body = {}) => callFn('email-links', { action, ...body }, { auth: false });

// ── Sign-in ─────────────────────────────────────────────────────────────────
function loginEmailFor(userId) { return `${String(userId).trim().toLowerCase()}@${LOGIN_EMAIL_DOMAIN}`; }

async function signIn(userId, passcode) {
  const { error } = await sb.auth.signInWithPassword({ email: loginEmailFor(userId), password: passcode });
  if (error) {
    if (/banned/i.test(error.message)) throw new Error('This account is suspended. Contact your pharmacy.');
    throw new Error('User ID or passcode not recognised.');
  }
  const me = await loadMe();
  if (!me) { await sb.auth.signOut(); throw new Error('This account is not set up. Contact your pharmacy.'); }
  if (!me.active) { await sb.auth.signOut(); throw new Error('This account is suspended. Contact your pharmacy.'); }
  if (me.role !== 'developer' && !me.emailVerified) {
    await sb.auth.signOut();
    const err = new Error('Verify your email before signing in. Check your inbox for the link we sent when you signed up.');
    err.unverified = true;
    throw err;
  }
  if (me.role !== 'developer' && (!me.trust || !me.trust.active)) { await sb.auth.signOut(); throw new Error('Your trust is not active at the moment. Contact your pharmacy.'); }
  return me;
}

async function loadMe() {
  const { data, error } = await sb.rpc('get_my_context');
  if (error || !data) return null;
  data.fullName = `${data.firstName} ${data.lastName}`.trim();
  if (data.trust) data.trust.logoUrl = logoUrl(data.trust.logoPath);
  return data;
}

async function signOut() {
  await sb.auth.signOut();
  location.href = 'index.html';
}

// Guards a page: sends anyone not signed in, or with the wrong role, back to
// the sign-in page. Resolves with the signed-in user's context.
// Where each role lands after signing in.
function landingPage(me) {
  return me.role === 'developer' ? 'admin.html' : (me.role === 'audit' ? 'audit.html' : 'home.html');
}
// A page that is opened from a link (the QR booking-out page) is remembered,
// so the person returns to it after signing in.
function rememberReturn() {
  if (document.body.hasAttribute('data-return')) {
    try { sessionStorage.setItem('fp10_next', location.pathname.split('/').pop() + location.hash); } catch {}
  }
}
function takeReturn() {
  let next = null;
  try { next = sessionStorage.getItem('fp10_next'); sessionStorage.removeItem('fp10_next'); } catch {}
  return next && /^book\.html#[0-9a-f]{64}$/.test(next) ? next : null;
}

async function requirePage(roles) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  const { data } = await sb.auth.getSession();
  if (!data?.session) { rememberReturn(); location.replace('index.html'); return new Promise(() => {}); }
  const me = await loadMe();
  if (!me || !me.active || (me.role !== 'developer' && (!me.trust || !me.trust.active || !me.emailVerified))) {
    await sb.auth.signOut();
    location.replace('index.html');
    return new Promise(() => {});
  }
  if (!allowed.includes(me.role)) { location.replace(landingPage(me)); return new Promise(() => {}); }
  renderChrome(me);
  if (me.mustResetPassword) openPasscodeChange();
  if (me.role === 'developer' && document.body.hasAttribute('data-tools')) await mountDevBar(me);
  return me;
}

// Developer bar on the tool pages: pick which trust this work is for.
// The chosen trust's name and logo then stand in for the user's own.
async function mountDevBar(me) {
  const bar = document.createElement('div');
  bar.className = 'devbar';
  bar.innerHTML = `<div class="inner"><strong>Developer</strong>
    <label>Working for <select id="devTrust" aria-label="Trust this session is for"><option value="">Loading trusts…</option></select></label>
    <a href="admin.html">Back to Developer panel</a></div>`;
  (document.querySelector('.topbar') || document.body.firstElementChild).after(bar);
  const sel = $('devTrust');
  let trusts = [];
  try { ({ trusts } = await adminApi('list-trusts')); } catch (err) { sel.innerHTML = '<option value="">Could not load trusts</option>'; return; }
  if (!trusts.length) { sel.innerHTML = '<option value="">No trusts yet: add one in the Developer panel</option>'; return; }
  let chosen = devTrustId();
  if (!trusts.some((t) => t.id === chosen)) chosen = trusts[0].id;
  sel.innerHTML = trusts.map((t) => `<option value="${t.id}" ${t.id === chosen ? 'selected' : ''}>${escapeHtml(t.name)}${t.active ? '' : ' (suspended)'}</option>`).join('');
  const apply = () => {
    const t = trusts.find((x) => x.id === sel.value);
    try { sessionStorage.setItem(DEV_TRUST_KEY, t.id); } catch { /* storage unavailable */ }
    me.trust = { id: t.id, name: t.name, logoPath: t.logo_path, logoUrl: logoUrl(t.logo_path), active: t.active };
    document.dispatchEvent(new CustomEvent('devtrust', { detail: me.trust }));
  };
  sel.addEventListener('change', apply);
  apply();
}

// ── Page chrome ─────────────────────────────────────────────────────────────
const MARK_SVG = '<span class="edg-mark" aria-hidden="true">ED<i>&amp;</i>G<sup>™</sup></span>';

function initials(me) {
  return `${(me.firstName || '?')[0] || ''}${(me.lastName || '')[0] || ''}`.toUpperCase();
}

function renderChrome(me) {
  const top = document.querySelector('[data-topbar]');
  if (top) {
    const crumb = top.dataset.topbar;
    top.innerHTML = `<div class="inner">
      <div class="crumb">
        <a class="brand" href="${landingPage(me)}">${MARK_SVG}<span class="brand-text"><span class="brand-name">FP10 Manager 4</span><span class="brand-sub">by ED&amp;G™</span></span></a>
        ${crumb ? `<span class="sep" aria-hidden="true">/</span><span>${escapeHtml(crumb)}</span>` : ''}
      </div>
      <div class="topbar-right">
        ${me.role === 'developer' ? '<a class="link-light" href="audit.html">Audit search</a><a class="link-light" href="admin.html">Developer panel</a>' : ''}
        ${me.role === 'audit' ? '<span class="pill pill-teal" style="font-size:11px">Audit User</span>' : ''}
        ${me.trust && me.role !== 'developer' ? `<span class="topbar-trust">${escapeHtml(me.trust.name)}</span>` : ''}
        <span class="topbar-user"><span class="avatar" aria-hidden="true">${escapeHtml(initials(me))}</span>${escapeHtml(me.fullName)}</span>
        <button type="button" class="link-light" id="signOutBtn">Sign out</button>
      </div></div>`;
    $('signOutBtn').addEventListener('click', signOut);
  }
  renderFooter();
}

function renderFooter() {
  const foot = document.querySelector('[data-footer]');
  if (foot) {
    foot.innerHTML = `<span>FP10 Manager 4 by ED&amp;G™ · Evolve Digital and Governance · v${APP_VERSION}</span>
      <span><a href="user-notice.html">User notice</a> · <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></span>`;
  }
}

// ── Forced passcode change after an admin reset ─────────────────────────────
function openPasscodeChange() {
  const wrap = document.createElement('div');
  wrap.className = 'modal-overlay open';
  wrap.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="pcTitle">
      <h2 id="pcTitle">Choose a new passcode</h2>
      <p class="muted">Your passcode was reset. Choose a new one to carry on.</p>
      <div id="pcAlert"></div>
      <form id="pcForm" class="stack">
        <label class="field">New passcode<input type="password" id="pc1" minlength="8" maxlength="72" required autocomplete="new-password"></label>
        <label class="field">Confirm new passcode<input type="password" id="pc2" minlength="8" maxlength="72" required autocomplete="new-password"></label>
        <button class="btn btn-primary" type="submit">Save passcode</button>
      </form>
    </div>`;
  document.body.appendChild(wrap);
  $('pcForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = $('pc1').value, b = $('pc2').value;
    if (a.length < 8) return showAlert('pcAlert', 'Passcode must be at least 8 characters.');
    if (a !== b) return showAlert('pcAlert', "The passcodes don't match.");
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return showAlert('pcAlert', 'Could not save the passcode. Try a different one.');
    await sb.rpc('clear_must_reset');
    wrap.remove();
  });
}

// ── Serial input helpers ────────────────────────────────────────────────────
// Digits only, max 11, and move to the next field once 11 are typed.
function wireSerialInputs(inputs, onChange) {
  inputs.forEach((el, i) => {
    el.setAttribute('inputmode', 'numeric');
    el.setAttribute('maxlength', '11');
    el.setAttribute('autocomplete', 'off');
    el.addEventListener('input', () => {
      const clean = el.value.replace(/\D/g, '').slice(0, 11);
      if (clean !== el.value) el.value = clean;
      el.classList.remove('ok', 'bad');
      if (clean.length === 11 && inputs[i + 1] && document.activeElement === el) inputs[i + 1].focus();
      if (onChange) onChange();
    });
  });
}
const isSerial = (v) => /^\d{11}$/.test(String(v || '').trim());

async function fetchLogoDataUrl(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => {
        const img = new Image();
        img.onload = () => resolve({ dataUrl: r.result, width: img.naturalWidth, height: img.naturalHeight, type: blob.type.includes('jpeg') ? 'JPEG' : 'PNG' });
        img.onerror = () => resolve(null);
        img.src = r.result;
      };
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch { return null; }
}

function downloadPdf(pdf, filename) { pdf.save(filename.replace(/[^A-Za-z0-9 ._-]/g, '_')); }

// Sign-in page statements: one at a time, changing every few seconds.
// Pauses while the pointer or focus is on it; stays on the first one if the
// person has asked their device for reduced motion.
const TAGLINES = [
  'From issue to return. Every FP10 accounted for.',
  'Every FP10. One clear audit trail.',
  'Track every form. Trust every record.',
  'Complete visibility. Total accountability.',
  'FP10 governance made simple.',
];
function startTaglines() {
  const el = $('tagline');
  if (!el) return;
  const dots = [...document.querySelectorAll('.tagline-dots i')];
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let i = 0, paused = false;
  const hero = el.closest('.split-hero') || el;
  hero.addEventListener('mouseenter', () => { paused = true; });
  hero.addEventListener('mouseleave', () => { paused = false; });
  setInterval(() => {
    if (paused || document.hidden) return;
    el.classList.add('out');
    setTimeout(() => {
      i = (i + 1) % TAGLINES.length;
      el.textContent = TAGLINES[i];
      dots.forEach((d, n) => d.classList.toggle('on', n === i));
      el.classList.remove('out');
    }, 450);
  }, 4200);
}
