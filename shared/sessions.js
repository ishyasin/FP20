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
function hncPadData(row) {
  return { deptCode: row.dept_code, serials: (row.details && row.details.serials) || [] };
}
function buildHncAll(session, logo) {
  const pdf = FP10PDF.newDoc();
  FP10PDF.addHncSessionLog(pdf, hncLogData(session), logo, true);
  session.rows.forEach((r) => FP10PDF.addHncRegister(pdf, hncPadData(r), logo, false));
  return pdf;
}
function buildHncLog(session, logo) {
  const pdf = FP10PDF.newDoc();
  FP10PDF.addHncSessionLog(pdf, hncLogData(session), logo, true);
  return pdf;
}
function buildHncPad(row, logo) {
  const pdf = FP10PDF.newDoc();
  FP10PDF.addHncRegister(pdf, hncPadData(row), logo, true);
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

// Downloads everything for a saved session as one PDF.
async function downloadSavedSession(sessionId) {
  const session = await loadSession(sessionId);
  const logo = await trustLogo(session);
  const code = session.rows[0].dept_code;
  const tag = dateTag(session.createdAt);
  if (session.tool === 'hnc') downloadPdf(buildHncAll(session, logo), `FP10HNC_Session_${code}_${tag}.pdf`);
  else if (session.tool === 'ss_stack') downloadPdf(buildStack(session, logo), `FP10SS_Stack_${code}_${session.rows[0].first_serial}-${session.rows[0].last_serial}.pdf`);
  else downloadPdf(buildPackAll(session, logo), `FP10SS_PackDown_${tag}.pdf`);
}
