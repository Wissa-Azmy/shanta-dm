/* ---------- views ---------- */
const UI = { q: '', person: '', type: '', stockStatus: 'left', box: '', store: '', lview: localStorage.getItem('shanta-lview') || '' };
let chart = null;
const byDate = (a, b) => (b.date || '').localeCompare(a.date || '');
const shipName = id => { const s = db.shipments.find(x => x.id === id); return s ? s.name : ''; };
const actions = (coll, id) => `<td class="acts"><button class="ib" data-edit="${coll}:${id}" title="Edit">${PENCIL}</button><button class="ib del" data-del="${coll}:${id}" title="Delete">${TRASH}</button></td>`;
const match = (...vals) => !UI.q || vals.join(' ').toLowerCase().includes(UI.q.toLowerCase());
/* search field with its own clear (×) button: iOS hides the built-in one */
const search = ph => `<span class="srch"><input type="search" placeholder="${ph}" value="${esc(UI.q)}" data-ui="q" autocomplete="off"><button type="button" class="srchx" data-srchx aria-label="Clear search" title="Clear search"${UI.q ? "" : " hidden"}>×</button></span>`;
const personFilter = () => `<select data-ui="person"><option value="">Everyone</option>${PEOPLE.map(p => `<option value="${p}"${UI.person === p ? ' selected' : ''}>${esc(pname(p))}</option>`).join('')}</select>`;

function settlementHero(R, compact) {
  const f = R.person.friend, m = R.person.me, s = db.settings;
  const amt = Math.abs(f.owes), square = amt < 0.5;
  const from = f.owes > 0 ? 'friend' : 'me', to = from === 'friend' ? 'me' : 'friend';
  const presetAmt = from === 'friend' ? Math.round(eur2egp(amt)) : Math.round(amt * 100) / 100;
  const presetCur = from === 'friend' ? 'EGP' : 'EUR';
  const row = (l, k, fmt = fEUR) => `<tr><td>${l}</td><td>${fmt(m[k])}</td><td>${fmt(f[k])}</td></tr>`;
  return `<div class="hero">
    <div>
      <div class="who">${square ? 'Right now you are' : `<b>${esc(pname(from))}</b>${whoAmI() === from ? ' (you)' : ''} should send <b>${esc(pname(to))}</b>${whoAmI() === to ? ' (you)' : ''}`}</div>
      <div class="big">${square ? 'All square' : fEUR(amt)}${square ? '' : `<small>≈ ${fEGP(eur2egp(amt))}</small>`}</div>
      <p class="expl">Counts only money customers have actually paid. Each of you first gets back what you spent on the goods that already left stock (product cost plus that box’s shipping and customs), then the profit is split ${s.meShare}% ${esc(s.meName)} / ${100 - s.meShare}% ${esc(s.friendName)}. Money for unsold stock comes back as it sells.</p>
      ${square ? '' : `<button class="btn terra" data-new="transfers" ${pre({ from, to, amount: presetAmt, currency: presetCur, notes: 'Settlement' })}>Record this payment</button>`}
      <div style="margin-top:16px"><div class="note">Profit split</div><div class="split-bar"><div style="width:${s.meShare}%"></div></div>
      <div class="note" style="display:flex;justify-content:space-between"><span>${esc(s.meName)} ${s.meShare}%</span><span>${esc(s.friendName)} ${100 - s.meShare}%</span></div></div>
    </div>
    ${compact ? '' : `<div><table class="ptable"><thead><tr><th></th><th>${esc(s.meName)}</th><th>${esc(s.friendName)}</th></tr></thead><tbody>
      ${row('Spent in total', 'outlay')}
      ${row('… still tied up in unsold stock', 'invested')}
      ${row('Costs earned back so far', 'recovered')}
      ${row('Profit share', 'share')}
      <tr class="tot"><td>Should have received</td><td>${fEUR(m.entitled)}</td><td>${fEUR(f.entitled)}</td></tr>
      ${row('Collected from customers', 'received')}
      ${row('Transfers received', 'tin')}
      ${row('Transfers sent', 'tout')}
      <tr class="tot"><td>Actually holds</td><td>${fEUR(m.actual)}</td><td>${fEUR(f.actual)}</td></tr>
    </tbody></table><p class="note">All amounts in € using each entry’s own exchange rate. EGP shown at today’s rate of ${s.rate}.</p></div>`}
  </div>`;
}

const V = {};
V.overview = R => {
  const empty = !db.purchases.length && !db.sales.length && !db.shipments.length;
  if (empty) return `<div class="welcome"><h2>Welcome. Let’s set up your ledger.</h2>
    <ol><li><b>Choose where the data lives:</b> click <b>Save as…</b> on the left to create a <code>.json</code> file on your disk. After that every change is written to it automatically. Share that file (e.g. via Google Drive or WhatsApp) so you both see the same numbers.</li>
    <li>Put your names, the profit split and today’s EGP rate in <b>Settings</b>.</li>
    <li>Create a <b>Shipment</b>, add your dm <b>Purchases</b> to it, then record <b>Sales</b>, <b>Expenses</b> and <b>Transfers</b> as they happen.</li></ol>
    <div class="topact"><button class="btn" data-new="shipments">Create first shipment</button><button class="btn ghost" data-go="settings">Settings</button><button class="btn ghost" data-act="demo">Load sample data to explore</button></div></div>`;
  const lows = Object.values(R.lots).filter(l => l.left > 0 && l.left <= num(db.settings.lowStock));
  const unpaid = salesOrders().filter(o => { const b = R.book.byId[o.id]; return o.h.kind === 'sale' && b && b.balance > 0.005; }).sort((a, b) => (R.book.byId[a.id].h.dueDate || '9').localeCompare(R.book.byId[b.id].h.dueDate || '9') || byDate(a, b));
  const moving = db.shipments.filter(s => s.status !== 'Delivered');
  const prod = {}; Object.values(R.lots).forEach(l => { const k = l.p.product; prod[k] = prod[k] || { n: 0, rev: 0, cost: 0, left: 0 }; prod[k].n += l.sold; prod[k].left += Math.max(0, l.left); prod[k].rev += l.revEUR; prod[k].cost += l.sold * l.landed; });
  const top = Object.entries(prod).filter(([, x]) => x.n).sort((a, b) => (b[1].rev - b[1].cost) - (a[1].rev - a[1].cost)).slice(0, 6);
  const topN = Object.entries(prod).filter(([, x]) => x.n).sort((a, b) => b[1].n - a[1].n || (b[1].rev - b[1].cost) - (a[1].rev - a[1].cost)).slice(0, 6);
  const slow = Object.entries(prod).filter(([, x]) => x.left > 0).sort((a, b) => a[1].n - b[1].n || b[1].left - a[1].left).slice(0, 6);
  return settlementHero(R) + `
  <div class="stamps">
    <div class="stamp n"><div class="in"><div class="k">Collected from sales</div><div class="v">${fEGP(R.revEGP)}</div><div class="s">${fEUR(R.rev)}</div></div></div>
    <div class="stamp ${R.profit >= 0 ? 'n' : 't'}"><div class="in"><div class="k">Profit so far</div><div class="v">${fEUR(R.profit)}</div><div class="s">${fEGP(R.profitEGP0)} · on goods sold, at the rates paid</div></div></div>
    <div class="stamp g"><div class="in"><div class="k">Stock not yet sold</div><div class="v">${fEUR(R.stockEUR)}</div><div class="s">${fEGP(R.stockEGP0)} · ${Object.values(R.lots).reduce((a, l) => a + Math.max(0, l.left), 0)} units at cost</div></div></div>
    <div class="stamp t"><div class="in"><div class="k">Customers still owe</div><div class="v">${fEGP(R.unpaidEGP)}</div><div class="s">${unpaid.length} sale${unpaid.length === 1 ? "" : "s"} not fully paid</div></div></div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Money in vs money out, by month</h3><div class="chartbox"><canvas id="chart"></canvas></div></div>
    <div class="card"><h3>Best earners</h3>${top.length ? `<ul class="mini">${top.map(([k, x]) => `<li><span>${esc(k)}<span class="sub note">${x.n} sold</span></span><span class="r">${fEUR(x.rev - x.cost)} profit</span></li>`).join('')}</ul>` : '<div class="empty">No sales yet.</div>'}</div>
  </div>
  <div class="grid2" style="margin-top:18px">
    <div class="card"><h3>Best sellers</h3>${topN.length ? `<ul class="mini">${topN.map(([k, x]) => `<li><span>${esc(k)}<span class="sub note">${fEUR(x.rev - x.cost)} profit</span></span><span class="r">${x.n} sold</span></li>`).join('')}</ul>` : '<div class="empty">No sales yet.</div>'}</div>
    <div class="card"><h3>Least sold in stock</h3>${slow.length ? `<ul class="mini">${slow.map(([k, x]) => `<li><span>${esc(k)}<span class="sub note">${x.left} in stock</span></span><span class="r">${x.n} sold</span></li>`).join('')}</ul>` : '<div class="empty">Nothing in stock.</div>'}</div>
  </div>
  ${lossCard(R)}
  <div class="grid3" style="margin-top:18px">
    <div class="card"><h3>On the way</h3>${moving.length ? `<ul class="mini">${moving.map(s => `<li><span>${esc(s.name)}<span class="sub note">${esc(s.carrier || '')} ${fDate(s.date)}</span></span><span class="pill warn">${esc(s.status)}</span></li>`).join('')}</ul>` : '<div class="empty">Nothing in transit.</div>'}</div>
    <div class="card"><h3>Running low${lows.length ? ` <span class="note notr">· ${lows.length}</span>` : ''}</h3>${lows.length ? `<ul class="mini scrolly">${lows.map(l => `<li><span>${esc(l.p.product)}</span><span class="r">${l.left} left</span></li>`).join('')}</ul>` : '<div class="empty">Stock levels look fine.</div>'}</div>
    <div class="card"><h3>Waiting for payment</h3>${unpaid.length ? `<ul class="mini">${unpaid.slice(0, 8).map(o => { const l = R.lots[(o.lines[0] || {}).purchaseId], more = o.lines.length - 1, b = R.book.byId[o.id]; return `<li><span>${esc(o.h.customer || 'Customer')}<span class="sub note">${esc(l ? l.p.product : '')}${more > 0 ? ` +${more} more` : ''} · ${b.h.dueDate ? `<span class="${b.overdue ? 'out-amt' : ''}">due ${fDate(b.h.dueDate)}</span>` : fDate(o.date)}</span></span><span class="r"><button class="ib" data-act="paid:${o.id}" title="Record payment">+</button> ${fEGP(b.balanceEGP)}</span></li>`; }).join('')}</ul>` : '<div class="empty">Everyone has paid.</div>'}</div>
  </div>`;
};
V.overview.after = () => {
  const el = $('#chart'); if (!el || !window.Chart) return;
  const m = {}; const add = (d, k, v) => { if (!d) return; const key = d.slice(0, 7); m[key] = m[key] || { in: 0, out: 0 }; m[key][k] += v; };
  db.sales.forEach(s => s.kind === 'sale' && s.paid && add(s.date, 'in', toEUR(num(s.qty) * num(s.unitPrice), s.currency, s.rate)));
  db.purchases.forEach(p => add(p.date, 'out', num(p.qty) * num(p.unitCost)));
  db.expenses.forEach(e => add(e.date, 'out', toEUR(e.amount, e.currency, e.rate)));
  const keys = Object.keys(m).sort().slice(-12);
  chart = new Chart(el, { type: 'bar', data: { labels: keys.map(k => new Date(k + '-01T00:00').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })),
    datasets: [{ label: 'Collected', data: keys.map(k => m[k].in), backgroundColor: '#0e6a5d', borderRadius: 4 }, { label: 'Spent', data: keys.map(k => m[k].out), backgroundColor: '#c4562d', borderRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Avenir Next, Gill Sans, sans-serif' } } }, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + fEUR(c.raw) } } },
      scales: { y: { ticks: { callback: v => '€' + v }, grid: { color: '#ece3d1' } }, x: { grid: { display: false } } } } });
};

