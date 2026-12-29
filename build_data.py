#!/usr/bin/env python3
"""Collector JSON -> public data.json for the PWA (counts only: no money, no customer data)."""
import json, sys

src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf-8'))
if not d.get('ok'):
    raise SystemExit('collector error: %s' % d.get('error'))

def p_public(p):
    return {
        'name': p['name'],
        'orders': p.get('valid_orders', 0),
        'units': p.get('valid_units', 0),
        'cancelled': p.get('cancelled', 0),
    }

days = []
for day in d['days']:
    days.append({
        'date': day['date'],
        'orders': day.get('valid_orders', 0),
        'units': day.get('valid_units', 0),
        'cancelled': day.get('cancelled', 0),
        'products': [p_public(p) for p in day.get('products', []) if p.get('valid_orders', 0) > 0],
        'cancelled_products': [p_public(p) for p in day.get('products', []) if p.get('valid_orders', 0) == 0 and p.get('cancelled', 0) > 0],
    })

lo = d.get('last_order')
out = {
    'generated_at': d['generated_at'],
    'tz': d['tz'],
    'today': d['today'],
    'days': days,
    'window_products': [p_public(p) for p in d.get('window_products', []) if p.get('valid_orders', 0) > 0],
    'last_order': None if not lo else {
        'date': lo['date'], 'status': lo['status'], 'cancelled': lo.get('cancelled', False),
        'items': lo.get('items', []),
    },
}
json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('wrote', dst, 'days:', len(days), 'today:', out['today'])
