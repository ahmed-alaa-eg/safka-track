'use strict';
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const STATUS = {declined1:'ملغي', declined2:'ملغي', cancel:'ملغي', cancelled:'ملغي', pending:'معلق',
  preparing:'جار التحضير', printing:'جار الطباعة', shipped:'تم الشحن', delivered:'تم التوصيل',
  collected:'تم التحصيل', returned1:'مرتجع', returned2:'مرتجع'};

const state = { data: null, range: 'today' };
const $ = (id) => document.getElementById(id);

const ar = (n) => Number(n || 0).toLocaleString('ar-EG');
const dLabel = (iso) => {
  const d = new Date(iso + 'T12:00:00');
  return d.getDate() + ' ' + MONTHS[d.getMonth()];
};

function dayIndexByDate(date) {
  if (!state.data) return -1;
  return state.data.days.findIndex((d) => d.date === date);
}

function emptyRange(label) {
  return { label: label, orders: 0, units: 0, cancelled: 0, products: [], cancelledProducts: [], has: false };
}

function rangeData() {
  const days = state.data.days;
  const n = days.length;
  if (state.range === 'today') {
    const d = days[n - 1];
    return { label: dLabel(d.date), orders: d.orders, units: d.units, cancelled: d.cancelled,
      products: d.products || [], cancelledProducts: d.cancelled_products || [], has: true, dayCount: 1 };
  }
  if (state.range === 'yesterday') {
    if (n < 2) return emptyRange('أمس');
    const d = days[n - 2];
    return { label: dLabel(d.date), orders: d.orders, units: d.units, cancelled: d.cancelled,
      products: d.products || [], cancelledProducts: d.cancelled_products || [], has: true, dayCount: 1 };
  }
  // last 7 days
  const slice = days.slice(Math.max(0, n - 7));
  const agg = { label: slice.length ? dLabel(slice[0].date) + ' – ' + dLabel(slice[slice.length - 1].date) : '',
    orders: 0, units: 0, cancelled: 0, products: [], cancelledProducts: [], has: slice.length > 0, dayCount: slice.length };
  const byName = new Map();
  const byNameC = new Map();
  for (const d of slice) {
    agg.orders += d.orders; agg.units += d.units; agg.cancelled += d.cancelled;
    for (const p of (d.products || [])) {
      const cur = byName.get(p.name) || { name: p.name, orders: 0, units: 0, cancelled: 0 };
      cur.orders += p.orders; cur.units += p.units; byName.set(p.name, cur);
    }
    for (const p of (d.cancelled_products || [])) {
      const cur = byNameC.get(p.name) || { name: p.name, orders: 0, units: 0, cancelled: 0 };
      cur.cancelled += p.cancelled; byNameC.set(p.name, cur);
    }
  }
  agg.products = [...byName.values()].sort((a, b) => b.units - a.units || b.orders - a.orders);
  agg.cancelledProducts = [...byNameC.values()];
  return agg;
}

function previousRange() {
  const days = state.data.days;
  const n = days.length;
  if (state.range === 'today') return n >= 2 ? days[n - 2] : null;
  if (state.range === 'yesterday') return n >= 3 ? days[n - 3] : null;
  const slice = days.slice(Math.max(0, n - 14), Math.max(0, n - 7));
  if (!slice.length) return null;
  return slice.reduce((a, d) => ({ orders: a.orders + d.orders, units: a.units + d.units }),
    { orders: 0, units: 0 });
}