V.shipments = R => {
  const list = db.shipments.slice().sort(byDate).filter(s => match(s.name, s.carrier, s.tracking, s.notes));
  if (!db.shipments.length) return `<div class="welcome"><h2>No shipments yet</h2><p>A shipment is one box or suitcase going to Egypt. Create one, then add your dm purchases to it.</p><button class="btn" data-new="shipments">New shipment</button></div>`;
  return `<div class="toolbar">${search('Search shipments')}${resetBtn('q')}</div><div class="ships">${list.map(s => {
    const x = R.ship[s.id], idx = OPT.status.indexOf(s.status), tagM = (t, cls) => `<span class="pill ${cls}">${t}</span>`;
    const items = db.purchases.filter(p => p.shipmentId === s.id), costs = db.expenses.filter(e => e.shipmentId === s.id);
    return `<div class="ship" data-ship-id="${s.id}"><div class="shiphead"><h3>${esc(s.name)}</h3><span class="shipacts"><button class="ib" data-edit="shipments:${s.id}" title="Edit">${PENCIL}</button><button class="ib del" data-del="shipments:${s.id}" title="Delete">${TRASH}</button></span></div><div class="meta">${fDate(s.date)} · ${esc(s.carrier || 'carrier?')}${s.tracking ? ' · ' + esc(s.tracking) : ''}</div>
      <div class="steps">${OPT.status.map((_, i) => `<span class="${i <= idx ? 'on' : ''}"></span>`).join('')}</div>
      <div class="steplbl">${OPT.status.map((t, i) => i === idx ? `<b>${t}</b>` : `<span>${t}</span>`).join('')}</div>
      <dl class="kv"><dt>Products</dt><dd>${x.units} units · ${fEUR(x.goods)}</dd>
      <dt>Shipping &amp; other costs</dt><dd>${fEUR(x.costs)}${x.goods ? `<span class="kvnote"> · ${Math.round(x.costs / x.goods * 100)}% of goods</span>` : ""}</dd>
      ${x.byWeight ? (() => { const kn = items.filter(p => num(p.netG) > 0), un = items.filter(p => !(num(p.netG) > 0)), u = a => a.reduce((t, p) => t + num(p.qty), 0);
        const tag = (t, cls, tip) => `<span class="pill ${cls}" title="${tip}">${t}</span>`;
        /* tap the tag to type the missing weights, as on the Stock page */
        const wtag = (t, cls, tip) => `<button type="button" class="pill pillbtn ${cls}" title="${tip}: tap to enter the weights" data-weights="${s.id}">${t} ✎</button>`;
        const row = (list, g, t) => list.length ? `<dt class="kvsub">${list.length} product${list.length === 1 ? "" : "s"} <span>· ${u(list)} unit${u(list) === 1 ? "" : "s"}</span></dt><dd class="kvsub">${g} ${t}</dd>` : "";
        const total = x.measuredG || x.grams;
        return `<dt>Shipping weight</dt><dd>${fG(total)} ${x.measuredG ? tag("weighed", "ok", "Packed box on the scale") : tag("calculated", "", "Sum of the products below")}</dd>` +
          row(kn, fG(x.wG), tag("label", "", "Content weight from the receipt or label + " + num(db.settings.packagingPct) + "% packaging")) +
          row(un, x.useRest ? fG(x.rest) : fG(x.grams - x.wG), x.useRest ? wtag("from box", "", "What is left of the weighed box after the products with a label weight") : wtag("est.", "warn", "No weight known: estimated from the price")) +
          `<dt>Shipping per kg</dt><dd>${fEUR(x.costs / total * 1000)}</dd>`; })() : `<dt>Shipping split</dt><dd>by price <span class="pill" title="No product weights and the box was not weighed">no weights</span></dd>`}
      <dt>Target markup</dt><dd>${ownMarkup(s) !== null ? `<b>${ownMarkup(s)}%</b> ${tagM("this box", "ok")}` : `${num(db.settings.targetMargin)}% ${tagM("default", "")}`} <button type="button" class="pill pillbtn" data-edit="shipments:${s.id}" title="Change the target markup for this box">✎</button></dd>
      <dt>Sold / given away</dt><dd>${x.goods ? Math.round(x.consumed / x.goods * 100) : 0}% of value${db.sales.some(v => !v.extra && R.lots[v.purchaseId] && R.lots[v.purchaseId].p.shipmentId === s.id) ? ` <button type="button" class="pill pillbtn" data-boxsold="${s.id}" title="See what was sold or given away from this box">View</button>` : ""}</dd></dl>
      ${x.tooLight ? `<div class="wnote bad">The weighed box (${fG(x.measuredG)}) is lighter than its products’ calculated weight (${fG(x.wG)}). Check the box weight, the product weights or the packaging %.</div>` : ""}
      ${x.impliedPack !== undefined && !x.tooLight && Math.abs(x.impliedPack - num(db.settings.packagingPct)) >= 3 ? `<div class="wnote">This box suggests about <b>${x.impliedPack}%</b> packaging (now ${num(db.settings.packagingPct)}%). <button class="btn sm ghost" data-act="setpack:${x.impliedPack}">Use ${x.impliedPack}%</button></div>` : ""}
      ${boxReceipts(s, items)}
      <div class="lines"><ul class="mini">${items.map(p => `<li><span>${esc(p.product)} ×${p.qty}</span><span class="r">${fEUR(num(p.qty) * num(p.unitCost))} ${pill(p.paidBy)}</span></li>`).join('') || '<li class="empty">No products yet</li>'}
      ${costs.map(e => `<li><span>${esc(e.category)}${e.onDelivery ? ' (paid on delivery)' : ''}</span><span class="r">${fAmt(e.amount, e.currency)} ${pill(e.paidBy)}</span></li>`).join('')}</ul></div>
      ${s.notes ? `<p class="note">${esc(s.notes)}</p>` : ''}
      <div class="row">${idx < OPT.status.length - 1 ? `<button class="btn sm" data-act="advance:${s.id}">Mark ${OPT.status[idx + 1]}</button>` : ''}
      <button class="btn sm ghost" data-new="purchases" ${pre({ shipmentId: s.id })}>+ Product</button>
      <button class="btn sm ghost" data-receipt="${s.id}">${RCPTICON} Receipt</button>
      <button class="btn sm ghost" data-new="expenses" ${pre({ shipmentId: s.id, category: 'Shipping', description: 'Shipping for ' + s.name })}>+ Cost</button>
      ${db.purchases.some(p => p.shipmentId === s.id) ? `<button class="btn sm ghost" data-pack="${s.id}">${SCANICON} Check box</button>` : ''}
      </div></div>`;
  }).join('')}</div>`;
};
/* the receipts in a box, read from its products: every imported (or typed) receipt number is one receipt.
   Products moved to another box take their receipt number with them, so a receipt can show in two boxes */
