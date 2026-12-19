// Signatory Manager by ED&G™ — shared client code

const APP_VERSION = '1.8.1';

const SUPABASE_URL = 'https://cphiajzdvmykuiphguib.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_DfnjpPZpXhnneeQ4E9H2tQ_iCDxSX32';

// Must match LOGIN_EMAIL_DOMAIN in the Edge Functions. Accounts are
// identified by User ID; this domain only forms the internal sign-in email.
const LOGIN_EMAIL_DOMAIN = 'users.edandg.com';
const SUPPORT_EMAIL = 'support@edandg.com';
const KEEP_YEARS = 2;

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage },
});

const ROLE_LABEL = {
  developer: 'Developer', governance: 'Pharmacy Governance', dispensary_manager: 'Dispensary Manager',
  dispensary_readonly: 'Dispensary (read only)', ward_manager: 'Ward Manager',
};

// ── Small helpers ───────────────────────────────────────────────────────────
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}
const esc = escapeHtml;
function $(id) { return document.getElementById(id); }
function fmtDate(d) { return d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; }
function fmtDateTime(d) { return d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; }
// "2 months 16 days" between two dates.
function spanText(fromIso, toDate = new Date()) {
  const a = new Date(fromIso), b = new Date(toDate);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months--;
  const anchor = new Date(a); anchor.setMonth(anchor.getMonth() + months);
  const days = Math.max(0, Math.round((b - anchor) / 86400000));
  const parts = [];
  if (months > 0) parts.push(`${months} month${months === 1 ? '' : 's'}`);
  if (days > 0 || !parts.length) parts.push(`${days} day${days === 1 ? '' : 's'}`);
  return parts.join(' ');
}
function reviewPill(w) {
  if (w.state === 'never') return '<span class="pill pill-red">No review on record</span>';
  if (w.state === 'overdue') return `<span class="pill pill-red">Overdue by ${esc(spanText(w.nextDue))}</span>`;
  if (w.state === 'due') return `<span class="pill pill-amber">Due in ${Math.max(1, -w.daysOver)} day${-w.daysOver === 1 ? '' : 's'}</span>`;
  return '<span class="pill pill-green">In date</span>';
}
function statusPill(r) {
  if (r.trustSuspended) return '<span class="pill pill-red">Not authorised to order CDs</span>';
  if (r.status === 'verified') return r.flaggedLeft
    ? '<span class="pill pill-green">Authorised</span> <span class="pill pill-amber">Flagged as left · with pharmacy</span>'
    : '<span class="pill pill-green">Authorised</span>';
  if (r.status === 'pending') return '<span class="pill pill-teal">Awaiting pharmacy</span>';
  if (r.status === 'invited') return '<span class="pill pill-navy">Link sent · not completed</span>';
  if (r.status === 'suspended') return '<span class="pill pill-red">Not authorised (suspended on this ward)</span>';
  return `<span class="pill pill-navy">${esc(r.status)}</span>`;
}
function sigImg(src, name, cls = 'sig-img') {
  return src ? `<img class="${cls}" src="${esc(src)}" alt="Signature of ${esc(name || 'signatory')}">` : '<span class="faint">No signature yet</span>';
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
let toastTimer = 0;
function toast(msg) {
  let t = $('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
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
// The developer names the trust it is working for on every request.
const DEV_TRUST_KEY = 'cdsm_dev_trust';
function devTrustId() { try { return sessionStorage.getItem(DEV_TRUST_KEY) || ''; } catch { return ''; } }
const api = (action, body = {}) => callFn('app', { action, ...(devTrustId() ? { trustId: devTrustId() } : {}), ...body });
const publicApi = (action, body = {}) => callFn('public', { action, ...body }, { auth: false });

// ── Sign-in ─────────────────────────────────────────────────────────────────
function loginEmailFor(userId) { return `${String(userId).trim().toLowerCase()}@${LOGIN_EMAIL_DOMAIN}`; }

async function signIn(userId, passcode) {
  const { error } = await sb.auth.signInWithPassword({ email: loginEmailFor(userId), password: passcode });
  if (error) {
    if (/banned/i.test(error.message)) throw new Error('This account is suspended. Contact pharmacy governance.');
    throw new Error('User ID or passcode not recognised.');
  }
  const me = await loadMe();
  if (!me) { await sb.auth.signOut(); throw new Error('This account is not set up. Contact pharmacy governance.'); }
  if (!me.active) { await sb.auth.signOut(); throw new Error('This account is suspended. Contact pharmacy governance.'); }
  if (me.role !== 'developer') {
    if (!me.emailVerified) {
      await sb.auth.signOut();
      const err = new Error('Verify your email before signing in. Check your inbox for the link we sent when you signed up.');
      err.unverified = true;
      throw err;
    }
    if (!me.approved) { await sb.auth.signOut(); throw new Error('Your account is waiting for pharmacy governance to check your name and Professional Registration Number. You can sign in once they have.'); }
    if (!me.trust || !me.trust.active) { await sb.auth.signOut(); throw new Error('Your trust is not active at the moment. Contact pharmacy governance.'); }
  }
  return me;
}

async function loadMe() {
  const { data, error } = await sb.rpc('get_my_context');
  if (error || !data) return null;
  data.fullName = `${data.firstName} ${data.lastName}`.trim();
  return data;
}

async function signOut() {
  await sb.auth.signOut();
  location.href = 'index.html';
}

function landingPage(me) {
  if (me.role === 'developer') return 'developer.html';
  if (me.role === 'ward_manager') return 'ward.html';
  return 'pharmacy.html';
}

// Guards a page: anyone not signed in, or with the wrong role, goes back to
// the sign-in page or to their own page.
async function requirePage(roles) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  const { data } = await sb.auth.getSession();
  if (!data?.session) { location.replace('index.html'); return new Promise(() => {}); }
  const me = await loadMe();
  if (!me || !me.active || (me.role !== 'developer' && (!me.trust || !me.trust.active || !me.emailVerified || !me.approved))) {
    await sb.auth.signOut();
    location.replace('index.html');
    return new Promise(() => {});
  }
  if (!allowed.includes(me.role)) { location.replace(landingPage(me)); return new Promise(() => {}); }
  renderChrome(me);
  if (me.mustResetPassword) openPasscodeChange(me, true);
  return me;
}

// Developer bar: pick which trust the pharmacy screens are showing.
async function mountDevBar(me, onChange) {
  const bar = document.createElement('div');
  bar.className = 'devbar';
  bar.innerHTML = `<div class="inner"><strong>Developer</strong>
    <label>Viewing as Pharmacy Governance for <select id="devTrust" aria-label="Trust to view"><option value="">Loading trusts…</option></select></label>
    <a href="developer.html">Back to Developer panel</a></div>`;
  (document.querySelector('.topbar') || document.body.firstElementChild).after(bar);
  const sel = $('devTrust');
  let trusts = [];
  try { ({ trusts } = await callFn('app', { action: 'dev-trusts' })); } catch { sel.innerHTML = '<option value="">Could not load trusts</option>'; return; }
  if (!trusts.length) { sel.innerHTML = '<option value="">No trusts yet: add one in the Developer panel</option>'; return; }
  let chosen = devTrustId();
  if (!trusts.some((t) => t.id === chosen)) chosen = trusts[0].id;
  sel.innerHTML = trusts.map((t) => `<option value="${t.id}" ${t.id === chosen ? 'selected' : ''}>${esc(t.name)}${t.active ? '' : ' (suspended)'}</option>`).join('');
  const apply = () => {
    const t = trusts.find((x) => x.id === sel.value);
    try { sessionStorage.setItem(DEV_TRUST_KEY, t.id); } catch { /* storage unavailable */ }
    me.trust = { id: t.id, name: t.name, active: t.active, reviewMonths: t.review_months };
    onChange(me.trust);
  };
  sel.addEventListener('change', apply);
  apply();
}

// ── Page chrome ─────────────────────────────────────────────────────────────
const MARK = '<span class="edg-mark" aria-hidden="true">ED<i>&amp;</i>G<sup>™</sup></span>';
function initials(me) { return `${(me.firstName || '?')[0] || ''}${(me.lastName || '')[0] || ''}`.toUpperCase(); }

function renderChrome(me) {
  const top = document.querySelector('[data-topbar]');
  if (top) {
    top.innerHTML = `<div class="inner">
      <a class="brand" href="${landingPage(me)}">${MARK}<span class="brand-text"><span class="brand-name">Signatory Manager</span><span class="brand-sub">by ED&amp;G™</span></span></a>
      <div class="topbar-right">
        ${me.trust && me.role !== 'developer' ? `<span class="topbar-trust">${esc(me.trust.name)}</span>` : ''}
        <span class="topbar-user"><span class="avatar" aria-hidden="true">${esc(initials(me))}</span><span>${esc(me.fullName)}<small>${esc(ROLE_LABEL[me.role] || '')}</small></span></span>
        <button type="button" class="link-light" id="passBtn">Change passcode</button>
        <button type="button" class="link-light" id="signOutBtn">Sign out</button>
      </div></div>`;
    $('signOutBtn').addEventListener('click', signOut);
    $('passBtn').addEventListener('click', () => openPasscodeChange(me));
  }
  renderFooter();
}

function renderFooter() {
  const foot = document.querySelector('[data-footer]');
  if (foot) {
    foot.innerHTML = `<span>Signatory Manager by ED&amp;G™ · Evolve Digital and Governance · v${APP_VERSION}</span>
      <span><a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></span>`;
  }
}

// ── Changing your own passcode ──────────────────────────────────────────────
// forced: after governance or the developer has set a temporary passcode, the
// person must choose their own before carrying on, so there is no Cancel.
function openPasscodeChange(me, forced = false) {
  if (document.getElementById('pcForm')) return;
  const wrap = document.createElement('div');
  wrap.className = 'modal-overlay open';
  wrap.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="pcTitle">
      <h2 id="pcTitle">${forced ? 'Choose a new passcode' : 'Change your passcode'}</h2>
      <p class="muted">${forced ? 'Your passcode was set for you. Choose your own to carry on.' : 'Enter your current passcode, then choose a new one.'}</p>
      <div id="pcAlert"></div>
      <form id="pcForm" class="stack" novalidate>
        ${forced ? '' : '<label class="field">Current passcode<input type="password" id="pc0" maxlength="72" autocomplete="current-password"></label>'}
        <label class="field">New passcode<input type="password" id="pc1" minlength="8" maxlength="72" autocomplete="new-password"><span class="hint-text">At least 8 characters.</span></label>
        <label class="field">Confirm new passcode<input type="password" id="pc2" minlength="8" maxlength="72" autocomplete="new-password"></label>
        <div class="row-btns">${forced ? '' : '<button type="button" class="btn btn-secondary" id="pcCancel">Cancel</button>'}<button class="btn btn-primary" type="submit" id="pcSave">Save passcode</button></div>
      </form>
    </div>`;
  document.body.appendChild(wrap);
  (wrap.querySelector('#pc0') || wrap.querySelector('#pc1')).focus();
  wrap.querySelector('#pcCancel')?.addEventListener('click', () => wrap.remove());
  $('pcForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = $('pc1').value, b = $('pc2').value;
    if (!forced && !$('pc0').value) return showAlert('pcAlert', 'Enter your current passcode.');
    if (a.length < 8) return showAlert('pcAlert', 'New passcode must be at least 8 characters.');
    if (a !== b) return showAlert('pcAlert', "The new passcodes don't match.");
    if (!forced && a === $('pc0').value) return showAlert('pcAlert', 'Choose a passcode different from your current one.');
    setBusy($('pcSave'), true, 'Saving…');
    try {
      if (!forced) {
        // Checks the current passcode by signing in again with it.
        const { error } = await sb.auth.signInWithPassword({ email: loginEmailFor(me.userId), password: $('pc0').value });
        if (error) throw new Error('Your current passcode is not right.');
      }
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) throw new Error(/different|same/i.test(error.message) ? 'Choose a passcode different from your current one.' : 'Could not save the passcode. Try a different one.');
      if (forced) await sb.rpc('clear_must_reset');
      wrap.remove();
      toast('Passcode changed');
    } catch (err) {
      showAlert('pcAlert', err.message);
      setBusy($('pcSave'), false);
    }
  });
}

// ── Dialogs ─────────────────────────────────────────────────────────────────
// Opens a modal. fields: [{ id, label, type, required, value, options, hint }].
// Resolves with the values, or null if cancelled.
function dialog({ title, intro = '', fields = [], confirm = 'Confirm', danger = false, html = '', cancel = 'Cancel', check = null }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-overlay open';
    const fieldHtml = fields.map((f) => {
      if (f.type === 'checkbox') return `<label class="check"><input type="checkbox" id="dlg_${f.id}" ${f.value ? 'checked' : ''}><span>${f.label}</span></label>`;
      if (f.type === 'select') return `<label class="field">${esc(f.label)}<select id="dlg_${f.id}">${f.options.map((o) => `<option value="${esc(o.value)}" ${o.value === f.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
      if (f.type === 'checks') return `<fieldset class="checks"><legend>${esc(f.label)}</legend>${f.options.map((o) => `<label class="check"><input type="checkbox" name="dlg_${f.id}" value="${esc(o.value)}" ${(f.value || []).includes(o.value) ? 'checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}<p class="small faint" data-none="${f.id}" hidden>No wards at this site.</p></fieldset>`;
      if (f.type === 'textarea') return `<label class="field">${esc(f.label)}<textarea id="dlg_${f.id}" rows="${f.rows || 3}" maxlength="${f.maxlength || 200}">${esc(f.value || '')}</textarea></label>`;
      return `<label class="field">${esc(f.label)}<input id="dlg_${f.id}" type="${f.type || 'text'}" value="${esc(f.value || '')}" ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : ''}>${f.hint ? `<span class="hint-text">${esc(f.hint)}</span>` : ''}</label>`;
    }).join('');
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
      <h2 id="dlgTitle">${esc(title)}</h2>${intro ? `<p class="muted">${intro}</p>` : ''}${html}
      <div id="dlgAlert"></div>
      <form id="dlgForm" class="stack" novalidate>${fieldHtml}
        <div class="row-btns">${cancel ? `<button type="button" class="btn btn-secondary" id="dlgCancel">${esc(cancel)}</button>` : ''}<button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${esc(confirm)}</button></div>
      </form></div>`;
    document.body.appendChild(wrap);
    // Closes only with its own buttons: clicking outside or pressing Escape does nothing.
    const close = (v) => { wrap.remove(); resolve(v); };
    wrap.querySelector('#dlgCancel')?.addEventListener('click', () => close(null));
    // A field with filters: '<id>' narrows another field's options to those whose group matches its value
    // (e.g. pick a site, then see only that site's wards). Ticks on hidden options are kept.
    for (const f of fields.filter((x) => x.filters)) {
      const src = $(`dlg_${f.id}`), target = fields.find((x) => x.id === f.filters);
      const apply = () => {
        const g = src.value;
        if (target.type === 'select') {
          const sel = $(`dlg_${target.id}`), keep = sel.value;
          const opts = target.options.filter((o) => o.group === g);
          sel.innerHTML = opts.length ? opts.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('') : '<option value="">No wards at this site</option>';
          if (opts.some((o) => o.value === keep)) sel.value = keep;
        } else {
          let shown = 0;
          wrap.querySelectorAll(`input[name=dlg_${target.id}]`).forEach((inp) => {
            const o = target.options.find((x) => x.value === inp.value);
            const on = o.group === g; inp.closest('label').hidden = !on; if (on) shown++;
          });
          const none = wrap.querySelector(`[data-none="${target.id}"]`);
          if (none) none.hidden = shown > 0;
        }
      };
      src.addEventListener('change', apply);
      apply();
    }
    (wrap.querySelector('input,select,textarea,button[type=submit]')).focus();
    wrap.querySelector('#dlgForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const out = {};
      for (const f of fields) {
        if (f.type === 'checkbox') out[f.id] = $(`dlg_${f.id}`).checked;
        else if (f.type === 'checks') out[f.id] = [...wrap.querySelectorAll(`input[name=dlg_${f.id}]:checked`)].map((x) => x.value);
        else out[f.id] = $(`dlg_${f.id}`).value.trim();
        if (f.required && (out[f.id] === '' || out[f.id] === false || (Array.isArray(out[f.id]) && !out[f.id].length))) {
          showAlert('dlgAlert', f.requiredMsg || `${f.label.replace(/<[^>]+>/g, '')} is required.`);
          return;
        }
      }
      const problem = check ? check(out) : '';
      if (problem) { showAlert('dlgAlert', problem); return; }
      close(out);
    });
  });
}

// A short menu of actions in a dialog. Resolves with the chosen value, or null on Close.
function choose({ title, intro = '', options }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-overlay open';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="chTitle">
      <h2 id="chTitle">${esc(title)}</h2>${intro ? `<p class="muted">${intro}</p>` : ''}
      <div class="choices">${options.map((o, i) => `<button type="button" class="choice${o.danger ? ' danger' : ''}" data-i="${i}"><b>${esc(o.label)}</b>${o.hint ? `<span>${esc(o.hint)}</span>` : ''}</button>`).join('')}</div>
      <div class="row-btns"><button type="button" class="btn btn-secondary" data-close>Close</button></div></div>`;
    document.body.appendChild(wrap);
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.querySelector('[data-close]').addEventListener('click', () => done(null));
    wrap.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => done(options[Number(b.dataset.i)].value)));
    wrap.querySelector('.choice')?.focus();
  });
}

