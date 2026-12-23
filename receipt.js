/* ---------- import a dm or Rossmann receipt (PDF or pasted text) into a shipment ---------- */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const BRANDS = ['Balea PROFESSIONAL', 'Balea MEN', 'Balea med', 'Balea', 'alverde NATURKOSMETIK', 'alverde', 'Denkmit', 'CATRICE', 'essence', 'ebelin', 'Mivolis', 'Dontodent', 'LANGHAARMÄDCHEN', 'Sundance', 'SEINZ', 'S-quitofree', 'babylove', 'Jessa', 'profissimo', 'trend !t up', 'Maybelline', 'L\'Oréal Paris', 'NIVEA', 'Garnier', 'CeraVe', 'The Ordinary', 'Mixa', 'Neutrogena', 'Eucerin', 'La Roche-Posay', 'Bebe', 'Isana', 'Dove', 'Schwarzkopf', 'Gliss', 'Syoss', 'Guhl', 'Lavera', 'Weleda', 'Sebamed', 'Kneipp', 'Tetesept', 'Doppelherz', 'Abtei',
  'Rival de Loop', 'Rival loves me', 'alterra', 'babydream', 'Domol', 'altapharma', 'Sunozon', 'Prokudent', 'enerBiO', 'Jean&Len'];
const RX = { items: [], meta: {}, warn: [], o: {} };
const deNum = s => parseFloat(String(s).replace(/\./g, '').replace(',', '.')) || 0;

function guessCategory(t) {
  t = t.toLowerCase();
  if (/mivolis|vitamin|tablett|kapsel|brause|kollagen|omega|zink|calcium|magnesium|biotin|salbe|kopfschmerz|fett ?blocker|fettstoffwechsel/.test(t)) return 'Health & vitamins';
  if (/haar|shampoo|conditioner|leichtkämm|kopfhaut|keratin|plex|hitzeschutz|styling/.test(t)) return 'Hair care';
  if (/mascara|make-up|makeup|lippen|lipstick|\blip|eyeliner|nagel|puder|concealer|catrice|essence|rouge|lidschatten|blush|brow|lash|kajal|highlighter|bronzer/.test(t)) return 'Make-up';
  if (/parfum|parfüm|eau de|duft/.test(t) && !/raum/.test(t)) return 'Fragrance';
  if (/baby|windel|kinder/.test(t)) return 'Baby';
  if (/gesicht|serum|tagescreme|nachtcreme|bb creme|toner|augen|maske|peel-off|aufheller|q10|hyaluron|niacinamid|retinol|lsf|ceramid|cica|niac|panthenol|pflegecreme|waschgel|reinigung|mizellen/.test(t)) return 'Skin care';
  if (/deo|antitranspirant|dusch|körper|fuß|fuss|hand|bodylotion|pflegemilch|pflegeöl|massage|peeling|hornhaut|urea/.test(t)) return 'Body care';
  return 'Other';
}
function splitBrand(lines) {
  if (lines.length >= 2) return [lines[0], lines.slice(1).join(' ')];
  const s = lines[0] || '';
  const b = BRANDS.find(b => s.toLowerCase().startsWith(b.toLowerCase() + ' '));
  return b ? [s.slice(0, b.length), s.slice(b.length).trim()] : ['', s];
}

/* store eBon: "Product name  6,95 1" (price is the line total, last digit is the VAT code);
   an optional line before it like "2 x 3,45" gives quantity and unit price */