function boxReceipts(s, items) {
  const by = new Map();
  items.forEach(p => { const k = (p.receipt || '').trim() || '';
    const r = by.get(k) || by.set(k, { no: k, date: p.date, store: storeOf(p), who: new Set(), lines: 0, units: 0, eur: 0, rates: new Set() }).get(k);
    if (p.date && (!r.date || p.date < r.date)) r.date = p.date;
    r.who.add(p.paidBy); r.lines++; r.units += num(p.qty); r.eur += num(p.qty) * num(p.unitCost); r.rates.add(num(p.rate) || 0); });
  /* a receipt shows its saved rate when every product on it has the same one */
  const fr = x => (Math.round(x * 100) / 100).toLocaleString("en-US");
  by.forEach(r => { const a = [...r.rates]; r.rate = a.length === 1 && a[0] ? fr(a[0]) : ""; r.mixed = a.length > 1; r.dayRate = fr(rateOn(r.date)); });
  const list = [...by.values()].filter(r => r.no).sort((a, b) => (a.date || '').localeCompare(b.date || '')), loose = by.get('');
  if (!list.length && !loose) return '';
  const li = r => `<li class="rcard"><button type="button" class="rcpt" data-rcpt="${esc(r.no)}" data-rbox="${s.id}" title="${esc(r.no)}">
      <span class="rn">${storeTag({ store: r.store })}<b class="rdate">${r.date ? fDate(r.date) : esc(r.no)}</b><span class="sub">${r.lines} product${r.lines === 1 ? '' : 's'} · ${r.units} unit${r.units === 1 ? '' : 's'}</span></span>
      <span class="rt">${fEUR(r.eur)}${[...r.who].map(pill).join("")}</span></button>
      <div class="rfoot"><span>${r.rate ? `Rate <b class="notr">${r.rate}</b> EGP per €1` : r.mixed ? "Different rates on its products" : `Rate of the purchase day <b class="notr">${r.dayRate}</b>`}</span><button type="button" class="rlink" data-srbox="${s.id}" data-srrc="${esc(r.no)}">${r.rate ? "Change rate" : "Set rate"}</button></div></li>`;
  return `<details class="rcpts"${list.length && list.length <= 4 ? ' open' : ''}><summary><span class="rsum"><b>${list.length} receipt${list.length === 1 ? '' : 's'}</b>${loose ? `<span class="note"> · ${loose.lines} product${loose.lines === 1 ? '' : 's'} without a receipt</span>` : ''}</span><button type="button" class="rlink" data-srbox="${s.id}" title="Set the exchange rate of every product in this box">Rate for box</button></summary>
    ${list.length ? `<ul>${list.map(li).join('')}</ul>` : ''}</details>`;
}

/* "Reset filters" for the filters a screen has: shown only when one of them is set, clears them all */
const FILTER_DEFAULT = { q: '', person: '', type: '', box: '', stockStatus: 'left', store: '' };
const resetBtn = (...keys) => keys.some(k => UI[k] !== FILTER_DEFAULT[k]) ? `<button class="btn sm ghost resetf" data-act="filtersreset" data-keys="${keys.join(',')}">Reset filters</button>` : '';
/* totals cards above a table: [[label, value], …]; hidden when nothing matches the filters */
const totBar = (items, show = true) => show ? `<div class="totbar">${items.map(([l, v]) => `<div><span>${esc(l)}</span><b>${v}</b></div>`).join('')}</div>` : '';
/* store filter (dm / Rossmann / …), shared by Stock and Purchases; entries from before the store field are dm */
const storeOf = p => p.store || 'dm';
const storeTag = p => { const s = storeOf(p); return `<span class="stag ${s === 'dm' ? 'dm' : s === 'Rossmann' ? 'ross' : ''}">${esc(s)}</span>`; };
/* dm products: open the product on dm.de, looked up by its barcode, or by brand + name when it has no barcode */
/* a purchase's price before receipt coupons: saved as listCost, or read from the note older imports wrote */
const pList = p => num(p.listCost) || (m => m ? num(m[1].replace(/\.(?=\d{3})/g, '').replace(',', '.')) : 0)(String(p.notes || '').match(/Receipt price[^\d]*([\d.,]+)/));
const wasPrice = (list, now, f) => list > now + 0.004 ? `<span class="was" title="Price before coupons/discounts">${f(list)}</span>` : '';
const dmUrl = p => 'https://www.dm.de/search?query=' + encodeURIComponent(String(p.ean || '').trim() || [p.brand, p.product].filter(Boolean).join(' '));
const dmAttr = p => `href="${dmUrl(p)}" target="_blank" rel="noopener" title="View this product on dm.de"`;
/* small "dm ↗" chip next to a product name */
const dmLink = p => storeOf(p) !== 'dm' ? '' : `<a class="dmic" ${dmAttr(p)}>dm ↗</a>`;
/* store tag that opens the product on dm.de for dm products (one tag instead of a tag plus a link) */
const storeLinkTag = p => storeOf(p) === 'dm' ? `<a class="stag dm stlink" ${dmAttr(p)}>dm <span aria-hidden="true">↗</span></a>` : storeTag(p);
const inStoreP = p => !UI.store || storeOf(p) === UI.store;
const storeFilter = () => `<select data-ui="store" title="Store"><option value="">All stores</option>${OPT.store.map(s => `<option value="${s}"${UI.store === s ? ' selected' : ''}>${s}</option>`).join('')}</select>`;
/* box filter, shared by Stock and Purchases */
const inBoxP = p => !UI.box || (UI.box === 'none' ? !db.shipments.some(s => s.id === p.shipmentId) : p.shipmentId === UI.box);
const boxFilter = () => { const o = (v, l) => `<option value="${v}"${UI.box === v ? ' selected' : ''}>${esc(l)}</option>`;
  return `<select data-ui="box" title="Box">${o('', 'All boxes')}${db.shipments.slice().sort(byDate).map(s => o(s.id, s.name + ' · ' + s.status)).join('')}${o('none', 'Not in a box')}</select>`; };
V.purchases = R => {
  const rows = db.purchases.slice().sort(byDate).filter(p => (!UI.person || p.paidBy === UI.person) && inBoxP(p) && inStoreP(p) && match(p.product, p.brand, p.category, p.place, p.receipt, p.ean, storeOf(p), shipName(p.shipmentId)));
  const tot = rows.reduce((a, p) => a + num(p.qty) * num(p.unitCost), 0), units = rows.reduce((a, p) => a + num(p.qty), 0);
  return `<div class="toolbar">${search('Search product, brand, receipt…')}${boxFilter()}${storeFilter()}${personFilter()}${resetBtn('q', 'box', 'store', 'person')}</div>
  ${totBar([["Total", fEUR(tot)], ["Units", units], ["Lines", rows.length], ...PEOPLE.map(k => [pname(k), fEUR(rows.filter(p => p.paidBy === k).reduce((a, p) => a + num(p.qty) * num(p.unitCost), 0))])], rows.length)}<div class="tablewrap"><table class="t"><thead><tr><th>Date</th><th>Product</th><th>Category</th><th>Barcode</th><th class="num">Qty</th><th class="num">Per unit</th><th class="num">Total</th><th>Paid by</th><th>Where / how</th><th>Shipment</th><th></th></tr></thead><tbody>
  ${rows.map(p => `<tr><td>${fDate(p.date)}</td><td><b>${esc(p.product)}</b>${unsentTag('purchases', p.id)}<span class="sub">${storeTag(p)}${esc(p.brand || '')}${num(p.netG) ? ' · ' + fG(num(p.netG)) : ''}${p.receipt ? ' · #' + esc(p.receipt) : ''}</span></td><td>${esc(p.category)}</td><td>${p.ean ? (storeOf(p) === 'dm' ? `<a class="mono eanlink" ${dmAttr(p)}>${esc(p.ean)} <span aria-hidden="true">↗</span></a>` : `<span class="mono">${esc(p.ean)}</span>`) : `<span class="eanbtns"><button class="btn sm ghost" data-scanrow="${p.id}" title="Scan to link this product">${SCANICON} Link</button><button class="btn sm ghost" data-obffind="${p.id}" title="Find its barcode online">Find</button>${storeOf(p) === 'dm' ? `<a class="btn sm ghost" ${dmAttr(p)}>dm ↗</a>` : ''}</span>`}</td>
    <td class="num">${p.qty}</td><td class="num">${fEUR(num(p.unitCost))}${wasPrice(pList(p), num(p.unitCost), fEUR)}</td><td class="num">${fEUR(num(p.qty) * num(p.unitCost))}</td><td>${pill(p.paidBy)}</td>
    <td>${esc(p.place || '')}<span class="sub">${esc(p.method || '')}</span></td><td>${p.shipmentId ? esc(shipName(p.shipmentId)) : '<span class="pill warn">Not shipped</span>'}</td>${actions('purchases', p.id)}</tr>`).join('') || '<tr><td colspan="11" class="empty">No purchases yet.</td></tr>'}
  </tbody><tfoot><tr><td colspan="4">${rows.length} lines</td><td class="num">${units}</td><td></td><td class="num">${fEUR(tot)}</td><td colspan="4"></td></tr></tfoot></table></div>`;
};