// Deleting takes two confirmations: first "are you sure", then typing the word Delete.
// withReason adds a reason box to the second step. Resolves with { reason } or null.
async function confirmDelete({ title, consequence, withReason = false }) {
  const first = await dialog({ title, intro: `${consequence} <b>This cannot be undone.</b>`, confirm: 'Continue', danger: true });
  if (!first) return null;
  const second = await dialog({
    title: 'Confirm deletion',
    intro: 'To confirm, type the word <b>Delete</b> below.',
    fields: [
      ...(withReason ? [{ id: 'reason', type: 'textarea', label: 'Reason', required: true }] : []),
      { id: 'word', label: 'Type Delete', required: true, autocomplete: 'off', requiredMsg: 'Type the word Delete to confirm.' },
    ],
    confirm: 'Delete', danger: true,
    check: (v) => (v.word.trim().toLowerCase() === 'delete' ? '' : 'Type the word Delete to confirm.'),
  });
  return second ? { reason: second.reason } : null;
}

// Runs an action with a busy button, shows errors in a toast or alert box.
async function run(btn, fn, okMsg) {
  setBusy(btn, true);
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (err) { toast(err.message); return false; }
  finally { setBusy(btn, false); }
}

// ── Touch signature pad ─────────────────────────────────────────────────────
function SigPad(canvas, box, onChange = () => {}) {
  const ctx = canvas.getContext('2d');
  let drawing = false, inked = false, last = null;
  function size() {
    const r = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const keep = inked ? canvas.toDataURL() : null;
    canvas.width = Math.round(r.width * ratio); canvas.height = Math.round(r.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0f1b33';
    if (keep) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = keep; }
  }
  const pt = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // Stop the phone treating a press on the pad as text selection, copy or a long-press menu.
  const block = (e) => e.preventDefault();
  ['touchstart', 'touchmove', 'touchend'].forEach((ev) => canvas.addEventListener(ev, block, { passive: false }));
  ['contextmenu', 'selectstart', 'dragstart'].forEach((ev) => box.addEventListener(ev, block));
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; last = pt(e);
    document.body.classList.add('signing');
    window.getSelection?.()?.removeAllRanges();
    ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, Math.PI * 2); ctx.fillStyle = '#0f1b33'; ctx.fill();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    e.preventDefault();
    const p = pt(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p;
    if (!inked) { inked = true; box.classList.add('inked'); onChange(); }
  });
  const end = () => { drawing = false; document.body.classList.remove('signing'); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  window.addEventListener('resize', size);
  // Re-measure when the pad first becomes visible (e.g. a hidden form or tab is opened).
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (canvas.getBoundingClientRect().width && canvas.width !== Math.round(canvas.getBoundingClientRect().width * Math.min(window.devicePixelRatio || 1, 2))) size(); }).observe(canvas);
  size();
  return {
    get inked() { return inked; },
    clear() { ctx.clearRect(0, 0, canvas.width, canvas.height); inked = false; box.classList.remove('inked'); onChange(); },
    // Exported at screen size on white, to keep the stored image small.
    png() {
      const r = canvas.getBoundingClientRect();
      const out = document.createElement('canvas');
      out.width = Math.round(r.width); out.height = Math.round(r.height);
      const o = out.getContext('2d');
      o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
      o.drawImage(canvas, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    },
  };
}