function bonBrand(s) {
  const b = BRANDS.find(b => s.toLowerCase().startsWith(b.toLowerCase()));
  if (b) return [s.slice(0, b.length), s.slice(b.length).trim()];
  const i = s.indexOf(' ');
  return i > 0 ? [s.slice(0, i), s.slice(i + 1)] : ['', s];
}
function parseBon(text) {
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  const meta = {}, items = [], warn = [];
  const d = text.match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/) || text.match(/Datum:?\s*(\d{2})\.(\d{2})\.(\d{4})/);
  if (d) { meta.date = `${d[3]}-${d[2]}-${d[1]}`; meta.invoice = `eBon ${meta.date}${d[4] ? ' ' + d[4] + ':' + d[5] : ''}`; }
  const sum = text.match(/SUMME\s+EUR\s+([\d.]+,\d{2})/); if (sum) meta.sum = deNum(sum[1]);
  const paid = text.match(/Zu zahlender Betrag\s+EUR\s+([\d.]+,\d{2})/); meta.paid = paid ? deNum(paid[1]) : meta.sum;
  meta.method = /\bBAR\b|Bargeld|Gegeben/i.test(text) && !/MasterCard|VISA|girocard|Maestro|EC-Karte/i.test(text) ? 'Cash' : /PayPal/i.test(text) ? 'PayPal' : 'Card';
  meta.online = false;
  const end = lines.findIndex(l => /^SUMME\b/.test(l));
  let pending = null, discount = 0;
  for (let l of lines.slice(0, end < 0 ? lines.length : end)) {
    const q = l.match(/^(\d+)\s*(?:Stk\.?\s*)?[xX×]\s*(\d+,\d{2})$/);
    if (q) { pending = { qty: +q[1], unit: deNum(q[2]) }; continue; }
    /* newer eBons put quantity and unit price on the product's own line: "2x 0,85 Mivolis MultivitamineK 1,70 2" */
    const qi = l.match(/^(\d+)\s*(?:Stk\.?\s*)?[xX×]\s*(\d+,\d{2})\s+(.+\s-?[\d.]*\d,\d{2}\s+(?:[A-Z]?\d|[A-Z]))$/);
    if (qi) { pending = { qty: +qi[1], unit: deNum(qi[2]) }; l = qi[3]; }
    const m = l.match(/^(.+?)\s+(-?[\d.]*\d,\d{2})\s+(?:[A-Z]?\d|[A-Z])$/);
    if (!m) continue;
    const total = deNum(m[2].replace('-', ''));
    if (m[2].startsWith('-')) { discount += total; pending = null; continue; }
    let qty = 1, unit = total;
    if (pending && Math.abs(pending.qty * pending.unit - total) < 0.015) { qty = pending.qty; unit = pending.unit; }
    pending = null;
    const [brand, product] = bonBrand(m[1].replace(/\s+/g, ' '));
    items.push({ on: true, brand, product: product || brand, qty, unit, total, netG: parseWeightG(m[1]), category: guessCategory(brand + ' ' + product) });
  }
  const parsed = items.reduce((a, x) => a + x.total, 0);
  if (meta.sum && Math.abs(parsed - meta.sum) > 0.02) {
    if (discount && Math.abs(parsed - discount - meta.sum) < 0.02) meta.sum = parsed;
    else warn.push(`Lines found add up to ${fEUR(parsed)}, but the receipt says ${fEUR(meta.sum)}. Some lines may be missing.`);
  }
  return { items, meta, warn };
}

function parseReceipt(raw, fileName) {
  const t = String(raw).replace(/\r/g, '');
  /* dm online invoices also say "Zwischensumme" and use €, so they are told apart first by their own fields */
  const dmInvoice = /Rechnungsnummer|Artikelbezeichnung|Bestellnummer|dm-drogerie markt/i.test(t);
  if (/SUMME\s+EUR/.test(t) && !dmInvoice) return parseBon(t.replace(/[ \t ]+/g, ' '));
  if (!dmInvoice && (/ROSSMANN/i.test(fileName || '') || /ROSSMANN/i.test(t))) return parseRossmann(t, fileName);
  return parseInvoice(raw);
}

/* Rossmann eBon: "2X 3600551068749 MIXA CICA REPAIR €7,95 €15,90 A" or "4059729381033 BLUSH €2,95 A"
   (quantity, barcode, name, unit price when more than one, line total, VAT group). Coupons come after
   "Zwischensumme" and lower "Summe". The date is in the file name: ROSSMANN-Bon-2026-11-04-T180349-… */