/* products picked on Stock to sell together (purchase ids); only lots with units left can be picked */
const SEL = new Set();
V.stock = R => {
  const own = db.shipments.some(s => ownMarkup(s) !== null);
  const loc = l => { const s = db.shipments.find(x => x.id === l.p.shipmentId); if (!s || s.status === 'Packing') return ['In Germany', 'me']; if (s.status === 'Delivered') return ['In Egypt', 'friend']; return [s.status, '']; };
  const status = { left: l => l.left > 0, sold: l => l.left <= 0, all: () => true }[UI.stockStatus] || (l => l.left > 0);
  const inBox = l => inBoxP(l.p) && inStoreP(l.p);
  const rows = Object.values(R.lots).filter(l => status(l) && inBox(l) && match(l.p.product, l.p.brand, l.p.category, l.p.ean)).sort((a, b) => a.p.product.localeCompare(b.p.product));
  const boxes = db.shipments.slice().sort(byDate), cnt = f => Object.values(R.lots).filter(l => inBox(l) && f(l)).length;
  const opt = (k, v, label) => `<option value="${v}"${UI[k] === v ? ' selected' : ''}>${esc(label)}</option>`;
  const filters = `${boxFilter()}${storeFilter()}
    <select data-ui="stockStatus" title="Status">${opt('stockStatus', 'left', 'Still in stock (' + cnt(l => l.left > 0) + ')')}${opt('stockStatus', 'sold', 'Sold out (' + cnt(l => l.left <= 0) + ')')}${opt('stockStatus', 'all', 'All bought (' + cnt(() => true) + ')')}</select>
    ${resetBtn('q', 'box', 'store', 'stockStatus')}`;
  const leftU = rows.reduce((a, l) => a + Math.max(0, l.left), 0), leftV = rows.reduce((a, l) => a + Math.max(0, l.left) * l.landed, 0), leftG0 = rows.reduce((a, l) => a + Math.max(0, l.left) * l.landedEGP, 0);
  const leftSell = rows.reduce((a, l) => a + Math.max(0, l.left) * suggestEGP(l), 0), leftCostNow = eur2egp(leftV), leftProfit = leftSell - leftCostNow;
  const rt = r => (Math.round(r * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  [...SEL].forEach(id => { const l = R.lots[id]; if (!l || l.left <= 0) SEL.delete(id); });
  const pickable = rows.filter(l => l.left > 0), allOn = pickable.length > 0 && pickable.every(l => SEL.has(l.p.id));
  const someOn = !allOn && pickable.some(l => SEL.has(l.p.id));
  const selBar = SEL.size ? `<div class="selbar"><b>${SEL.size} selected</b><span class="sp"></span><span class="slinks"><button class="btn ghost sm" data-act="selclear">Clear selection</button><button class="btn ghost sm" data-act="ratesel">Set rate</button></span><button class="btn ghost" data-act="movesel">Move to box</button><button class="btn" data-act="sellsel">Sell selected</button></div>` : '';
  return `<div class="toolbar">${search('Search stock')}${filters}</div>
  ${totBar([['Cost of stock (€)', fEUR(leftV)], ['Cost at purchase rate', fEGP(leftG0)], ['Cost at today’s rate', fEGP(leftCostNow)], ['Sells for (suggested)', fEGP(leftSell)], ['Expected profit', `${fEGP(leftProfit)}${leftCostNow > 0 ? ` <span class="mkup up">${pct1(Math.round(leftProfit / leftCostNow * 1000) / 10)}</span>` : ''}`], ['Units left', leftU], ['Products', rows.length]], rows.length)}${rows.length ? `<p class="note stocknote">“Cost” is what the stock cost you: product price plus its share of shipping, customs and other box costs. “Sells for” uses each product’s suggested price (today’s rate + ${esc(db.settings.targetMargin)}% markup from Settings${own ? ', or the box’s own markup where it has one' : ''}). Expected profit = sells for − cost at today’s rate; its % is the markup on that cost.</p>` : ''}${selBar}<div class="tablewrap"><table class="t"><thead><tr><th class="ck"><input type="checkbox" class="selck" data-selall="1" title="Select all" aria-label="Select all"${allOn ? ' checked' : ''}${someOn ? ' data-mixed="1"' : ''}${pickable.length ? '' : ' disabled'}></th><th>Product</th><th>Location</th><th class="num">Bought</th><th class="num">Sold</th><th class="num">Gift/lost</th><th class="num">Left</th><th class="num">Shipping weight</th><th class="num">Cost incl. shipping</th><th class="num">Avg sold at</th><th class="num">Markup</th><th class="num">${own ? "Suggested price" : `Price for ${db.settings.targetMargin}% markup`}</th><th></th></tr></thead><tbody>
  ${rows.map(l => { const [where, c] = loc(l), cEGP = eur2egp(l.landed), avg = l.sold ? l.revEGP / l.sold : 0, mk = avg && cEGP ? (avg / cEGP - 1) * 100 : null;
    return `<tr${l.left > 0 ? ` data-pickrow="${l.p.id}"` : ''}${SEL.has(l.p.id) ? ' class="picked"' : ''}><td class="ck">${l.left > 0 ? `<input type="checkbox" class="selck" data-sel="${l.p.id}" aria-label="Select"${SEL.has(l.p.id) ? ' checked' : ''}>` : ''}</td><td><b>${esc(l.p.product)}</b><span class="sub">${storeLinkTag(l.p)}${esc(l.p.brand || '')} · ${esc(shipName(l.p.shipmentId) || 'no shipment')}</span></td><td><span class="pill ${c}">${esc(where)}</span></td>
    <td class="num">${l.qty}</td><td class="num">${l.sold}${l.unpaid > 0.05 ? `<span class="sub">${Math.round(l.unpaid * 10) / 10} not paid yet</span>` : ""}</td><td class="num">${l.lost || ''}</td><td class="num"><b>${l.left}</b></td>
    <td class="num">${l.shipG ? fG(l.shipG) + (l.estG ? ` <button type="button" class="pill warn pillbtn" title="Estimated from price: tap to enter the weight" data-weightp="${l.p.id}">est. ✎</button>` : l.boxG ? ` <button type="button" class="pill pillbtn" title="Share of the weighed box: tap to enter the weight" data-weightp="${l.p.id}">from box ✎</button>` : '') : '—'}${num(l.p.netG) ? `<span class="sub">${fG(num(l.p.netG))} + packaging</span>` : ''}</td>
    <td class="num">${fEGP(cEGP)}<span class="sub">${fEUR(l.unit)} + ${fEUR(l.shipShare || 0)} shipping</span><span class="sub">${fEGP(l.landedEGP)} at purchase rates</span></td><td class="num">${avg ? fEGP(avg) : '—'}</td>
    <td class="num">${mk === null ? '—' : `<span class="pill ${mk >= lotMarkup(l) ? 'ok' : mk >= 0 ? 'warn' : 'bad'}">${Math.round(mk)}%</span>`}</td>
    <td class="num">${fEGP(suggestEGP(l))}<span class="sub">${ownMarkup(db.shipments.find(s => s.id === l.p.shipmentId)) !== null ? `${lotMarkup(l)}% (box) · ` : ""}today ${rt(rate())} · bought at ${rt(l.rateP)}${num(l.p.rate) ? "" : "*"}</span></td>
    <td class="acts">${l.left > 0 ? `<button class="btn sm" data-new="sales" ${pre({ purchaseId: l.p.id })}>Sell</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="13" class="empty">Nothing here.</td></tr>'}
  </tbody><tfoot><tr><td colspan="6">Stock value at cost</td><td class="num">${rows.reduce((a, l) => a + Math.max(0, l.left), 0)}</td><td></td><td class="num">${fEUR(rows.reduce((a, l) => a + Math.max(0, l.left) * l.landed, 0))}</td><td colspan="4"></td></tr></tfoot></table></div>
  <p class="note">EGP prices and markups use today’s rate (${db.settings.rate} EGP/€). “Bought at” is the rate saved on the product; * means none is saved and the rate of its purchase day is used.</p>`;
};

V.expenses = R => {
  const rows = db.expenses.slice().sort(byDate).filter(e => (!UI.person || e.paidBy === UI.person) && match(e.category, e.description, e.place, e.method, shipName(e.shipmentId)));
  const tot = rows.reduce((a, e) => a + toEUR(e.amount, e.currency, e.rate), 0);
  return `<div class="toolbar">${search('Search expenses')}${personFilter()}${resetBtn('q', 'person')}</div>
  ${totBar([['Total', fEUR(tot)], ['Entries', rows.length], ...PEOPLE.map(k => [pname(k), fEUR(rows.filter(e => e.paidBy === k).reduce((a, e) => a + toEUR(e.amount, e.currency, e.rate), 0))])], rows.length)}<div class="tablewrap"><table class="t"><thead><tr><th>Date</th><th>What</th><th class="num">Amount</th><th class="num">In €</th><th>Paid by</th><th>Where / how</th><th>Shipment</th><th></th></tr></thead><tbody>
  ${rows.map(e => `<tr><td>${fDate(e.date)}</td><td><b>${esc(e.category)}</b><span class="sub">${esc(e.description || '')}</span></td><td class="num">${fAmt(e.amount, e.currency)}${e.currency === "EGP" || num(e.rate) ? `<span class="sub">@ ${num(e.rate) || rate()}</span>` : `<span class="sub" title="No rate saved: the rate of that day is used">@ ${Math.round(rateOn(e.date) * 100) / 100}*</span>`}</td>
    <td class="num">${fEUR(toEUR(e.amount, e.currency, e.rate))}</td><td>${pill(e.paidBy)}${e.onDelivery ? '<span class="sub">on delivery</span>' : ''}</td><td>${esc(e.place || '')}<span class="sub">${esc(e.method || '')}</span></td>
    <td>${e.shipmentId ? esc(shipName(e.shipmentId)) : e.orderId ? `<button class="ib" data-edit="sales:${e.orderId}">${esc(e.notes || 'Sale')}</button>` : '<span class="note">general</span>'}</td>${actions('expenses', e.id)}</tr>`).join('') || '<tr><td colspan="8" class="empty">No expenses yet.</td></tr>'}
  </tbody><tfoot><tr><td colspan="3">${rows.length} entries</td><td class="num">${fEUR(tot)}</td><td colspan="4"></td></tr></tfoot></table></div>`;
};

V.transfers = R => {
  const rows = db.transfers.slice().sort(byDate).filter(t => (!UI.person || t.from === UI.person || t.to === UI.person) && match(t.method, t.notes));
  return settlementHero(R, true) + `<div class="toolbar">${search('Search transfers')}${personFilter()}${resetBtn('q', 'person')}</div>
  <div class="tablewrap"><table class="t"><thead><tr><th>Date</th><th>From → To</th><th class="num">Amount</th><th class="num">In €</th><th>Method</th><th>Notes</th><th></th></tr></thead><tbody>
  ${rows.map(t => `<tr><td>${fDate(t.date)}</td><td>${pill(t.from)} → ${pill(t.to)}</td><td class="num">${fAmt(t.amount, t.currency)}${t.currency === 'EGP' ? `<span class="sub">@ ${t.rate}</span>` : ''}</td><td class="num">${fEUR(toEUR(t.amount, t.currency, t.rate))}</td><td>${esc(t.method || '')}</td><td>${esc(t.notes || '')}</td>${actions('transfers', t.id)}</tr>`).join('') || '<tr><td colspan="7" class="empty">No transfers yet.</td></tr>'}
  </tbody></table></div>`;
};

function ledgerRows(R) {
  const out = [];
  db.purchases.forEach(p => out.push({ date: p.date, type: 'Purchase', desc: `${p.product} ×${p.qty}`, who: p.paidBy, dir: 'out', place: p.place, how: p.method, amt: num(p.qty) * num(p.unitCost), cur: 'EUR', eur: num(p.qty) * num(p.unitCost), coll: 'purchases', id: p.id }));
  db.expenses.forEach(e => out.push({ date: e.date, type: e.category, desc: e.description || e.category, who: e.paidBy, dir: 'out', place: e.place, how: e.method + (e.onDelivery ? ', on delivery' : ''), amt: e.amount, cur: e.currency, eur: toEUR(e.amount, e.currency, e.rate), coll: 'expenses', id: e.id }));
  /* one row per sale for the money that came in with it, one for what went on credit, one per credit payment */
  R.book.orders.forEach(o => { const h = o.h, items = db.sales.filter(s => (s.orderId || s.id) === o.id && !s.extra).length;
    const desc = `${items} product${items === 1 ? '' : 's'}${h.customer ? ' to ' + h.customer : ''}`, base = { date: h.date, who: h.receivedBy, place: h.place, how: h.method, cur: o.cur, coll: 'sales', id: o.id };
    const now = o.cash.filter(c => !c.payment).reduce((a, c) => a + c.amt, 0), nowEUR = o.cash.filter(c => !c.payment).reduce((a, c) => a + c.eur, 0);
    if (now > 0.005) out.push(Object.assign({}, base, { type: o.mode === 'down' ? 'Sale · down payment' : 'Sale', desc, dir: 'in', amt: now, eur: nowEUR }));
    const credit = o.bill - now;
    if (credit > 0.005) out.push(Object.assign({}, base, { type: 'Sale · on credit', desc: desc + (h.dueDate ? ' · due ' + fDate(h.dueDate) : ''), dir: 'pending', amt: credit, eur: o.cur === 'EUR' ? credit : credit / o.rate, how: '' })); });
  R.lossRecs.forEach(r => out.push({ date: r.x.date, type: r.x.kind === 'gift' ? 'Gift / sample' : 'Damaged / lost', desc: `${r.l.p.product} ×${r.q}${r.x.customer ? ' · ' + r.x.customer : ''} · cost shared by the profit split`, who: r.l.p.paidBy, dir: 'loss', place: r.x.place || '', how: '', amt: r.q * r.l.landed, cur: 'EUR', eur: r.q * r.l.landed, coll: 'sales', id: r.x.orderId || r.x.id }));
  db.payments.forEach(p => out.push({ date: p.date, type: 'Credit payment', desc: `from ${p.customer}${p.notes ? ' · ' + p.notes : ''}`, who: p.receivedBy, dir: 'in', place: '', how: p.method, amt: p.amount, cur: p.currency, eur: toEUR(p.amount, p.currency, p.rate), coll: 'payments', id: p.id }));
  db.transfers.forEach(t => out.push({ date: t.date, type: 'Transfer', desc: `${pname(t.from)} → ${pname(t.to)}${t.notes ? ' · ' + t.notes : ''}`, who: t.from, to: t.to, dir: 'move', place: '', how: t.method, amt: t.amount, cur: t.currency, eur: toEUR(t.amount, t.currency, t.rate), coll: 'transfers', id: t.id }));
  return out.sort(byDate);
}
V.ledger = R => {
  const tabs = `<div class="segtabs" role="tablist"><button class="${UI.lview === 'paid' ? '' : 'on'}" data-lview="">All movements</button><button class="${UI.lview === 'paid' ? 'on' : ''}" data-lview="paid">Paid by each</button></div>`;
  if (UI.lview === 'paid') return tabs + paidView();
  return tabs + ledgerAll(R);
};
/* ---------- Paid by each: what each partner paid, per box and per cost, in the currency it was paid in ----------
   Products are grouped per box and store (always €). Every expense is its own line with the rate saved on it.
   Transfers between you are listed apart: they settle up and are not money spent on the business. */
function paidView() {
  rateOn.c = null;
  const who = UI.person ? [UI.person] : PEOPLE;
  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0), pEUR = p => num(p.qty) * num(p.unitCost), pEGP = p => pEUR(p) * pRate(p);
  const eEGP = e => toEGP(e.amount, e.currency || "EUR", e.rate, e.date);
  const two = (eur, egp) => `<b class="mono">${fEUR(eur)}</b><small class="egp">${fEGP(egp)}</small>`;
  const boxes = db.shipments.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const rateOf = (cur, r) => (num(r) || rate()).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const line = (l) => `<tr><td>${l.date ? fDate(l.date) : '<span class="note">' + esc(l.when || '') + '</span>'}</td><td><b>${esc(l.what)}</b>${l.sub ? `<span class="sub">${esc(l.sub)}</span>` : ''}</td>
    <td class="num">${fAmt(l.amt, l.cur)}<span class="sub notr">${l.cur}</span></td><td class="num">${l.cur === 'EUR' && !num(l.rate) ? '<span class="note">—</span>' : `<span class="notr">${rateOf(l.cur, l.rate)}</span><span class="sub">${l.dayRate ? "rate of the day" : "EGP per €1"}</span>`}</td><td class="num">${fEUR(l.eur)}</td><td class="num">${fEGP(l.egp)}</td>
    <td class="acts">${l.edit ? `<button class="ib" data-edit="${l.edit}">${PENCIL}</button>` : ''}</td></tr>`;
  const group = (title, sub, lines) => { if (!lines.length) return '';
    const t = sum(lines, l => l.eur), te = sum(lines, l => l.egp);
    return `<details class="pgroup" open><summary><span><b>${esc(title)}</b>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span><span class="ptwo">${two(t, te)}</span></summary>
      <div class="tablewrap"><table class="t"><thead><tr><th>Date</th><th>Cost</th><th class="num">Paid</th><th class="num">Rate</th><th class="num">In €</th><th class="num">In EGP</th><th></th></tr></thead><tbody>${lines.map(line).join('')}</tbody></table></div></details>`; };
  const products = (k, inBox) => {
    const ps = db.purchases.filter(p => p.paidBy === k && inBox(p)), by = {};
    ps.forEach(p => { const s = storeOf(p), g = by[s] || (by[s] = { units: 0, eur: 0, egp: 0, rc: new Set(), from: p.date, to: p.date, saved: false }); if (num(p.rate)) g.saved = true;
      g.units += num(p.qty); g.eur += pEUR(p); g.egp += pEGP(p); if (p.receipt) g.rc.add(p.receipt);
      if (p.date && (!g.from || p.date < g.from)) g.from = p.date; if (p.date && (!g.to || p.date > g.to)) g.to = p.date; });
    return Object.entries(by).map(([s, g]) => ({ when: !g.from ? "" : g.from === g.to ? fDate(g.from) : `${fDate(g.from)} – ${fDate(g.to)}`, what: `Products · ${s}`,
      sub: `${g.units} units${g.rc.size ? ` · ${g.rc.size} receipt${g.rc.size === 1 ? '' : 's'}` : ''}`, amt: g.eur, cur: 'EUR', eur: g.eur, egp: g.egp, from: g.from, rate: g.eur ? Math.round(g.egp / g.eur * 100) / 100 : 0, dayRate: !g.saved }));
  };
  const exp = e => ({ date: e.date, what: e.category, sub: [e.description, e.method, e.onDelivery ? 'on delivery' : ''].filter(Boolean).join(' · '), amt: num(e.amount), cur: e.currency || 'EUR', rate: e.rate, eur: toEUR(e.amount, e.currency, e.rate), egp: eEGP(e), edit: 'expenses:' + e.id });
  const known = id => boxes.some(s => s.id === id);
  const cards = who.map(k => {
    const groups = boxes.map(s => group(s.name, [s.status, s.date ? fDate(s.date) : ''].filter(Boolean).join(' · '),
      [...products(k, p => p.shipmentId === s.id), ...db.expenses.filter(e => e.paidBy === k && e.shipmentId === s.id).sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(exp)]));
    groups.push(group('Not in a box yet', '', products(k, p => !known(p.shipmentId))));
    groups.push(group('Costs of sales', 'delivery and other costs paid with a sale', db.expenses.filter(e => e.paidBy === k && !known(e.shipmentId) && e.orderId).sort(byDate).map(exp)));
    groups.push(group('General costs', 'not tied to a box or a sale', db.expenses.filter(e => e.paidBy === k && !known(e.shipmentId) && !e.orderId).sort(byDate).map(exp)));
    const prodT = db.purchases.filter(p => p.paidBy === k).reduce((a, p) => a + num(p.qty) * num(p.unitCost), 0);
    const expT = db.expenses.filter(e => e.paidBy === k).reduce((a, e) => a + toEUR(e.amount, e.currency, e.rate), 0);
    /* costs split by the currency they were paid in; EGP shown as paid, with its € value at the saved rates */
    const ke = db.expenses.filter(e => e.paidBy === k), eurC = ke.filter(e => (e.currency || "EUR") === "EUR"), egpC = ke.filter(e => e.currency === "EGP");
    const cEUR = eurC.reduce((a, e) => a + num(e.amount), 0), cEGP = egpC.reduce((a, e) => a + num(e.amount), 0), cEGPe = egpC.reduce((a, e) => a + toEUR(e.amount, e.currency, e.rate), 0);
    const kp = db.purchases.filter(p => p.paidBy === k), prodG = sum(kp, pEGP), cEURg = sum(eurC, eEGP);
    const tr = db.transfers.filter(t => t.from === k).sort(byDate).map(t => ({ date: t.date, what: `To ${pname(t.to)}`, sub: [t.method, t.notes].filter(Boolean).join(' · '), amt: num(t.amount), cur: t.currency || 'EUR', rate: t.rate, eur: toEUR(t.amount, t.currency, t.rate), egp: toEGP(t.amount, t.currency || 'EUR', t.rate, t.date), edit: 'transfers:' + t.id }));
    return `<section class="pcard"><header class="phead">${pill(k)}<span class="sp"></span><span class="ptot"><span>Paid for the business</span>${two(prodT + expT, prodG + cEURg + cEGP)}</span></header>
      <div class="pbreak"><div><span>Products</span><small>paid in €</small><b>${fEUR(prodT)}</b><em>≈ ${fEGP(prodG)}</em></div><div><span>Costs</span><small>paid in €</small><b>${fEUR(cEUR)}</b><em>≈ ${fEGP(cEURg)}</em></div>${cEGP ? `<div><span>Costs</span><small>paid in EGP</small><b>${fEGP(cEGP)}</b><em>≈ ${fEUR(cEGPe)}</em></div>` : ''}</div>
      ${groups.join('') || '<p class="empty">Nothing paid yet.</p>'}
      ${tr.length ? `<div class="psep">Transfers to ${esc(pname(PEOPLE.find(p => p !== k)))} <span class="note">· settling up, not counted above</span></div>${group('Transfers sent', '', tr)}` : ''}</section>`;
  }).join('');
  return `<div class="toolbar">${personFilter()}${resetBtn('person')}</div><div class="pgrid">${cards}</div>`;
}
function ledgerAll(R) {
  const rows = ledgerRows(R).filter(r => (!UI.person || r.who === UI.person || r.to === UI.person) && (!UI.type || r.dir === UI.type) && match(r.type, r.desc, r.place, r.how));
  const flow = { in: ['Money in', 'ok'], out: ['Money out', 'bad'], pending: ['Owed by customer', 'warn'], move: ['Between you', ''], loss: ['Written off', 'warn'] };
  const lossBar = R.lossEUR > 0.005 ? totBar([['Damaged / lost', fEUR(R.dmgEUR)], ['Gifts / samples', fEUR(R.giftEUR)], ['Written off at cost', fEUR(R.lossEUR)], ...PEOPLE.map(k => [pname(k) + ' carries', fEUR(R.person[k].lossShare)])], 1) : '';
  return lossBar + `<div class="toolbar">${search('Search everything')}${personFilter()}<select data-ui="type"><option value="">All movements</option>${Object.entries(flow).map(([k, [l]]) => `<option value="${k}"${UI.type === k ? ' selected' : ''}>${l}</option>`).join('')}</select>${resetBtn("q", "person", "type")}<button class="btn sm ghost" data-act="csv">Export CSV</button></div>
  <div class="tablewrap"><table class="t"><thead><tr><th>When</th><th>What</th><th>Who</th><th>Where</th><th>How</th><th class="num">How much</th><th class="num">In €</th><th>Flow</th><th></th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${fDate(r.date)}</td><td><b>${esc(r.type)}</b><span class="sub">${esc(r.desc)}</span></td><td>${pill(r.who)}${r.to ? ' → ' + pill(r.to) : ''}</td><td>${esc(r.place || '')}</td><td>${esc(r.how || '')}</td>
    <td class="num">${fAmt(r.amt, r.cur)}</td><td class="num ${r.dir === 'in' ? 'in-amt' : r.dir === 'out' ? 'out-amt' : ''}">${r.dir === 'out' ? '−' : r.dir === 'in' ? '+' : ''}${fEUR(r.eur)}</td>
    <td><span class="pill ${flow[r.dir][1]}">${flow[r.dir][0]}</span></td><td class="acts"><button class="ib" data-edit="${r.coll}:${r.id}">${PENCIL}</button></td></tr>`).join('') || '<tr><td colspan="9" class="empty">Nothing recorded yet.</td></tr>'}
  </tbody></table></div>`;
}
V.ledger.csv = () => {
  const R = calc();
  downloadCSV('shanta-ledger-' + today() + '.csv', [['Date', 'Type', 'Description', 'Who', 'To', 'Where', 'How', 'Amount', 'Currency', 'EUR', 'Flow']]
    .concat(ledgerRows(R).map(r => [r.date, r.type, r.desc, pname(r.who), r.to ? pname(r.to) : '', r.place, r.how, num(r.amt).toFixed(2), r.cur, r.eur.toFixed(2), r.dir])));
};

V.settings = () => {
  const s = db.settings;
  const f = (k, l, t = 'text', extra = '', hint = '') => `<div class="f"><label>${l}</label><input data-set="${k}" type="${t === "number" ? "text" : t}"${t === "number" ? " inputmode=\"decimal\" data-num=\"1\"" : ""} value="${esc(s[k])}" ${extra}>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
  return `<div class="grid2 settings"><div class="card"><h3>The two of you</h3>
    ${partnersHTML(f)}
    ${f('meShare', `${esc(s.meName)}’s share of the profit (%)`, 'number', 'min="0" max="100" step="1"', `${esc(s.friendName)} gets ${100 - num(s.meShare)}%`)}
    <div class="fgrid">${f('cityDE', 'Default place to buy')}${f('cityEG', 'Default city for sales')}</div></div>
  <div class="card"><h3>Money & stock</h3>
    <div class="f"><label>Today’s rate: EGP for €1</label><div class="raterow"><input data-set="rate" type="text" inputmode="decimal" data-num="1" step="0.01" value="${esc(s.rate)}"><button type="button" class="btn sm ghost" data-act="fx">↻ Live rate</button></div><span class="hint" id="fx_hint">${fxHint()}</span></div>
    <div class="f chk"><input type="checkbox" id="fx_auto" data-set="rateAuto"${s.rateAuto !== false ? ' checked' : ''}><label for="fx_auto">Update the rate from the internet once a day</label></div>
    ${f('targetMargin', 'Target markup on cost (%)', 'number', 'step="1"', 'Used for the suggested selling price.')}
    ${f('packagingPct', 'Packaging added to content weight (%)', 'number', 'step="1" min="0"', 'Receipts only show the net content. This much is added for bottle, jar and box when splitting shipping by weight.')}
    ${shipInfoHTML()}
    ${f('lowStock', 'Warn when stock is at or below', 'number', 'step="1"')}</div>
  <div class="card"><h3>Barcode search</h3>
    <div class="f"><label>dm search relay address</label><div class="raterow"><input data-set="dmProxy" type="url" dir="ltr" autocomplete="off" placeholder="https://shanta-dm.….workers.dev" value="${esc(s.dmProxy || '')}"><button type="button" class="btn sm ghost" data-act="dmtest">Test</button></div>
    <span class="hint">dm’s product search only answers dm’s own website, so “Find barcodes” asks it through a small relay on your free Cloudflare account. Without it, only Open Beauty Facts and Open Food Facts are searched.</span></div></div>
  <div class="card"><h3>Backup & sync</h3><div class="filebox" id="filebox"></div>
    <p class="note">${canFS() ? 'Data is written straight to a <code>.json</code> file on your disk. Pick it once with “Save as…”; after that every change is saved to it automatically. A backup copy also stays in this browser.' : 'This browser can’t write to files directly, so use “Download backup” to save a <code>.json</code> file and “Import” to load it again.'}</p>
    <div class="f chk"><input type="checkbox" id="as" data-set="autosave"${s.autosave ? ' checked' : ''}><label for="as">Save to the file automatically after every change</label></div>
    <details class="admin" id="lcopies"><summary>Copies on this device</summary><p class="note">One a day for the last 7 days, plus one whenever entries are left out of the shared ledger. Download one to keep it, or open it with “Restore from file”.</p><div class="lclist"><p class="note">Loading…</p></div></details>
    <div class="topact" style="margin-top:10px"><button class="btn" data-act="saveas">Save as…</button><button class="btn ghost" data-act="open">Open file</button><button class="btn ghost" data-act="download">Download backup</button><button class="btn ghost" data-act="import">Restore from file</button></div></div>
  ${Cloud.settingsHTML()}
  <div class="card"><h3>Start over</h3><p class="note">Sample data shows how a full cycle looks. Before anything is cleared or replaced, a full backup is made: in the cloud when you are signed in (open it from the list above), otherwise as a downloaded file.</p>
    <div class="topact"><button class="btn ghost" data-act="demo">Load sample data</button><button class="btn terra" data-act="reset">Clear all data</button></div></div></div>`;
};