// ── Scanning a signature from paper ─────────────────────────────────────────
// Takes a phone photo of a signature in black ink on white paper, separates
// the ink from the paper, checks it is dark and clear enough, and returns a
// cropped black-on-white PNG. The photo itself is never stored or sent.
function processScan(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error('That file is not a photo. Take a photo of your signature.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That photo couldn't be opened. Try taking it again.")); };
    img.onload = () => {
      URL.revokeObjectURL(url);
      try { resolve(inkFromImage(img, img.naturalWidth, img.naturalHeight, 0, 0, img.naturalWidth, img.naturalHeight, 1600)); }
      catch (err) { reject(err); }
    };
    img.src = url;
  });
}

// Finds the ink in part of an image or video frame (sx, sy, sw, sh) and returns
// a 600 × 200 black-on-white PNG, or throws an error saying what is wrong.
// With check = true it only checks and returns true (used for the live camera).
function inkFromImage(src, natW, natH, sx0, sy0, sw0, sh0, maxSide, check = false) {
  {
    {
      const scale = Math.min(1, maxSide / Math.max(sw0, sh0));
      const W = Math.max(1, Math.round(sw0 * scale)), H = Math.max(1, Math.round(sh0 * scale));
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(src, sx0, sy0, sw0, sh0, 0, 0, W, H);
      const px = x.getImageData(0, 0, W, H).data;
      const lum = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
      // Paper brightness, measured in tiles so uneven light doesn't swamp the ink.
      const T = 48, tw = Math.ceil(W / T), th = Math.ceil(H / T), bg = new Float32Array(tw * th);
      let paper = 0;
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
        const vals = [];
        for (let y = ty * T; y < Math.min(H, ty * T + T); y += 2) for (let xx = tx * T; xx < Math.min(W, tx * T + T); xx += 2) vals.push(lum[y * W + xx]);
        vals.sort((a, b) => a - b);
        const b = vals[Math.floor(vals.length * 0.9)] || 255;
        bg[ty * tw + tx] = b; paper += b;
      }
      paper /= tw * th;
      if (paper < 120) throw (new Error("Too dark, or the paper isn't white. Use plain white paper in good light."));
      const ink = new Uint8Array(W * H);
      let count = 0, minX = W, minY = H, maxX = -1, maxY = -1;
      const contrasts = [];
      for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
        const i = y * W + xx, b = bg[Math.floor(y / T) * tw + Math.floor(xx / T)], k = 1 - lum[i] / Math.max(b, 1);
        if (k > 0.2) {
          ink[i] = 1; count++; if ((count & 7) === 0) contrasts.push(k);
          if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
      const frac = count / (W * H);
      if (frac < 0.0002 || maxX < 0) throw (new Error('No signature found yet. Sign in black ink on white paper and fill the box with it.'));
      if (frac > 0.22) throw (new Error('Too much of the photo is dark. Photograph only your signature on plain white paper, with no shadows or other writing.'));
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      if ((bw < W * 0.2 && bh < H * 0.2) || frac < 0.0015) throw (new Error('The signature is too small. Move the phone closer so it fills the box.'));
      contrasts.sort((a, b) => a - b);
      const median = contrasts[Math.floor(contrasts.length / 2)] || 0;
      if (median < 0.5) throw (new Error('The lines are too faint and would be rejected. Sign again in black ink, pressing firmly, and retake the photo in good light.'));

      if (check) return true;
      // Crop to the ink with a margin and fit into a 600 × 200 image, black ink on white.
      const pad = Math.round(Math.max(bw, bh) * 0.06);
      const sx = Math.max(0, minX - pad), sy = Math.max(0, minY - pad), sw = Math.min(W - sx, bw + pad * 2), sh = Math.min(H - sy, bh + pad * 2);
      const clean = document.createElement('canvas'); clean.width = sw; clean.height = sh;
      const cx = clean.getContext('2d'), out = cx.createImageData(sw, sh);
      for (let y = 0; y < sh; y++) for (let xx = 0; xx < sw; xx++) {
        const o = (y * sw + xx) * 4, on = ink[(y + sy) * W + (xx + sx)];
        out.data[o] = on ? 15 : 255; out.data[o + 1] = on ? 27 : 255; out.data[o + 2] = on ? 51 : 255; out.data[o + 3] = 255;
      }
      cx.putImageData(out, 0, 0);
      const f = Math.min(600 / sw, 200 / sh, 1);
      const fin = document.createElement('canvas'); fin.width = 600; fin.height = 200;
      const fx = fin.getContext('2d');
      fx.fillStyle = '#fff'; fx.fillRect(0, 0, 600, 200);
      fx.imageSmoothingQuality = 'high';
      fx.drawImage(clean, (600 - sw * f) / 2, (200 - sh * f) / 2, sw * f, sh * f);
      return fin.toDataURL('image/png');
    }
  }
}

