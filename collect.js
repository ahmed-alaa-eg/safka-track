// Safka product/order tracker - in-page collector (runs inside the aff.safka-eg.com page context)
// Requires: window.__SAFKA_ARGS = { days: N }   (N = how many local days back, 1 = today only)
// Returns: JSON string with per-day and per-product aggregation on Africa/Cairo local days.
// Counters: valid_* exclude cancelled/returned orders; orders/units/commission are the raw totals.
const A = window.__SAFKA_ARGS || { days: 1 };
const TZ = 'Africa/Cairo';
const token = localStorage.getItem('authToken');
if (!token) return JSON.stringify({ error: 'no_auth_token' });

const localDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

const todayStr = localDate(new Date().toISOString());
const nDays = Math.max(1, Math.min(90, A.days || 1));
const dayList = [];
for (let i = nDays - 1; i >= 0; i--) {
  const d = new Date(todayStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - i);
  dayList.push(d.toISOString().slice(0, 10));
}
const daySet = new Set(dayList);

const since = new Date(dayList[0] + 'T12:00:00Z');
since.setUTCDate(since.getUTCDate() - 2);
const filter = JSON.stringify({ created_at: { $gte: since.toISOString().slice(0, 10) } });

const API = 'https://api.safka-eg.com/api/v1/orders/get_orders';
const size = 200;
let page = 1, pages = 1, orders = [], itemsCount = null;
while (page <= pages && page <= 25) {
  const url = API + '?page=' + page + '&size=' + size + '&query=&queryPhone=&totalOrders=true&filter=' + encodeURIComponent(filter);
  const r = await fetch(url, { headers: { Authorization: token, Accept: 'application/json' } });
  if (!r.ok) return JSON.stringify({ error: 'http_' + r.status, page: page });
  const j = await r.json();
  pages = j.pages || 1;
  itemsCount = j.itemsCount;
  for (const o of (j.data || [])) orders.push(o);
  page++;
}

const CANCEL_RE = /declin|cancel|ملغ|return|مرتجع/i;
const isCancelled = (s) => CANCEL_RE.test(String(s || ''));

const blank = () => ({ orders: 0, cancelled: 0, units: 0, commission: 0, total: 0, valid_orders: 0, valid_units: 0, valid_commission: 0, valid_total: 0 });
const days = {};
for (const d of dayList) days[d] = Object.assign({ date: d, products: {} }, blank());

const productsWindow = {};
let lastOrder = null;

for (const o of orders) {
  const created = o.created_at || '';
  const d = localDate(created);
  if (!daySet.has(d)) continue;
  const bucket = days[d];
  const cancelled = isCancelled(o.status);
  const commission = Number(o.commission || 0);
  const items = Array.isArray(o.items) ? o.items : [];
  const orderUnits = items.reduce((s, i) => s + Number(i.qty || 0), 0);
  const orderSale = items.reduce((s, i) => s + Number(i.total_sale_price || 0), 0) || Number(o.total || 0);

  bucket.orders += 1;
  bucket.units += orderUnits;
  bucket.total += Number(o.total || 0);
  bucket.commission += commission;
  if (cancelled) {
    bucket.cancelled += 1;
  } else {
    bucket.valid_orders += 1;
    bucket.valid_units += orderUnits;
    bucket.valid_total += Number(o.total || 0);
    bucket.valid_commission += commission;
  }

  for (const i of items) {
    const name = (i.product && i.product.name) || 'منتج غير معروف';
    const qty = Number(i.qty || 0);
    const sale = Number(i.total_sale_price || 0);
    const share = orderSale > 0 ? (sale / orderSale) : (1 / Math.max(1, items.length));
    for (const target of [bucket.products, productsWindow]) {
      const p = target[name] || (target[name] = { name: name, orders: 0, units: 0, commission: 0, cancelled: 0, valid_orders: 0, valid_units: 0, valid_commission: 0 });
      p.orders += 1;
      p.units += qty;
      p.commission += commission * share;
      if (cancelled) {
        p.cancelled += 1;
      } else {
        p.valid_orders += 1;
        p.valid_units += qty;
        p.valid_commission += commission * share;
      }
    }
  }
  if (!lastOrder || new Date(created) > new Date(lastOrder.created_at)) {
    lastOrder = { created_at: created, date: d, status: o.status, cancelled: cancelled, serial: o.serial_number || o.key || '', items: items.map(i => ({ name: (i.product && i.product.name) || '', qty: Number(i.qty || 0) })) };
  }
}

// always report the most recent order overall, even when it is outside the window
let latestOrder = lastOrder;
if (!latestOrder) {
  try {
    const r2 = await fetch(API + '?page=1&size=1&query=&queryPhone=&totalOrders=true&filter=' + encodeURIComponent('{}'), { headers: { Authorization: token, Accept: 'application/json' } });
    const j2 = await r2.json();
    const o2 = (j2.data || [])[0];
    if (o2) {
      latestOrder = { created_at: o2.created_at, date: localDate(o2.created_at), status: o2.status, cancelled: isCancelled(o2.status), serial: o2.serial_number || o2.key || '', items: (o2.items || []).map(i => ({ name: (i.product && i.product.name) || '', qty: Number(i.qty || 0) })) };
    }
  } catch (e) {}
}

const round = (n) => Math.round(n * 100) / 100;
const sortProducts = (obj) => Object.values(obj)
  .map(p => ({ name: p.name, orders: p.orders, units: p.units, commission: round(p.commission), cancelled: p.cancelled, valid_orders: p.valid_orders, valid_units: p.valid_units, valid_commission: round(p.valid_commission) }))
  .sort((a, b) => b.valid_units - a.valid_units || b.valid_commission - a.valid_commission || b.orders - a.orders);

const dayArr = dayList.map(d => {
  const o = days[d];
  return Object.assign({}, o, { products: sortProducts(o.products), commission: round(o.commission), total: round(o.total), valid_commission: round(o.valid_commission), valid_total: round(o.valid_total) });
});
const today = dayArr[dayArr.length - 1];
const windowProducts = sortProducts(productsWindow);
const windowTotals = dayArr.reduce((acc, d) => {
  for (const k of ['orders', 'cancelled', 'units', 'commission', 'total', 'valid_orders', 'valid_units', 'valid_commission', 'valid_total']) acc[k] += d[k];
  return acc;
}, { orders: 0, cancelled: 0, units: 0, commission: 0, total: 0, valid_orders: 0, valid_units: 0, valid_commission: 0, valid_total: 0 });

return JSON.stringify({
  ok: true,
  generated_at: new Date().toISOString(),
  tz: TZ,
  today: today.date,
  days: dayArr,
  window_products: windowProducts,
  window_totals: windowTotals,
  last_order: latestOrder,
  api_orders_in_window: itemsCount
});
