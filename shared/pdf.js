// FP10 Manager 4 by ED&G™ — PDF sheets
// Every sheet is A4 landscape. Each add* function adds pages to an existing
// jsPDF document so that a whole session can be printed as one file.

(function (root) {
  const RED = [255, 0, 0];
  const BLUE = [46, 94, 158];
  const GREY = [90, 98, 120];
  const BLACK = [0, 0, 0];
  const HEAD_FILL = [230, 243, 247];
  const GRID = { lineColor: [0, 0, 0], lineWidth: 0.3 };
  const PLACEHOLDER = { textColor: [150, 150, 150], fontStyle: 'italic' };

  function newDoc() {
    const { jsPDF } = root.jspdf;
    return new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  }

  // Draws the trust logo inside a box, keeping its proportions.
  function drawLogo(pdf, logo, x, y, maxW, maxH) {
    if (!logo || !logo.dataUrl) return;
    const ratio = logo.width && logo.height ? logo.width / logo.height : maxW / maxH;
    let w = maxW, h = w / ratio;
    if (h > maxH) { h = maxH; w = h * ratio; }
    try { pdf.addImage(logo.dataUrl, logo.type || 'PNG', x, y, w, h); } catch (e) { /* unreadable image: leave blank */ }
  }

  // Draws a QR code as vector squares (sharp at any print size), with a white
  // quiet zone. Needs the qrcode-generator script on the page.
  function drawQr(pdf, value, x, y, size) {
    if (!value || typeof root.qrcode !== 'function') return;
    const qr = root.qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const quiet = 2, cell = size / (n + quiet * 2);
    pdf.setFillColor(255, 255, 255);
    pdf.rect(x, y, size, size, 'F');
    pdf.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) pdf.rect(x + (c + quiet) * cell, y + (r + quiet) * cell, cell + 0.02, cell + 0.02, 'F');
      }
    }
  }

  function startPage(pdf, isFirst) { if (!isFirst) pdf.addPage(); }

  function text(pdf, str, x, y, { size = 10, color = BLACK, bold = false, italic = false, align = 'left', angle } = {}) {
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    pdf.setFont('helvetica', bold ? (italic ? 'bolditalic' : 'bold') : (italic ? 'italic' : 'normal'));
    const opts = { align };
    if (angle !== undefined) opts.angle = angle;
    pdf.text(str, x, y, opts);
  }

  // ── FP10HNC: cover sheet + register pages for one pad ─────────────────────
  // reg: { deptCode, serials: [11-digit strings], qrUrl? } — qrUrl is printed
  // as a QR code when the trust has QR booking-out switched on.
  function addHncRegister(pdf, reg, logo, isFirst) {
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const serials = reg.serials || [];
    const range = `${serials[0]} - ${serials[serials.length - 1]}`;

    // Cover sheet
    startPage(pdf, isFirst);
    drawLogo(pdf, logo, 15, 15, 72, 20);
    if (reg.qrUrl) {
      drawQr(pdf, reg.qrUrl, pageWidth - 15 - 34, 10, 34);
      text(pdf, 'Scan to book out', pageWidth - 15 - 17, 48, { size: 8, color: GREY, align: 'center' });
    }
    text(pdf, 'FP10 Register (Controlled Stationery)', pageWidth / 2, 50, { size: 20, color: RED, bold: true, align: 'center' });
    text(pdf, 'Date of issue: ___________________________', pageWidth / 2, 65, { size: 12, align: 'center' });
    pdf.autoTable({
      startY: 80,
      head: [['Staff member', 'Print name', 'Signature']],
      body: [['Issued by (Pharmacy)', '', ''], ['Received by (Registered professional)', '', '']],
      margin: { left: 50, right: 50 },
      theme: 'grid',
      styles: { fontSize: 11, cellPadding: 8, halign: 'left', valign: 'middle', ...GRID },
      headStyles: { fillColor: HEAD_FILL, textColor: BLACK, fontStyle: 'bold', halign: 'center', ...GRID },
      columnStyles: { 0: { cellWidth: 97, textColor: [70, 70, 70] }, 1: { cellWidth: 50 }, 2: { cellWidth: 50 } },
    });
    const y = pdf.lastAutoTable.finalY + 15;
    text(pdf, `FP10 serial number range: ${range}`, pageWidth / 2, y, { size: 11, align: 'center' });
    text(pdf, `Speciality / Department code: ${reg.deptCode}`, pageWidth / 2, y + 8, { size: 11, align: 'center' });

    // Register pages: 17 rows a page, evened out so the last page isn't
    // left with only a few rows.
    const MAX_ROWS = 17;
    const total = serials.length;
    let rowsPerPage = MAX_ROWS;
    if (total <= MAX_ROWS) rowsPerPage = total;
    else {
      const remainder = total % MAX_ROWS;
      if (remainder > 0 && remainder < 8) rowsPerPage = Math.ceil(total / Math.ceil(total / MAX_ROWS));
    }
    const totalPages = Math.max(1, Math.ceil(total / rowsPerPage));

    for (let page = 0; page < totalPages; page++) {
      pdf.addPage();
      drawLogo(pdf, logo, 10, 10, 60, 16);
      if (reg.qrUrl) drawQr(pdf, reg.qrUrl, pageWidth - 8 - 22, 6, 22);
      text(pdf, 'The completed register must be returned to pharmacy before issuing further FP10s', pageWidth / 2, 30, { size: 9, color: RED, bold: true, align: 'center' });
      text(pdf, `Speciality/Trust code: ${reg.deptCode}`, 10, 37, { size: 9, bold: true });
      const slice = serials.slice(page * rowsPerPage, Math.min((page + 1) * rowsPerPage, total));
      pdf.autoTable({
        startY: 42,
        head: [['Date of issue', 'FP10 serial number', 'Patient name', 'Patient ID', 'Medication(s) issued', 'Prescriber (Name and Registration Number)', 'Signature']],
        body: slice.map((s) => ['', s, '', '', '', '', '']),
        margin: { left: 8, right: 8, bottom: 12 },
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2.5, halign: 'center', valign: 'middle', overflow: 'linebreak', minCellHeight: 8.5, ...GRID },
        headStyles: { fillColor: HEAD_FILL, textColor: BLACK, fontStyle: 'bold', fontSize: 8, ...GRID },
        columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 32, textColor: [70, 70, 70] }, 2: { cellWidth: 50 }, 3: { cellWidth: 28 }, 4: { cellWidth: 65 }, 5: { cellWidth: 42 }, 6: { cellWidth: 36 } },
      });
      text(pdf, `FP10 serial number range: ${range}`, pageWidth / 2, pageHeight - 5, { size: 8, align: 'center' });
      text(pdf, `Serial Range: ${range} | ${reg.deptCode} | Page ${page + 1} of ${totalPages}`, 5, pageHeight / 2 + 40, { size: 8, color: GREY, angle: 90 });
    }
  }

  function logHeader(pdf, logo, title, lines, isFirst) {
    const pageWidth = pdf.internal.pageSize.getWidth();
    startPage(pdf, isFirst);
    drawLogo(pdf, logo, 10, 10, 60, 16);
    text(pdf, title, pageWidth / 2, 35, { size: 16, color: BLUE, bold: true, align: 'center' });
    lines.forEach((l, i) => text(pdf, l, 10, 50 + i * 7, { size: 10 }));
    return 50 + lines.length * 7;
  }

  function continuedHeader(pdf, logo, title) {
    return (data) => {
      if (data.pageNumber > 1) {
        drawLogo(pdf, logo, 10, 8, 48, 13);
        text(pdf, `${title} (continued)`, pdf.internal.pageSize.getWidth() / 2, 18, { size: 11, color: BLUE, bold: true, align: 'center' });
      }
    };
  }

  // Builds a 3-sub-row block per item for the session logs. `lead` cells span
  // the three rows; the order of sign-off and blank columns follows `cols`.
  function blockRows(items, lead, cols) {
    const body = [];
    items.forEach((it) => {
      const r1 = lead(it).map((c) => ({ content: c, rowSpan: 3 }));
      const r2 = [], r3 = [];
      cols.forEach((c) => {
        if (c === 'sign') {
          r1.push({ content: 'Name & Reg', styles: PLACEHOLDER });
          r2.push({ content: 'Signature', styles: PLACEHOLDER });
          r3.push({ content: 'Date', styles: PLACEHOLDER });
        } else {
          r1.push({ content: '', rowSpan: 3 });
        }
      });
      body.push(r1, r2, r3);
    });
    return body;
  }

  // ── FP10HNC: session log (Pharmacy copy) ──────────────────────────────────
  // s: { date, processedBy, registers: [{ seq, createdDate, deptCode, first, last, total }] }
  function addHncSessionLog(pdf, s, logo, isFirst) {
    const title = 'FP10 Register Session Log - Pharmacy Copy';
    const y = logHeader(pdf, logo, title, [
      `Session Date: ${s.date}`,
      `Generated By: ${s.processedBy}`,
      `Total Registers: ${s.registers.length}`,
    ], isFirst);
    pdf.autoTable({
      startY: y,
      head: [['Register', 'Date\nCreated', 'Dept. Code', 'First Serial', 'Last Serial', 'Total', 'Checked by', 'Received by', 'Quantity\nReturned', 'Returned by', 'Received into\npharm by']],
      body: blockRows(s.registers, (r) => [r.seq, r.createdDate, r.deptCode, r.first, r.last, r.total], ['sign', 'sign', 'blank', 'sign', 'sign']),
      margin: { top: 30, left: 10, right: 10, bottom: 12 },
      rowPageBreak: 'avoid',
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, halign: 'left', valign: 'middle', overflow: 'linebreak', minCellHeight: 9, ...GRID },
      headStyles: { fillColor: HEAD_FILL, textColor: BLACK, fontStyle: 'bold', halign: 'center', valign: 'middle', minCellHeight: 10, ...GRID },
      columnStyles: { 0: { cellWidth: 21, halign: 'center', cellPadding: 2 }, 1: { cellWidth: 23, halign: 'center', cellPadding: 2 }, 2: { cellWidth: 18, halign: 'center', cellPadding: 2 }, 3: { cellWidth: 25, halign: 'center' }, 4: { cellWidth: 25, halign: 'center' }, 5: { cellWidth: 18, halign: 'center' }, 6: { cellWidth: 30 }, 7: { cellWidth: 30 }, 8: { cellWidth: 22 }, 9: { cellWidth: 30 }, 10: { cellWidth: 35 } },
      didDrawPage: continuedHeader(pdf, logo, title),
    });
  }

  // ── FP10SS: booking-out sheet, Pharmacy copy and Ward copy side by side ───
  // b: { title, deptCode, first, last, total, processedBy, date, subtitle }
  function addSsBookingSheet(pdf, b, logo, isFirst) {
    startPage(pdf, isFirst);
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const half = pageWidth / 2;

    ['Pharmacy Copy', 'Ward Copy'].forEach((copy, i) => {
      const x0 = i * half;
      const left = x0 + 10;
      const right = x0 + half - 10;
      const width = right - left;
      drawLogo(pdf, logo, left, 10, 50, 14);
      text(pdf, copy, right, 16, { size: 10, color: BLUE, bold: true, align: 'right' });
      text(pdf, b.title || 'FP10SS Log', x0 + half / 2, 34, { size: 16, color: BLUE, bold: true, align: 'center' });
      if (b.subtitle) text(pdf, b.subtitle, x0 + half / 2, 40, { size: 10, bold: true, align: 'center' });

      pdf.autoTable({
        startY: 45,
        body: [
          ['Date generated', b.date],
          ['Dept / FP10 code', b.deptCode],
          ['First serial', b.first],
          ['Last serial', b.last],
          ['Total FP10SS forms', String(b.total)],
          ['Processed by', b.processedBy],
        ],
        margin: { left, right: pageWidth - right },
        tableWidth: width,
        theme: 'grid',
        styles: { fontSize: 9, cellPadding: 2.6, valign: 'middle', ...GRID },
        columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold', fillColor: [247, 249, 252] }, 1: { cellWidth: width - 42 } },
      });

      pdf.autoTable({
        startY: pdf.lastAutoTable.finalY + 4,
        head: [['', 'Name', 'Reg number', 'Signature', 'Date']],
        body: ['Checked by', 'Supplied by', 'Received by', 'Returned by'].map((r) => [r, '', '', '', '']),
        margin: { left, right: pageWidth - right },
        tableWidth: width,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2.5, valign: 'middle', minCellHeight: 11, ...GRID },
        headStyles: { fillColor: HEAD_FILL, textColor: BLACK, fontStyle: 'bold', halign: 'center', ...GRID },
        columnStyles: { 0: { cellWidth: 26, fontStyle: 'bold', fillColor: [247, 249, 252] }, 1: { cellWidth: 31 }, 2: { cellWidth: 22 }, 3: { cellWidth: 29 }, 4: { cellWidth: width - 108 } },
      });
      pdf.autoTable({
        startY: pdf.lastAutoTable.finalY + 3,
        body: [['Quantity returned', '', 'Date returned', '']],
        margin: { left, right: pageWidth - right },
        tableWidth: width,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2.5, valign: 'middle', minCellHeight: 11, ...GRID },
        columnStyles: { 0: { cellWidth: 30, fontStyle: 'bold', fillColor: [247, 249, 252] }, 1: { cellWidth: width / 2 - 30 }, 2: { cellWidth: 26, fontStyle: 'bold', fillColor: [247, 249, 252] }, 3: { cellWidth: width / 2 - 26 } },
      });
      text(pdf, 'Must be retained for 2 years from date of receipt', x0 + half / 2, pdf.lastAutoTable.finalY + 9, { size: 10, color: [192, 0, 60], bold: true, align: 'center' });
    });

    pdf.setDrawColor(150);
    pdf.setLineDashPattern([2, 2], 0);
    pdf.line(half, 8, half, pageHeight - 8);
    pdf.setLineDashPattern([], 0);
  }

  // ── FP10SS Pack Down: session log (Pharmacy copy) ─────────────────────────
  // s: { date, processedBy, boxFirst, boxLast, boxSize, packSize, packs: [{ seq, costCentre, first, last, count }] }
  function addPackDownLog(pdf, s, logo, isFirst) {
    const title = 'FP10SS Pack Down Session Log - Pharmacy Copy';
    const y = logHeader(pdf, logo, title, [
      `Session Date: ${s.date}`,
      `Generated By: ${s.processedBy}`,
      `Box: ${s.boxFirst} - ${s.boxLast} (${s.boxSize} sheets) split into ${s.packs.length} packs of ${s.packSize}`,
    ], isFirst);
    pdf.autoTable({
      startY: y,
      head: [['Pack', 'Cost Centre', 'First Serial', 'Last Serial', 'Sheets', 'Checked by', 'Received by', 'Quantity\nReturned', 'Returned by', 'Received into\npharm by']],
      body: blockRows(s.packs, (p) => [p.seq, p.costCentre, p.first, p.last, p.count], ['sign', 'sign', 'blank', 'sign', 'sign']),
      margin: { top: 30, left: 10, right: 10, bottom: 14 },
      rowPageBreak: 'avoid',
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, halign: 'left', valign: 'middle', overflow: 'linebreak', minCellHeight: 9, ...GRID },
      headStyles: { fillColor: HEAD_FILL, textColor: BLACK, fontStyle: 'bold', halign: 'center', valign: 'middle', minCellHeight: 10, ...GRID },
      columnStyles: { 0: { cellWidth: 16, halign: 'center' }, 1: { cellWidth: 28, halign: 'center' }, 2: { cellWidth: 28, halign: 'center' }, 3: { cellWidth: 28, halign: 'center' }, 4: { cellWidth: 18, halign: 'center' }, 5: { cellWidth: 33 }, 6: { cellWidth: 33 }, 7: { cellWidth: 22 }, 8: { cellWidth: 33 }, 9: { cellWidth: 38 } },
      didDrawPage: continuedHeader(pdf, logo, title),
    });
  }

  root.FP10PDF = { newDoc, addHncRegister, addHncSessionLog, addSsBookingSheet, addPackDownLog };
})(typeof window !== 'undefined' ? window : globalThis);