const SCAN_STEPS = [
  'Sign on a clean sheet of <b>plain white paper</b> (no lines, no other writing).',
  'Use a <b>black pen</b> and press firmly. Pencil, coloured ink, faint or broken lines will be rejected.',
  'Sign <b>large</b>, in the middle of the paper, as you sign on CD orders.',
  'Put the paper on a flat surface in <b>good light</b>, with no shadows across it.',
  'Open the camera and hold your phone straight above the paper so the signature <b>fills the box</b>. It is captured automatically once it is clear.',
];
const DESTROY_NOTE = 'Once you have submitted, destroy the paper with your signature on it: tear it up and put it in confidential waste.';

// Camera scanner: live camera with a guide box that captures dark ink on a light
// background automatically, plus a photo fallback. Calls onResult(pngDataUrl).
function mountScanner(el, { openLabel = 'Open the camera', holdText = 'Hold the phone over the signature so it sits inside the box.', resultText = 'This is how the signature will look. If it is not clear, capture it again.', onResult = () => {} } = {}) {
  el.innerHTML = `
    <button type="button" class="btn btn-teal" data-cam-open>${esc(openLabel)}</button>
    <div class="cam" data-cam hidden>
      <div class="cam-view"><video playsinline muted autoplay></video><div class="cam-frame" aria-hidden="true"></div></div>
      <div class="cam-status" role="status" aria-live="polite">${esc(holdText)}</div>
      <div class="row-btns"><button type="button" class="btn btn-secondary" data-cam-close>Close camera</button><button type="button" class="btn btn-primary" data-cam-snap disabled>Capture now</button></div>
    </div>
    <label class="linkbtn scan-btn"><input type="file" accept="image/*" capture="environment" data-file><span data-label>Camera not working? Take or choose a photo instead</span></label>
    <div data-out></div>`;
  const openBtn = el.querySelector('[data-cam-open]'), out = el.querySelector('[data-out]');
  const cam = el.querySelector('[data-cam]'), video = cam.querySelector('video'), status = cam.querySelector('.cam-status'), snap = el.querySelector('[data-cam-snap]');
  let stream = null, timer = 0, goodRun = 0, on = false;
  const FRAME_W = 0.84, FRAME_RATIO = 3; // box is 84% of the picture's width, 3 times as wide as it is tall
  function frameRect() {
    const vw = video.videoWidth, vh = video.videoHeight;
    const w = vw * FRAME_W, h = Math.min(vh * 0.9, w / FRAME_RATIO);
    return [(vw - w) / 2, (vh - h) / 2, w, h];
  }
  function placeFrame() {
    if (!video.videoWidth) return;
    const [, , w, h] = frameRect();
    const f = cam.querySelector('.cam-frame');
    f.style.width = `${(w / video.videoWidth) * 100}%`; f.style.height = `${(h / video.videoHeight) * 100}%`;
  }
  function stop() {
    on = false;
    clearInterval(timer); timer = 0; goodRun = 0;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    video.srcObject = null; cam.hidden = true; openBtn.hidden = false;
  }
  function showResult(png) {
    out.innerHTML = `<div class="stack" style="gap:8px"><span class="small muted">${esc(resultText)}</span><img class="sig-img big" src="${png}" alt="Captured signature"></div>`;
    openBtn.textContent = 'Capture it again';
    onResult(png);
  }
  function capture() {
    try {
      const [x0, y0, w, h] = frameRect();
      const png = inkFromImage(video, video.videoWidth, video.videoHeight, x0, y0, w, h, 1600);
      stop(); showResult(png);
    } catch (err) { status.textContent = err.message; status.className = 'cam-status bad'; goodRun = 0; }
  }
  function checkFrame() {
    if (!video.videoWidth) return;
    try {
      const [x0, y0, w, h] = frameRect();
      inkFromImage(video, video.videoWidth, video.videoHeight, x0, y0, w, h, 420, true);
      goodRun++; snap.disabled = false;
      status.className = 'cam-status good';
      status.textContent = goodRun >= 3 ? 'Signature found. Capturing…' : 'Signature found. Hold still…';
      if (goodRun >= 4) capture();
    } catch (err) {
      goodRun = 0; snap.disabled = true;
      status.className = 'cam-status bad'; status.textContent = err.message;
    }
  }
  openBtn.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) { out.innerHTML = '<div class="alert alert-error" role="alert">This browser can\'t open the camera here. Use "Take or choose a photo instead".</div>'; return; }
    out.innerHTML = '';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch {
      out.innerHTML = '<div class="alert alert-error" role="alert">The camera could not be opened. Allow camera access for this page in your browser or phone settings, or use "Take or choose a photo instead".</div>';
      return;
    }
    on = true;
    video.srcObject = stream;
    cam.hidden = false; openBtn.hidden = true;
    status.className = 'cam-status'; status.textContent = holdText;
    video.onloadedmetadata = () => { placeFrame(); video.play().catch(() => {}); };
    clearInterval(timer); timer = setInterval(checkFrame, 450);
  });
  el.querySelector('[data-cam-close]').addEventListener('click', stop);
  snap.addEventListener('click', capture);
  window.addEventListener('pagehide', () => { if (on) stop(); });
  el.querySelector('[data-file]').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    out.innerHTML = '<div class="alert alert-info" role="status">Checking the photo…</div>';
    try { showResult(await processScan(f)); }
    catch (err) { out.innerHTML = `<div class="alert alert-error" role="alert">${esc(err.message)}</div>`; }
  });
  return { stop, get on() { return on; } };
}