/* ---------- how shipping is split (info box) ---------- */
function shipInfoHTML(open) {
  const p = num(db.settings.packagingPct), ex = 200 * (1 + p / 100);
  return `<details class="howto"${open ? ' open' : ''}><summary><span class="ii">i</span> How shipping costs are split over a box</summary>
    <div class="howto-b">
      <p>Each box’s costs (shipping, customs and anything else added with “+ Cost”) are shared by its products <b>by weight</b>:</p>
      <div class="formula"><span>Shipping weight</span> = content weight × (1 + ${p}% packaging)<br>
        <span>Product’s share</span> = box costs × its shipping weight ÷ total shipping weight of the box<br>
        <span>Cost incl. shipping</span> = purchase price + its share</div>
      <p><b>Example:</b> a 200 g cream ships as ${fG(ex)} (200 g + ${p}%). In a box of 10 kg with €50 shipping it carries €50 × ${fG(ex)} ÷ 10 kg = <b>${fEUR(50 * ex / 10000)}</b>.</p>
      <ul>
        <li><b>Content weight</b> comes from the receipt (“150 ml”, “200g”, “1,5kg”; 1 ml counts as 1 g). You can change it on each purchase.</li>
        <li><b>Packaging</b> (bottle, jar, box) isn’t on the receipt, so ${p}% is added. Change it in Settings → Money &amp; stock.</li>
        <li><b>No weight known</b> (e.g. tablets sold by count): it is estimated from the price, using the box’s average grams per euro. These show “est.”.</li>
        <li><b>Weighed box:</b> if you enter the packed box’s weight on the shipment, products without a weight share what is left after the known ones (shown as “from box”) instead of being estimated. If every product has a weight, the card suggests a better packaging %.</li>
        <li><b>A box with no weights at all</b> (and not weighed) is split by purchase price instead.</li>
        <li>Whoever paid the box costs gets them back in the same proportion as its products are sold.</li>
      </ul>${missingW().length ? `<button class="btn sm" data-act="fillw">Read weights from product names for ${missingW().length} older purchase${missingW().length === 1 ? '' : 's'}</button>` : ''}</div></details>`;
}
const missingW = () => db.purchases.filter(p => !num(p.netG) && parseWeightG(p.product));