function productRow(p, max) {
  const pct = max > 0 ? Math.max(6, Math.round((p.units / max) * 100)) : 0;
  return '<div class="row">' +
    '<div class="line1"><span class="pname">' + esc(p.name) + '</span>' +
    '<span class="pnum">' + ar(p.units) + '</span></div>' +
    '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
    '<div class="meta">' + ar(p.orders) + ' طلب' + (p.units > p.orders ? ' · ' + ar(p.units) + ' قطعة' : '') + '</div>' +
    '</div>';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function render() {
  const view = $('view');
  if (!state.data) return;
  const r = rangeData();
  const prev = previousRange();
  let html = '';

  const top = r.products[0];
  const max = r.products.length ? Math.max.apply(null, r.products.map((p) => p.units)) : 0;

  html += '<div class="card">';
  html += '<div class="hero">';
  html += '<div class="stat"><div class="big">' + ar(r.orders) + '<small>طلب</small></div>' +
    '<span style="font-size:12.5px;color:var(--muted);margin-top:6px">' + esc(r.label) + '</span></div>';
  html += '<div class="stat"><b>' + ar(r.units) + '</b><span>قطعة</span></div>';
  if (r.cancelled > 0) html += '<span class="pill warn">ملغي: ' + ar(r.cancelled) + '</span>';
  else html += '<span class="pill ok">مفيش ملغي</span>';
  html += '</div>';

  if (prev) {
    const diff = r.orders - prev.orders;
    let txt;
    if (prev.orders === 0 && r.orders === 0) txt = 'زي أمس: مفيش طلبات في الاتنين';
    else if (prev.orders === 0) txt = 'أمس مكانش فيه طلبات — النهاردة <b>' + ar(r.orders) + '</b>';
    else if (diff === 0) txt = 'زي الفترة اللي قبلها بالظبط (<b>' + ar(prev.orders) + '</b> طلب)';
    else if (diff > 0) txt = 'أعلى من الفترة اللي قبلها بـ <b>' + ar(diff) + '</b> طلب';
    else txt = 'أقل من الفترة اللي قبلها بـ <b>' + ar(-diff) + '</b> طلب';
    html += '<div class="cmp">' + txt + '</div>';
  }
  html += '</div>';

  if (top) {
    html += '<div class="card"><h2>أعلى منتج</h2><div class="top">' +
      '<div class="name">' + esc(top.name) + '</div>' +
      '<div class="n">' + ar(top.units) + '<span style="font-size:14px;color:var(--muted)"> قطعة</span></div>' +
      '</div><div class="meta" style="font-size:12px;color:var(--muted);margin-top:6px">' +
      ar(top.orders) + ' طلب في الفترة دي</div></div>';
  }

  html += '<div class="card"><h2>المنتجات (' + ar(r.products.length) + ')</h2>';
  if (!r.products.length) {
    html += '<div class="empty"><b>مفيش طلبات في الفترة دي</b>' +
      (r.cancelled ? 'في ' + ar(r.cancelled) + ' طلب ملغي بس.' : 'أول ما يوصل أوردر هيظهر هنا.') + '</div>';
  } else {
    html += '<div class="rows">' + r.products.map((p) => productRow(p, max)).join('') + '</div>';
  }
  if (r.cancelledProducts && r.cancelledProducts.length) {
    html += '<div class="meta" style="font-size:12px;color:var(--muted);margin-top:12px">ملغي: ' +
      r.cancelledProducts.map((p) => esc(p.name) + ' (' + ar(p.cancelled) + ')').join(' · ') + '</div>';
  }
  html += '</div>';

  view.innerHTML = html;
}

function renderFreshness() {
  const gen = state.data && state.data.generated_at;
  if (!gen) return;
  const at = new Date(gen);
  const hours = (Date.now() - at.getTime()) / 3600000;
  const stamp = at.toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  const stale = hours > 26;
  $('dot').className = 'dot' + (stale ? ' stale' : '');
  $('freshText').textContent = 'آخر تحديث: ' + stamp + (stale ? ' — البيانات قديمة، اضغط تحديث' : '');
  const lo = state.data.last_order;
  $('lastOrder').textContent = lo
    ? 'آخر أوردر: ' + dLabel(lo.date) + ' — ' + (lo.items || []).map((i) => i.name + ' ×' + i.qty).join(' + ') +
      ' (' + (STATUS[lo.status] || lo.status) + ')'
    : '';
}

async function load(bust) {
  try {
    const res = await fetch('data.json' + (bust ? '?t=' + Date.now() : ''), { cache: 'no-store' });
    if (!res.ok) throw new Error('http ' + res.status);
    state.data = await res.json();
    renderFreshness();
    render();
  } catch (e) {
    $('view').innerHTML = '<div class="err">مش قادر أقرا بيانات صفقة دلوقتي (' + esc(e.message) +
      '). جرّب زرار «تحديث»، ولو كرر معاك قول لـ Instinct.</div>';
    $('freshText').textContent = 'البيانات مش متاحة';
    $('dot').className = 'dot stale';
  }
}

$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  state.range = b.dataset.range;
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === b));
  render();
});
$('refresh').addEventListener('click', () => load(true));

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
load(false);