// Signature capture for the signing pages: touch, scan, or a choice of both,
// depending on what the developer has switched on for the trust.
function mountSignature(box, methods = { touch: true, scan: false }) {
  const both = methods.touch && methods.scan;
  let method = methods.touch ? 'touch' : 'scan', scanned = null;
  box.innerHTML = `
    <div class="field" style="gap:10px"><span id="sigLbl">Signature</span>
      ${both ? `<div class="sigtabs" role="tablist" aria-label="How to give your signature">
        <button type="button" role="tab" data-m="touch" aria-selected="true">Sign on this screen</button>
        <button type="button" role="tab" data-m="scan" aria-selected="false">Scan from paper</button></div>` : ''}
      <div data-panel="touch" ${methods.touch ? '' : 'hidden'}>
        <div class="sigbox"><canvas aria-labelledby="sigLbl" role="img"></canvas><span class="hint">Sign here with your finger, as you sign on CD orders</span></div>
        <div class="sigrow"><span class="small muted">Sign inside the box.</span><button type="button" class="linkbtn" data-clear>Clear</button></div>
      </div>
      <div data-panel="scan" hidden class="stack" style="gap:12px">
        <ol class="scan-steps">${SCAN_STEPS.map((x) => `<li>${x}</li>`).join('')}</ol>
        <div class="alert alert-warn small" role="note"><b>After you finish:</b> ${DESTROY_NOTE}</div>
        <div class="stack" style="gap:12px" data-scanner></div>
      </div>
    </div>`;
  const tPanel = box.querySelector('[data-panel=touch]'), sPanel = box.querySelector('[data-panel=scan]');
  const pad = SigPad(box.querySelector('canvas'), box.querySelector('.sigbox'));
  box.querySelector('[data-clear]').addEventListener('click', () => pad.clear());
  const scanner = mountScanner(box.querySelector('[data-scanner]'), {
    holdText: 'Hold the phone over your signature so it sits inside the box.',
    resultText: "This is how your signature will look. If it's not clear, capture it again.",
    onResult: (png) => { scanned = png; },
  });
  function show(m) {
    if (m !== 'scan' && scanner.on) scanner.stop();
    method = m;
    tPanel.hidden = m !== 'touch'; sPanel.hidden = m !== 'scan';
    box.querySelectorAll('.sigtabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.m === m)));
  }
  box.querySelectorAll('.sigtabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.m)));
  show(method);
  return {
    get method() { return method; },
    get ready() { return method === 'touch' ? pad.inked : !!scanned; },
    missing() { return method === 'touch' ? 'Add your signature in the box.' : 'Scan your signature on paper with the camera first.'; },
    png() { return method === 'touch' ? pad.png() : scanned; },
  };
}

// ── Signature likeness, used to rank possible matches ───────────────────────
// Turns a signature image into a short list of numbers describing its shape:
// the ink is cropped, scaled into a 32 × 12 grid of darkness values, and
// summarised by how the ink spreads across and down. Two signatures that look
// alike give similar numbers. This only ranks; a person must compare by eye.
const FEAT_W = 32, FEAT_H = 12, FEAT_LEN = FEAT_W * FEAT_H + FEAT_W + FEAT_H + 1;
function sigFeatures(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Signature image could not be read.'));
    img.onload = () => {
      const W = img.naturalWidth, H = img.naturalHeight;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, W, H).data;
      let minX = W, minY = H, maxX = -1, maxY = -1;
      for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
        const o = (y * W + i) * 4;
        if (0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2] < 140) { if (i < minX) minX = i; if (i > maxX) maxX = i; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
      if (maxX < 0) return reject(new Error('No ink found in the signature.'));
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      const g = document.createElement('canvas'); g.width = FEAT_W; g.height = FEAT_H;
      const gx = g.getContext('2d', { willReadFrequently: true });
      gx.fillStyle = '#fff'; gx.fillRect(0, 0, FEAT_W, FEAT_H);
      gx.imageSmoothingQuality = 'high';
      gx.drawImage(c, minX, minY, bw, bh, 0, 0, FEAT_W, FEAT_H);
      const gd = gx.getImageData(0, 0, FEAT_W, FEAT_H).data;
      const grid = [], cols = new Array(FEAT_W).fill(0), rows = new Array(FEAT_H).fill(0);
      for (let y = 0; y < FEAT_H; y++) for (let i = 0; i < FEAT_W; i++) {
        const o = (y * FEAT_W + i) * 4, v = 1 - (0.299 * gd[o] + 0.587 * gd[o + 1] + 0.114 * gd[o + 2]) / 255;
        grid.push(v); cols[i] += v; rows[y] += v;
      }
      const norm = (a) => { const m = Math.max(...a, 1e-6); return a.map((v) => v / m); };
      const aspect = Math.min(1, (bw / bh) / 8);
      resolve([...norm(grid), ...norm(cols), ...norm(rows), aspect].map((v) => Math.round(v * 1000) / 1000));
    };
    img.src = dataUrl;
  });
}
// Likeness between two feature lists, from 0 (unlike) to 1 (identical shape).
function sigLikeness(a, b) {
  if (!a || !b || a.length !== FEAT_LEN || b.length !== FEAT_LEN) return 0;
  const cos = (from, to) => {
    let ab = 0, aa = 0, bb = 0;
    for (let i = from; i < to; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  };
  const gridSim = cos(0, FEAT_W * FEAT_H);
  const colSim = cos(FEAT_W * FEAT_H, FEAT_W * FEAT_H + FEAT_W);
  const rowSim = cos(FEAT_W * FEAT_H + FEAT_W, FEAT_LEN - 1);
  const aspectSim = 1 - Math.min(1, Math.abs(a[FEAT_LEN - 1] - b[FEAT_LEN - 1]) * 2.5);
  return Math.max(0, 0.5 * gridSim + 0.25 * colSim + 0.1 * rowSim + 0.15 * aspectSim);
}

// Swaps a job title text box for a drop-down of the developer's list.
// With no list set up yet, the text box stays.
function useJobTitleList(id, titles, current = '') {
  const el = $(id);
  if (!el || !titles || !titles.length || el.tagName === 'SELECT') return;
  const sel = document.createElement('select');
  sel.id = id; sel.required = true;
  sel.innerHTML = '<option value="">Choose your job title</option>' + titles.map((t) => `<option value="${esc(t)}"${t === current ? ' selected' : ''}>${esc(t)}</option>`).join('');
  el.replaceWith(sel);
}