/* ---------- deleting a box: keep, move or delete its products and costs ---------- */
function bdlg() {
  let d = $('#bdlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'bdlg'; d.innerHTML = '<div id="bbody"></div>'; document.body.appendChild(d); }
  return d;
}
function openShipDelete(id) {
  const sh = db.shipments.find(s => s.id === id); if (!sh) return;
  const items = db.purchases.filter(p => p.shipmentId === id), costs = db.expenses.filter(e => e.shipmentId === id);
  if (!items.length && !costs.length) {
    if (confirm(`Delete ${sh.name}? It has no products or costs.`)) { db.shipments = db.shipments.filter(s => s.id !== id); commit(); toast('Box deleted'); }
    return;
  }
  const ids = new Set(items.map(p => p.id)), sold = db.sales.filter(s => ids.has(s.purchaseId));
  const others = db.shipments.filter(s => s.id !== id).sort(byDate);
  const units = items.reduce((a, p) => a + num(p.qty), 0);
  const value = items.reduce((a, p) => a + num(p.qty) * num(p.unitCost), 0);
  const costEUR = costs.reduce((a, e) => a + toEUR(e.amount, e.currency, e.rate), 0);
  const d = bdlg();
  $("#bbody").innerHTML = `<div class="rhead"><div><h2>Delete ${esc(sh.name)}</h2>
      <p class="lead">This box has <b>${items.length} product line${items.length === 1 ? '' : 's'}</b> (${units} units, ${fEUR(value)})${costs.length ? ` and <b>${costs.length} cost${costs.length === 1 ? '' : 's'}</b> (${fEUR(costEUR)})` : ''}${sold.length ? `. ${sold.length} sale line${sold.length === 1 ? ' is' : 's are'} recorded for its products.` : '.'} What should happen to them?</p></div>
      <button type="button" class="ib" data-b="close" title="Close">✕</button></div>
    <div class="bopts">
      <label class="bopt"><input type="radio" name="bmode" value="keep" checked><span><b>Keep them, unassigned</b>
        <span class="note">Products show as “Not shipped”, costs become general expenses.</span></span></label>
      <label class="bopt${others.length ? '' : ' off'}"><input type="radio" name="bmode" value="move"${others.length ? '' : ' disabled'}><span><b>Move them to another box</b>
        <span class="note">${others.length ? 'Products and costs go to the box you pick; its cost split is recalculated.' : 'There is no other box yet. Create one first.'}</span>
        ${others.length ? `<select id="b_target">${others.map(s => `<option value="${s.id}">${esc(s.name)} · ${esc(s.status)}</option>`).join('')}</select>` : ''}</span></label>
      <label class="bopt${sold.length ? ' off' : ''}"><input type="radio" name="bmode" value="all"${sold.length ? ' disabled' : ''}><span><b>Delete them too</b>
        <span class="note">${sold.length ? 'Not possible: some of these products have sales. Delete those sales first, or move the products to another box.' : `Removes the box, its products and its costs. A backup is made first (${Cloud.on() ? 'in the cloud, listed under Settings' : 'downloaded as a file'}).`}</span></span></label>
    </div>
    <div class="err" id="b_err" hidden></div>
    <div class="mact"><button type="button" class="btn ghost" data-b="close">Cancel</button><button type="button" class="btn terra" data-b="go" data-id="${id}">Delete box</button></div>`;
  if (!d.open) d.showModal();
}
async function runShipDelete(id, btn) {
  const sh = db.shipments.find(s => s.id === id); if (!sh) return bdlg().close();
  const mode = (document.querySelector('input[name="bmode"]:checked') || {}).value || 'keep';
  const err = m => { const e = $('#b_err'); e.textContent = m; e.hidden = false; btn.disabled = false; btn.textContent = 'Delete box'; };
  btn.disabled = true;
  if (mode === 'move') {
    const to = $('#b_target').value, target = db.shipments.find(s => s.id === to);
    if (!target) return err('Pick a box to move to.');
    db.purchases.forEach(p => { if (p.shipmentId === id) p.shipmentId = to; });
    db.expenses.forEach(e => { if (e.shipmentId === id) e.shipmentId = to; });
    db.shipments = db.shipments.filter(s => s.id !== id);
    commit(); bdlg().close(); return toast(`${sh.name} deleted; its contents moved to ${target.name}`);
  }
  if (mode === 'all') {
    btn.textContent = 'Saving a backup…';
    try {
      if (Cloud.on()) {
        await Cloud.sync();
        if (Cloud.state !== 'ok') return err('Couldn’t reach the cloud to make a backup, so nothing was deleted. ' + Cloud.msg);
        await Cloud.snapshot(`Automatic backup before deleting ${sh.name} with its products`);
      } else downloadJSON();
    } catch (x) { return err(x.message || 'The backup failed, so nothing was deleted.'); }
    const ids = new Set(db.purchases.filter(p => p.shipmentId === id).map(p => p.id));
    if (db.sales.some(s => ids.has(s.purchaseId))) return err('Sales were added for these products meanwhile, so nothing was deleted.');
    db.purchases = db.purchases.filter(p => !ids.has(p.id));
    db.expenses = db.expenses.filter(e => e.shipmentId !== id);
    db.shipments = db.shipments.filter(s => s.id !== id);
    commit(); bdlg().close(); return toast(`${sh.name} deleted with ${ids.size} products. A backup was saved first.`);
  }
  SCHEMAS.shipments.onDelete(sh);
  db.shipments = db.shipments.filter(s => s.id !== id);
  commit(); bdlg().close(); toast(`${sh.name} deleted; its contents are unassigned`);
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-del^="shipments:"]');
  if (t) { e.stopImmediatePropagation(); e.preventDefault(); return openShipDelete(t.dataset.del.split(':')[1]); }
  const b = e.target.closest('[data-b]'); if (!b) return;
  if (b.dataset.b === 'close') bdlg().close();
  if (b.dataset.b === 'go') runShipDelete(b.dataset.id, b);
}, true);
/* ---------- damaged / lost and gifts: stock that left without money, shared by the profit split ---------- */
function lossCard(R) {
  const recs = R.lossRecs.slice().sort((a, b) => (b.x.date || '').localeCompare(a.x.date || ''));
  if (!recs.length) return '';
  const kindName = k => k === 'gift' ? 'Gift / sample' : 'Damaged / lost';
  const units = k => recs.filter(r => (r.x.kind === 'gift') === (k === 'gift')).reduce((a, r) => a + r.q, 0);
  const row = (label, eur, egp, n) => eur > 0.005 ? `<li><span>${label}<span class="sub note">${n} unit${n === 1 ? '' : 's'} · ${fEGP(egp)}</span></span><span class="r">${fEUR(eur)}</span></li>` : '';
  return `<div class="grid2" style="margin-top:18px">
    <div class="card"><h3>Damaged, lost &amp; gifts</h3>
      <p class="note">Stock that left without any money. Its cost goes back to whoever paid it and comes out of the profit, so you share it by the profit split.</p>
      <ul class="mini">${row('Damaged / lost', R.dmgEUR, R.dmgEGP0, units('dmg'))}${row('Gifts / samples', R.giftEUR, R.giftEGP0, units('gift'))}
        <li class="lossTot"><span><b>Total at cost</b><span class="sub note">${fEGP(R.lossEGP0)} at the rates paid</span></span><span class="r"><b>${fEUR(R.lossEUR)}</b></span></li></ul>
      <h3 class="lossh">Carried by each of you</h3>
      <ul class="mini">${PEOPLE.map(k => `<li><span>${pill(k)}<span class="sub note">${Math.round(R.person[k].shareRatio * 100)}% profit share · ${fEGP(R.person[k].lossShareEGP)}</span></span><span class="r">${fEUR(R.person[k].lossShare)}</span></li>`).join('')}</ul></div>
    <div class="card"><h3>Latest damaged, lost &amp; gifts</h3><ul class="mini">${recs.slice(0, 8).map(r => `<li><span>${esc(r.l.p.product)} ×${r.q}<span class="sub note">${fDate(r.x.date)} · ${kindName(r.x.kind)}${r.x.customer ? ' · <span class="notr">' + esc(r.x.customer) + '</span>' : ''}</span></span><span class="r">${fEUR(r.q * r.l.landed)}</span></li>`).join('')}</ul></div>
  </div>`;
}