const SPACES = /[\s\u00A0\u2000-\u200B\u202F\uFE0E\uFE0F]+/g;
const titleCase = s => s.toLowerCase().replace(/(^|[\s.\-\/&])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
function rossBrand(s) {
  const b = BRANDS.find(b => s.toLowerCase() === b.toLowerCase() || s.toLowerCase().startsWith(b.toLowerCase() + ' '));
  return b ? [b, titleCase(s.slice(b.length).trim())] : ['', titleCase(s)];
}
function parseRossmann(text, fileName) {
  const lines = text.split('\n').map(s => s.replace(SPACES, ' ').trim()).filter(Boolean), all = lines.join('\n');
  const meta = { store: 'Rossmann', online: false }, items = [], warn = [];
  const f = String(fileName || '').match(/(\d{4})-(\d{2})-(\d{2})-T(\d{2})(\d{2})/), d = all.match(/(\d{2})\.(\d{2})\.(\d{4})(?: (\d{2}):(\d{2}))?/);
  if (f) { meta.date = `${f[1]}-${f[2]}-${f[3]}`; meta.time = f[4] + ':' + f[5]; }
  else if (d) { meta.date = `${d[3]}-${d[2]}-${d[1]}`; if (d[4]) meta.time = d[4] + ':' + d[5]; }
  if (meta.date) meta.invoice = `Rossmann eBon ${meta.date}${meta.time ? ' ' + meta.time : ''}`;
  const sub = all.match(/Zwischensumme:? ?€ ?([\d.]+,\d{2})/), sum = all.match(/(?:^|\n)Summe:? ?€ ?([\d.]+,\d{2})/);
  meta.sum = sub ? deNum(sub[1]) : sum ? deNum(sum[1]) : 0; meta.paid = sum ? deNum(sum[1]) : meta.sum;
  meta.method = /(?:^|\n)Bar\b/.test(all) && !/girocard|Kreditkarte|Mastercard|VISA|Maestro|EC-Karte/i.test(all) ? 'Cash' : /PayPal/i.test(all) ? 'PayPal' : 'Card';
  const end = lines.findIndex(l => /^(Zwischensumme|Summe)\b/.test(l));
  const P = '(-? ?€ ?-?[\\d.]*\\d,\\d{2})';
  /* the tax mark can follow the price with a "*" ("€2,99*A"), and the PDF text can run several products (and the
     dashed rule) into one line: cut after every price + tax mark, so each product is its own line */
  const body = lines.slice(0, end < 0 ? lines.length : end).join('\n').replace(/-{5,}/g, '\n')
    .replace(/(\d,\d{2}) ?\*? ?([A-Z])(?= |$)/gm, '$1 $2\n').split('\n').map(s => s.trim()).filter(Boolean);
  const re = new RegExp(`^(?:(\\d+) ?[xX] )?(?:(\\d{8}|\\d{12,14}) )?(.+?) (?:${P} )?${P}(?: ?\\*? ?[A-Z])?$`);
  let discount = 0;
  for (const l of body) {
    const m = l.match(re); if (!m) continue;
    const total = deNum(m[5].replace(/[-€ ]/g, ''));
    if (m[5].includes('-')) { discount += total; continue; }
    const qty = +m[1] || 1, unit = m[4] ? deNum(m[4].replace(/[-€ ]/g, '')) : total / qty;
    const code = m[2] ? normEan(m[2]) : '', ean = code && eanOK(code) ? code : '';
    const same = ean && items.find(x => x.ean === ean && Math.abs(x.unit - unit) < 0.005);
    if (same) { same.qty += qty; same.total += total; continue; }
    const [brand, product] = rossBrand(m[3]);
    items.push({ on: true, brand, product: product || brand, qty, unit, total, ean, netG: parseWeightG(m[3]), category: guessCategory(brand + ' ' + m[3]) });
  }
  const parsed = items.reduce((a, x) => a + x.total, 0);
  if (meta.sum && Math.abs(parsed - meta.sum) > 0.02) {
    if (discount && Math.abs(parsed - discount - meta.sum) < 0.02) meta.sum = parsed;
    else warn.push(`Lines found add up to ${fEUR(parsed)}, but the receipt says ${fEUR(meta.sum)}. Some lines may be missing.`);
  }
  if (!meta.date) warn.push('The receipt date wasn’t found. Check “Date bought”.');
  return { items, meta, warn };
}
function parseInvoice(raw) {
  const text = String(raw).replace(/\r/g, '').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n');
  const meta = {};
  const d = text.match(/Rechnungsdatum:?\s*(\d{2})\.(\d{2})\.(\d{4})/) || text.match(/Auftragsdatum:?\s*(\d{2})\.(\d{2})\.(\d{4})/) || text.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  if (d) meta.date = `${d[3]}-${d[2]}-${d[1]}`;
  const inv = text.match(/Rechnungsnummer:?\s*([A-Z0-9-]+)/); if (inv) meta.invoice = inv[1];
  const ord = text.match(/Bestellnummer:?\s*(\d+)/); if (ord) meta.order = ord[1];
  const sum = text.match(/Summe Artikel\s*([\d.]+,\d{2})\s*€/); if (sum) meta.sum = deNum(sum[1]);
  const paid = text.match(/Zahlungsbetrag\s*([\d.]+,\d{2})\s*€/) || text.match(/Rechnungsbetrag[^\d]*([\d.]+,\d{2})\s*€/); if (paid) meta.paid = deNum(paid[1]);
  meta.method = /PayPal/i.test(text) ? 'PayPal' : /Kreditkarte|Karte|EC-?Karte|girocard/i.test(text) ? 'Card' : /bar\b|Bargeld/i.test(text) ? 'Cash' : 'Card';
  meta.online = !!ord || /dm\.de/i.test(text);

  const re = /(\d{1,3},\d{2}) ?€\s*(?:\((\d)\))?\s*(?:\([§#]\)\s*)*(?:[\d.]+,\d{2} ?€ je [\d,]+ ?[A-Za-zÄÖÜäöü]+\.?\s*)?(\d{1,3})\s+([\d.]{1,6},\d{2}) ?€/g;
  const items = [], warn = [];
  let m, last = 0, zero = 0, odd = 0;
  while ((m = re.exec(text))) {
    const unit = deNum(m[1]), qty = parseInt(m[3], 10), total = deNum(m[4]);
    let chunk = text.slice(last, m.index);
    last = re.lastIndex;
    if (Math.abs(unit * qty - total) > 0.015) { odd++; continue; }
    if (chunk.includes('Gesamtpreis')) chunk = chunk.slice(chunk.lastIndexOf('Gesamtpreis') + 'Gesamtpreis'.length);
    const lines = chunk.split('\n').map(s => s.replace(/\([§#]\)/g, '').trim()).filter(s => s && !/^Artikelbezeichnung|^Einzelpreis|^Menge$/.test(s));
    if (!lines.length) { odd++; continue; }
    if (qty === 0) { zero++; continue; }
    const [brand, product] = splitBrand(lines.slice(-2));
    items.push({ on: true, brand, product: product || brand, qty, unit, total, netG: parseWeightG(lines.join(' ')) || parseWeightG(product), category: guessCategory(brand + ' ' + product) });
  }
  const parsed = items.reduce((a, x) => a + x.total, 0);
  if (zero) warn.push(`${zero} line${zero > 1 ? 's' : ''} with quantity 0 (not delivered) skipped.`);
  if (odd) warn.push(`${odd} line${odd > 1 ? 's' : ''} could not be read reliably. Compare with the receipt.`);
  if (meta.sum && Math.abs(parsed - meta.sum) > 0.02) warn.push(`Lines found add up to ${fEUR(parsed)}, but the receipt says ${fEUR(meta.sum)}. Some lines may be missing.`);
  return { items, meta, warn };
}

async function pdfToText(file) {
  const pdfjs = await import(PDFJS + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    let lastY = null;
    tc.items.forEach(it => {
      if (typeof it.str !== 'string') return;
      const y = it.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > 2 && !out.endsWith('\n')) out += '\n';
      else if (out && !/[\s]$/.test(out) && it.str && !it.str.startsWith(' ')) out += ' ';
      out += it.str; if (it.hasEOL) out += '\n';
      lastY = y;
    });
    out += '\n';
  }
  return out;
}

/* ---------- dialog ---------- */
function rdlg() {
  let d = $('#rdlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'rdlg'; d.innerHTML = '<div id="rbody" tabindex="-1" autofocus></div>'; document.body.appendChild(d); }
  return d;
}
function openReceipt(shipmentId) {
  RX.items = []; RX.meta = {}; RX.warn = []; RX.err = ''; RX.busy = false;
  RX.o = { shipmentId: shipmentId || '', paidBy: 'me', method: 'Card', date: today(), receipt: '', place: 'dm.de', store: 'dm', spread: true };
  const d = rdlg(); drawReceipt(); if (!d.open) d.showModal();
}
function factor() {
  const m = RX.meta;
  return RX.o.spread && m.sum && m.paid && m.paid < m.sum ? m.paid / m.sum : 1;
}
function rTotals() {
  const f = factor(), on = RX.items.filter(x => x.on);
  return { lines: on.length, units: on.reduce((a, x) => a + num(x.qty), 0), total: on.reduce((a, x) => a + num(x.qty) * num(x.unit) * f, 0) };
}
/* how far the lines (at receipt prices, ticked or not) are from the receipt's total: shown while it doesn't match,
   so products the reader missed can be added by hand until it does */
const GAPW = /^Lines found add up to /;
function rxGap() {
  const m = RX.meta; if (!m.sum || !RX.gapOn) return '';
  const lines = RX.items.reduce((a, x) => a + num(x.qty) * num(x.unit), 0), d = Math.round((m.sum - lines) * 100) / 100;
  if (Math.abs(d) <= 0.02) return `<span class="pill ok">✓ Lines match the receipt total of ${fEUR(m.sum)}</span>`;
  return d > 0 ? `Lines add up to <b>${fEUR(lines)}</b>, the receipt says <b>${fEUR(m.sum)}</b>: <b>${fEUR(d)}</b> still missing. Add the missing products below.`
    : `Lines add up to <b>${fEUR(lines)}</b>, <b>${fEUR(-d)}</b> more than the receipt total of <b>${fEUR(m.sum)}</b>. Check the prices and quantities.`;
}
function rxGapNow() { const g = $('#rx_gap'); if (g) { g.innerHTML = rxGap(); g.hidden = !g.innerHTML; } }
function addMissing() {
  const m = RX.meta, d = m.sum ? Math.round((m.sum - RX.items.reduce((a, x) => a + num(x.qty) * num(x.unit), 0)) * 100) / 100 : 0;
  RX.items.push({ on: true, manual: true, brand: '', product: '', qty: 1, unit: d > 0.02 ? d : '', total: 0, netG: '', category: 'Skin care' });
  drawReceipt();
  const i = RX.items.length - 1, el = document.querySelector(`[data-ri="${i}"][data-rk="brand"]`);
  if (el) { el.scrollIntoView({ block: 'nearest' }); el.focus(); }
}
function drawReceipt() {
  const o = RX.o, m = RX.meta, f = factor(), t = rTotals();
  const dup = m.invoice && db.purchases.some(p => p.receipt === m.invoice || p.receipt === m.order);
  const sel = (k, opts) => `<select data-ro="${k}">${opts.map(x => Array.isArray(x) ? x : [x, x]).map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(o[k]) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  $('#rbody').innerHTML = `<div class="rhead"><div><h2>Import receipt</h2><p class="lead">Every product line on the receipt becomes a purchase in the chosen box. Check the list, fix anything that looks off, then import.</p></div>
    <button type="button" class="ib" data-rx="close" title="Close">✕</button></div>
    ${!RX.items.length ? `<div class="rdrop">
        <b class="rdrop-t">${RX.busy ? "Reading the receipt…" : "Drag &amp; drop the PDF here"}</b><span class="note">or</span>
        <label class="btn" for="rx_file">Choose PDF receipt</label><input type="file" id="rx_file" accept="application/pdf,.pdf" hidden>
        <p class="note">dm.de online invoices (“Rechnung”) and dm or Rossmann eBons, as PDF. The file stays on your device.</p>
        <details${RX.err ? ' open' : ''}><summary>Or paste the receipt text</summary>
          <p class="note">Open the PDF, press ⌘A (Ctrl+A) then ⌘C (Ctrl+C), and paste here.</p>
          <textarea id="rx_text" rows="7" placeholder="Paste the receipt text…"></textarea>
          <button type="button" class="btn sm" data-rx="paste">Read text</button></details>
        ${RX.err ? `<div class="err">${esc(RX.err)}</div>` : ''}</div>` : `
    <div class="fgrid rx-opts">
      <div class="f"><label>Shipment</label>${sel('shipmentId', shipOpts())}</div>
      <div class="f"><label>Store</label>${sel('store', OPT.store)}</div>
      <div class="f"><label>Date bought</label><input type="date" data-ro="date" value="${esc(o.date)}"></div>
      <div class="f"><label>Paid by</label>${sel('paidBy', PEOPLE.map(p => [p, pname(p)]))}</div>
      <div class="f"><label>Paid with</label>${sel('method', OPT.payDE)}</div>
      <div class="f"><label>Receipt / order no.</label><input data-ro="receipt" value="${esc(o.receipt)}"></div>
      <div class="f"><label>Where</label><input data-ro="place" value="${esc(o.place)}"></div>
      <div class="f"><label>Rate (EGP per €1)</label><input type="number" step="0.01" inputmode="decimal" data-ro="rate" value="${esc(o.rate || "")}" placeholder="${(Math.round(rateOn(o.date) * 100) / 100).toLocaleString("en-US")} · rate of that day"></div>
      ${m.sum && m.paid && m.paid < m.sum ? `<div class="f chk span"><input type="checkbox" id="rx_spread" data-ro="spread"${o.spread ? ' checked' : ''}><label for="rx_spread">Spread the coupon discount of ${fEUR(m.sum - m.paid)} over the products (you paid ${fEUR(m.paid)} instead of ${fEUR(m.sum)})</label></div>` : ''}
    </div>
    ${dup ? `<div class="err">This receipt (${esc(m.invoice)}) looks like it was imported before. Importing again will add the products twice.</div>` : ''}
    ${RX.warn.filter(w => !GAPW.test(w)).map(w => `<div class="info">${esc(w)}</div>`).join('')}
    <div class="info" id="rx_gap"${rxGap() ? '' : ' hidden'}>${rxGap()}</div>
    <div class="tablewrap rx-table"><table class="t"><thead><tr><th><input type="checkbox" data-rx="all"${RX.items.every(x => x.on) ? ' checked' : ''}></th><th>Brand</th><th>Product</th><th>Category</th><th class="num" title="Net content per unit from the receipt; packaging is added when splitting shipping">Content (g/ml)</th><th class="num">Qty</th><th class="num">Per unit${f < 1 ? ' (after coupons)' : ''}</th><th class="num">Total</th></tr></thead><tbody>
    ${RX.items.map((x, i) => `<tr class="${x.on ? '' : 'off'}"><td><input type="checkbox" data-ri="${i}" data-rk="on"${x.on ? ' checked' : ''}></td>
      <td><input class="cell" data-ri="${i}" data-rk="brand" value="${esc(x.brand)}"></td>
      <td><input class="cell wide" data-ri="${i}" data-rk="product" value="${esc(x.product)}">${x.ean ? `<span class="rxcode"><span class="mono notr">${esc(x.ean)}</span>${x.known ? '<span class="pill ok" title="This barcode is already in the ledger; the product name was taken from there">known product</span>' : ''}</span>` : eanFor(x.product.trim(), x.brand.trim()) ? '<span class="pill ok rxean" title="This product was scanned before; the import links its barcode">barcode known</span>' : ''}</td>
      <td><select class="cell" data-ri="${i}" data-rk="category">${OPT.category.map(c => `<option value="${esc(c)}"${c === x.category ? ' selected' : ''}>${c}</option>`).join('')}</select></td>
      <td class="num"><input class="cell n w" type="text" inputmode="decimal" data-num="1" min="0" step="1" data-ri="${i}" data-rk="netG" value="${x.netG || ''}" placeholder="?"></td>
      <td class="num"><input class="cell n" type="text" inputmode="decimal" data-num="1" min="1" step="1" data-ri="${i}" data-rk="qty" value="${x.qty}"></td>
      <td class="num">${x.manual ? `<input class="cell n w" type="text" inputmode="decimal" data-num="1" min="0" step="0.01" data-ri="${i}" data-rk="unit" value="${x.unit === '' ? '' : esc(x.unit)}" placeholder="€ on receipt" title="Price per unit as printed on the receipt (before coupons)">` : fEUR(x.unit * f)}${f < 1 ? `<span class="sub">${x.manual ? 'before coupons' : fEUR(x.unit)}</span>` : ''}</td>
      <td class="num" id="rt_${i}">${fEUR(num(x.qty) * num(x.unit) * f)}${x.manual ? ` <button type="button" class="ib del" data-rx="rm:${i}" title="Remove this line">${TRASH}</button>` : ''}</td></tr>`).join('')}
    </tbody><tfoot><tr><td></td><td colspan="4" id="rx_sum">${t.lines} lines · ${t.units} units</td><td></td><td></td><td class="num" id="rx_tot">${fEUR(t.total)}</td></tr></tfoot></table></div>
    <div class="topact" style="margin-top:8px"><button type="button" class="btn sm" data-rx="add">+ Add a missing product</button></div>
    <div class="mact"><button type="button" class="btn ghost" data-rx="reset">Use another receipt</button><button type="button" class="btn ghost" data-rx="close">Cancel</button>
      <button type="button" class="btn" data-rx="import" id="rx_go">Import ${t.lines} products</button></div>`}`;
}
function loadText(text, fileName) {
  const r = parseReceipt(text, fileName);
  /* a barcode from the receipt that is already in the ledger: use that product's name, so stock and scanning see one product */
  r.items.forEach(x => { const k = x.ean && db.purchases.find(p => p.ean === x.ean); if (k) Object.assign(x, { brand: k.brand || '', product: k.product, category: k.category || x.category, known: true }); });
  /* a weight typed before for the same product (same barcode, or same brand and name) is used again,
     the latest one first; it wins over a weight guessed from the receipt text only when that found none */
  const nk = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const weightOf = x => { const ps = db.purchases.filter(p => num(p.netG) > 0 && ((x.ean && p.ean === x.ean) || (nk(p.product) === nk(x.product) && nk(p.brand) === nk(x.brand))));
    ps.sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))); return ps.length ? num(ps[0].netG) : 0; };
  r.items.forEach(x => { const g = weightOf(x); if (g && (x.known || !num(x.netG))) x.netG = g; });
  if (!r.items.length) { RX.err = 'No product lines were found. Try pasting the receipt text instead. Photos or scans of paper receipts can’t be read; use the eBon PDF from the dm or Rossmann app.'; RX.busy = false; drawReceipt(); return; }
  Object.assign(RX, r, { err: '', busy: false, gapOn: r.warn.some(w => GAPW.test(w)) });
  Object.assign(RX.o, { date: r.meta.date || RX.o.date, receipt: r.meta.invoice || r.meta.order || '', method: r.meta.method || RX.o.method, store: r.meta.store || 'dm', place: r.meta.online ? 'dm.de (online)' : db.settings.cityDE });
  drawReceipt();
}
function doImport() {
  const f = factor(), o = RX.o, on = RX.items.filter(x => x.on && num(x.qty) > 0 && x.product.trim());
  if (!on.length) return toast('Nothing selected to import');
  const noPrice = on.filter(x => x.manual && !(num(x.unit) > 0));
  if (noPrice.length) { const el = document.querySelector(`[data-ri="${RX.items.indexOf(noPrice[0])}"][data-rk="unit"]`); if (el) el.focus(); return toast('Enter the receipt price of the product you added'); }
  /* the same receipt imported again: fill in the prices before coupons on the products already saved
     (earlier imports didn't keep them) instead of adding the products a second time */
  const rno = String(o.receipt || '').trim(), had = rno ? db.purchases.filter(p => String(p.receipt || '').trim() === rno) : [];
  if (had.length && confirm(`Receipt #${rno} is already imported (${had.length} product lines).\n\nFill in the receipt prices before coupons on those products instead of importing it again?`)) return refillPrices(had, on, f);
  let linked = 0;
  on.forEach(x => { const ean = x.ean || eanFor(x.product.trim(), x.brand.trim()); if (ean) linked++;
    db.purchases.push({ id: uid(), date: o.date, store: o.store, place: o.place, product: x.product.trim(), brand: x.brand.trim(), category: x.category,
    qty: num(x.qty), netG: num(x.netG) || '', unitCost: Math.round(x.unit * f * 1000) / 1000, listCost: Math.round(x.unit * 1000) / 1000, paidBy: o.paidBy, method: o.method, shipmentId: o.shipmentId, receipt: o.receipt, ean, rate: num(o.rate) || "",
    notes: f < 1 ? `Receipt price ${fEUR(x.unit)}, coupons spread` : '' }); });
  commit(); rdlg().close();
  toast(`${on.length} products imported${o.shipmentId ? ' into ' + shipName(o.shipmentId) : ''}${linked ? ` · ${linked} with a barcode` : ''}`);
}

document.addEventListener('click', e => {
  const r = e.target.closest('[data-receipt]');
  if (r) { e.preventDefault(); return openReceipt(r.dataset.receipt); }
  const b = e.target.closest('[data-rx]'); if (!b) return;
  const a = b.dataset.rx;
  if (a === 'close') rdlg().close();
  if (a === 'reset') { RX.items = []; RX.err = ''; drawReceipt(); }
  if (a === 'paste') { const t = $('#rx_text').value; if (t.trim()) loadText(t); }
  if (a === 'import') doImport();
  if (a === 'add') addMissing();
  if (a.startsWith('rm:')) { RX.items.splice(+a.slice(3), 1); drawReceipt(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'rx_file' && t.files[0]) { readReceiptFile(t.files[0]); return; }
  if (t.dataset.rx === 'all') { RX.items.forEach(x => x.on = t.checked); drawReceipt(); return; }
  if (t.dataset.ro) { RX.o[t.dataset.ro] = t.type === 'checkbox' ? t.checked : t.value; if (t.dataset.ro === 'spread') drawReceipt(); return; }
  if (t.dataset.rk === 'on' || t.dataset.rk === 'category') { RX.items[+t.dataset.ri][t.dataset.rk] = t.type === 'checkbox' ? t.checked : t.value; if (t.dataset.rk === 'category') RX.items[+t.dataset.ri].catSet = true; if (t.type === 'checkbox') drawReceipt(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.ro && t.type !== 'checkbox') { RX.o[t.dataset.ro] = t.value; return; }
  if (!t.dataset.rk || t.dataset.rk === 'on') return;
  const x = RX.items[+t.dataset.ri]; x[t.dataset.rk] = ['qty', 'netG', 'unit'].includes(t.dataset.rk) ? num(t.value) : t.value;
  /* a product typed by hand: guess its category from the name, like the lines read from the receipt */
  if (x.manual && !x.catSet && (t.dataset.rk === 'product' || t.dataset.rk === 'brand')) { x.category = guessCategory(x.brand + ' ' + x.product); const s = document.querySelector(`select[data-ri="${t.dataset.ri}"][data-rk="category"]`); if (s) s.value = x.category; }
  if (t.dataset.rk === 'qty' || t.dataset.rk === 'unit') {
    const f = factor(), tt = rTotals(), c = $('#rt_' + t.dataset.ri);
    if (c) c.firstChild.textContent = fEUR(num(x.qty) * num(x.unit) * f) + (x.manual ? ' ' : '');
    $('#rx_sum').textContent = `${tt.lines} lines · ${tt.units} units`; $('#rx_tot').textContent = fEUR(tt.total);
    const g = $('#rx_go'); if (g) g.textContent = `Import ${tt.lines} products`;
    rxGapNow();
  }
});

/* ---------- drag and drop ---------- */
async function readReceiptFile(file) {
  const pdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name), txt = /^text\//.test(file.type) || /\.txt$/i.test(file.name);
  if (!pdf && !txt) { RX.err = `“${file.name}” is not a PDF. Drop the invoice or eBon PDF.`; drawReceipt(); return; }
  RX.busy = true; RX.err = ''; drawReceipt();
  try { loadText(pdf ? await pdfToText(file) : await file.text(), file.name); }
  catch (x) { console.warn(x); RX.busy = false; RX.err = 'This PDF could not be read here (the PDF reader needs an internet connection and may be blocked in previews). Use “paste the receipt text” below instead.'; drawReceipt(); }
}
let dragDepth = 0;
const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
const otherDialogOpen = () => ['#modal', '#odlg'].some(s => { const d = $(s); return d && d.open; });
function dropHint(on) {
  let h = $('#dropHint');
  if (!h) { h = document.createElement('div'); h.id = 'dropHint'; h.innerHTML = '<div><b>Drop the receipt</b><span>PDF invoice or eBon · drop it on a shipment card to add it to that box</span></div>'; document.body.appendChild(h); }
  h.classList.toggle('on', on);
}
function clearDrag() { dragDepth = 0; dropHint(false); document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); }
document.addEventListener('dragenter', e => {
  if (!hasFiles(e) || otherDialogOpen()) return;
  e.preventDefault(); dragDepth++;
  const d = $('#rdlg'); dropHint(!(d && d.open));
});
document.addEventListener('dragover', e => {
  if (!hasFiles(e) || otherDialogOpen()) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  const z = e.target.closest && e.target.closest('.rdrop, [data-ship-id]');
  document.querySelectorAll('.over').forEach(x => { if (x !== z) x.classList.remove('over'); });
  if (z) z.classList.add('over');
});
document.addEventListener('dragleave', e => { if (hasFiles(e) && --dragDepth <= 0) clearDrag(); });
document.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  const card = e.target.closest && e.target.closest('[data-ship-id]');
  clearDrag();
  if (otherDialogOpen()) return;
  const file = e.dataTransfer.files[0]; if (!file) return;
  const d = $('#rdlg');
  if (d && d.open) {
    if (RX.items.length && !confirm('Replace the receipt you are checking with the one you dropped?')) return;
    RX.items = []; readReceiptFile(file); return;
  }
  if (/\.json$/i.test(file.name)) return toast('To load a data file, use Settings → Backup & sync.');
  openReceipt(card ? card.dataset.shipId : '');
  readReceiptFile(file);
});
/* match the receipt lines to the purchases already saved from it (by barcode, else by name) and keep each
   receipt price as listCost. Lines saved at the full receipt price although the receipt had coupons can get
   the coupon share taken off as well, after asking, since that changes what the products cost. */
function refillPrices(had, items, f) {
  const key = s => String(s || '').trim().toLowerCase(), used = new Set();
  const pairs = [];
  items.forEach(x => {
    const p = had.find(p => !used.has(p.id) && x.ean && p.ean === x.ean)
      || had.find(p => !used.has(p.id) && key(p.product) === key(x.product) && key(p.brand) === key(x.brand))
      || had.find(p => !used.has(p.id) && key(p.product) === key(x.product));
    if (p) { used.add(p.id); pairs.push([p, x]); }
  });
  if (!pairs.length) return toast('⚠ None of the receipt lines matched the products saved from it.');
  const full = f < 1 ? pairs.filter(([p, x]) => Math.abs(num(p.unitCost) - x.unit) < 0.005) : [];
  const cut = full.length && confirm(`${full.length} of these products were saved at the full receipt price, without the coupons.\n\nTake their share of the coupons off their price too? Their cost goes down by ${fEUR(full.reduce((a, [p, x]) => a + num(p.qty) * x.unit * (1 - f), 0))} in total.`);
  let n = 0;
  pairs.forEach(([p, x]) => {
    const list = Math.round(x.unit * 1000) / 1000;
    if (cut && full.includes(pairs.find(q => q[0] === p))) p.unitCost = Math.round(x.unit * f * 1000) / 1000;
    if (list > num(p.unitCost) + 0.004 && num(p.listCost) !== list) { p.listCost = list; n++; }
  });
  commit(); rdlg().close();
  const miss = items.length - pairs.length;
  toast(n ? `✓ Prices before coupons filled in on ${n} product${n === 1 ? '' : 's'}${miss ? ` · ${miss} receipt line${miss === 1 ? '' : 's'} not matched` : ''}`
    : `No prices to fill in: these products were bought at the receipt price${miss ? ` · ${miss} line${miss === 1 ? '' : 's'} not matched` : ''}`);
}
