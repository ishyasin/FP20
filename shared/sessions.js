// FP10 Manager 4 by ED&G™ — turns a saved session into its PDFs.
// Used straight after saving and for "Download again" within 24 hours.

const _logoCache = {};
// Logo of the trust a saved session belongs to.
async function trustLogo(session) {
  const url = session?.trust?.logoPath ? logoUrl(session.trust.logoPath) : null;
  if (!url) return null;
  if (!(url in _logoCache)) _logoCache[url] = await fetchLogoDataUrl(url);
  return _logoCache[url];
}

async function loadSession(sessionId) {
  const { session } = await fp10('get-session', { sessionId });
  return session;
}

const dateTag = (iso) => formatDateGB(iso).replace(/\//g, '-');

// ── FP10HNC ─────────────────────────────────────────────────────────────────
function hncLogData(session) {
  return {
    date: formatDateGB(session.createdAt),
    processedBy: session.processedBy,
    registers: session.rows.map((r) => ({
      seq: r.seq, createdDate: formatDateGB(r.created_at), deptCode: r.dept_code,
      first: r.first_serial, last: r.last_serial, total: r.sheet_count,
    })),
  };
}
// Link printed in a register's QR code (only when the trust has QR booking-out on).
function bookingUrl(token) { return new URL('book.html', location.href).href.split('#')[0] + '#' + token; }
function hncPadData(row, session) {
  const qr = session && session.trust && session.trust.qrBooking && row.qr_token;
  return { deptCode: row.dept_code, serials: (row.details && row.details.serials) || [], qrUrl: qr ? bookingUrl(row.qr_token) : null };
}
// FP10HNC files: the session log is one PDF for the whole session;
// each pad's register (cover sheet + register pages) is its own PDF.
function hncLogName(session) { return `FP10_Session_Log_${session.rows[0].dept_code}_${dateTag(session.createdAt)}.pdf`; }
function hncPadName(row) { return `FP10_Register_${row.dept_code}_${row.first_serial}-${row.last_serial}.pdf`; }
// Downloads the log, then every register, a moment apart so the browser keeps them all.
async function downloadHncSet(session, logo) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  downloadPdf(buildHncLog(session, logo), hncLogName(session));
  for (const r of session.rows) { await wait(400); downloadPdf(buildHncPad(r, logo, session), hncPadName(r)); }
}
function buildHncLog(session, logo) {
  const pdf = FP10PDF.newDoc();
  FP10PDF.addHncSessionLog(pdf, hncLogData(session), logo, true);
  return pdf;
}
function buildHncPad(row, logo, session) {
  const pdf = FP10PDF.newDoc();
  FP10PDF.addHncRegister(pdf, hncPadData(row, session), logo, true);
  return pdf;
}

// ── FP10SS Stack Counter ────────────────────────────────────────────────────
function buildStack(session, logo) {
  const r = session.rows[0];
  const pdf = FP10PDF.newDoc();
  FP10PDF.addSsBookingSheet(pdf, {
    deptCode: r.dept_code, first: r.first_serial, last: r.last_serial, total: r.sheet_count,
    processedBy: session.processedBy, date: formatDateTimeGB(r.created_at),
  }, logo, true);
  return pdf;
}

// ── FP10SS Pack Down ────────────────────────────────────────────────────────
function packLogData(session) {
  const d = session.rows[0].details || {};
  return {
    date: formatDateGB(session.createdAt),
    processedBy: session.processedBy,
    boxFirst: d.boxFirst, boxLast: d.boxLast, boxSize: d.boxSize, packSize: d.packSize,
    packs: session.rows.map((r) => ({ seq: r.seq, costCentre: r.dept_code, first: r.first_serial, last: r.last_serial, count: r.sheet_count })),
  };
}
function addPackSheets(pdf, session, logo, first) {
  const n = session.rows.length;
  session.rows.forEach((r, i) => FP10PDF.addSsBookingSheet(pdf, {
    title: 'FP10SS Pack', subtitle: `Pack ${r.seq} of ${n}`,
    deptCode: r.dept_code, first: r.first_serial, last: r.last_serial, total: r.sheet_count,
    processedBy: session.processedBy, date: formatDateTimeGB(r.created_at),
  }, logo, first && i === 0));
}
function buildPackAll(session, logo) {
  const pdf = FP10PDF.newDoc();
  FP10PDF.addPackDownLog(pdf, packLogData(session), logo, true);
  addPackSheets(pdf, session, logo, false);
  return pdf;
}
function buildPackLog(session, logo) {
  const pdf = FP10PDF.newDoc();
  FP10PDF.addPackDownLog(pdf, packLogData(session), logo, true);
  return pdf;
}
function buildPackSheets(session, logo) {
  const pdf = FP10PDF.newDoc();
  addPackSheets(pdf, session, logo, true);
  return pdf;
}

// Downloads everything for a saved session (FP10HNC: log + one PDF per register).
async function downloadSavedSession(sessionId) {
  const session = await loadSession(sessionId);
  const logo = await trustLogo(session);
  const code = session.rows[0].dept_code;
  const tag = dateTag(session.createdAt);
  if (session.tool === 'hnc') await downloadHncSet(session, logo);
  else if (session.tool === 'ss_stack') downloadPdf(buildStack(session, logo), `FP10SS_Stack_${code}_${session.rows[0].first_serial}-${session.rows[0].last_serial}.pdf`);
  else downloadPdf(buildPackAll(session, logo), `FP10SS_PackDown_${tag}.pdf`);
}