/* "The two of you": one row per partner, by place, with the email they sign in with */
function partnersHTML(f) {
  const s = db.settings, w = whoAmI(), me = signedEmail();
  const row = (p, place) => `<div class="partner ${p}"><div class="phead"><span class="pill ${p}">${esc(place)}</span>${w === p ? '<span class="youtag">You</span>' : ''}</div>
    <div class="fgrid">${f(p === 'me' ? 'meName' : 'friendName', 'Name')}${f(p === 'me' ? 'meEmail' : 'friendEmail', 'Sign-in email', 'email', 'autocapitalize="none" autocomplete="off" spellcheck="false" dir="ltr"')}</div></div>`;
  const note = !me ? '' : w ? `<p class="note">Signed in here as <b>${esc(me)}</b>: ${esc(pname(w))}, in ${PLACE[w]}.</p>`
    : `<p class="note warn">This device is signed in as <b>${esc(me)}</b>, which isn’t linked to either partner yet. Type it as the sign-in email of the right person below.</p>`;
  return `${note}${row('me', 'In Germany · buys and ships')}${row('friend', 'In Egypt · sells')}`;
}
/* link the emails already known (the rules' list, the one signed in here) to the names they match
   (wissa.azmy@… → Wissa), only where it's unambiguous; never changes an email someone typed */
function linkPartnerEmails() {
  const s = db.settings;
  const list = [...new Set([...(s.adminEmails || []), signedEmail()].map(e => String(e || '').trim().toLowerCase()).filter(e => e.includes('@')))];
  const key = n => String(n || '').toLowerCase().replace(/[^a-z]/g, '');
  const hit = n => { const k = key(n); return k.length >= 3 ? list.filter(e => key(e.split('@')[0]).startsWith(k)) : []; };
  const a = s.meEmail ? [] : hit(s.meName), b = s.friendEmail ? [] : hit(s.friendName);
  let changed = false;
  if (a.length === 1 && a[0] !== pemail('friend') && a[0] !== b[0]) { s.meEmail = a[0]; changed = true; }
  if (b.length === 1 && b[0] !== pemail('me')) { s.friendEmail = b[0]; changed = true; }
  return changed;
}

/* type the content weight of products that have none (estimated from price or shared from the weighed box).
   One field per product in the box; the same product without a weight in other boxes gets it too */
const wKey = p => [String(p.brand || '').trim().toLowerCase(), String(p.product || '').trim().toLowerCase(), normEan(p.ean || '')].join('|');
let WLIST = new Set();
function openWeights(list, title) {
  WLIST = new Set(list.map(p => p.id));
  const groups = new Map();
  list.filter(p => !(num(p.netG) > 0)).forEach(p => { const k = wKey(p); (groups.get(k) || groups.set(k, []).get(k)).push(p); });
  if (!groups.size) return toast('Every product here already has a weight.');
  let d = $('#wdlg'); if (!d) { d = document.createElement('dialog'); d.id = 'wdlg'; d.className = 'sdialog'; document.body.appendChild(d); }
  const rows = [...groups.entries()].map(([k, ps], i) => { const p = ps[0], u = ps.reduce((t, x) => t + num(x.qty), 0);
    return `<tr><td><b>${esc(p.product)}</b><span class="sub">${esc(p.brand || '')} · ${u} unit${u === 1 ? '' : 's'}</span></td>
      <td class="num"><input type="number" inputmode="decimal" min="0" step="1" placeholder="g" data-wk="${esc(k)}" aria-label="Content per unit in g or ml"${i === 0 ? ' autofocus' : ''}></td></tr>`; }).join('');
  d.innerHTML = `<form method="dialog" class="sdbody" id="wform"><h2>${esc(title)}</h2>
    <p class="note">Content per unit from the label, in g or ml (1 ml counts as 1 g); ${num(db.settings.packagingPct)}% packaging is added. Leave a field empty to keep the estimate.</p>
    <div class="tablewrap"><table class="t"><tbody>${rows}</tbody></table></div>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="w_all" checked> Also for the same product in other boxes</label>
    <div class="mact"><button type="button" class="btn ghost" data-wclose="">Cancel</button><button type="submit" class="btn">Save weights</button></div></form>`;
  d.showModal();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-weights]');
  if (b) { const s = db.shipments.find(x => x.id === b.dataset.weights); return openWeights(db.purchases.filter(p => p.shipmentId === b.dataset.weights), 'Weights · ' + (s ? s.name : '')); }
  const one = e.target.closest('[data-weightp]');
  if (one) { e.stopPropagation(); const p = db.purchases.find(x => x.id === one.dataset.weightp); return p && openWeights([p], 'Weight · ' + p.product); }
  if (e.target.closest('[data-wclose]')) $('#wdlg').close();
}, true);
document.addEventListener('submit', e => {
  if (e.target.id !== 'wform') return;
  e.preventDefault();
  const all = $('#w_all').checked, set = {};
  e.target.querySelectorAll('[data-wk]').forEach(i => { const g = Math.round(num(i.value)); if (g > 0) set[i.dataset.wk] = g; });
  if (!Object.keys(set).length) { $('#wdlg').close(); return; }

  let n = 0;
  db.purchases.forEach(p => { const k = wKey(p); if (set[k] && !(num(p.netG) > 0) && (all || WLIST.has(p.id))) { p.netG = set[k]; n++; } });
  $('#wdlg').close(); commit();
  toast(`Weight saved for ${n} purchase${n === 1 ? '' : 's'}. Shipping is split again.`);
});
