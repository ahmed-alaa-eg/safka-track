#!/usr/bin/env bash
# تراك صفقة — تحديث بيانات التطبيق في أمر واحد.
#
# الاستخدام:
#   bash refresh.sh <LEASE_ID> <SAFKA_TAB_ID> [DAYS]
#
# بيعمل إيه: يسحب طلبات صفقة من التاب المفتوح على aff.safka-eg.com، يبني data.json
# (أعداد بس: مفيش فلوس ولا بيانات عملاء)، ويرفعه على ريبو التطبيق من المتصفح نفسه —
# من غير أي توكن أو مفتاح في أي مكان.
set -euo pipefail

L="${1:?LEASE_ID مطلوب}"
T="${2:?TAB_ID مطلوب}"
DAYS="${3:-14}"
OWNER="ahmed-alaa-eg"
REPO="safka-track"
RAW="https://raw.githubusercontent.com/$OWNER/$REPO/main"
OUT="${OUT:-/tmp/safka-data.json}"

say() { printf '%s\n' "$*" >&2; }

say "1/4 سحب الطلبات من صفقة…"
tools web_fetch --url "$RAW/collect.js"    --json | jq -r '.[0].text' > /tmp/safka-collect.js
tools web_fetch --url "$RAW/build_data.py" --json | jq -r '.[0].text' > /tmp/safka-build.py
{ echo "window.__SAFKA_ARGS = {\"days\":$DAYS};"; cat /tmp/safka-collect.js; } \
  | tools cloud_browser execute-js --lease-id="$L" --tab-id="$T" --script-stdin > /tmp/safka-raw.json
if [ "$(jq -r '.ok // false' /tmp/safka-raw.json)" != "true" ]; then
  say "فشل السحب: $(jq -r '.error // "خطأ"' /tmp/safka-raw.json) — غالبًا محتاج تسجيل دخول جديد على صفقة."
  exit 1
fi

say "2/4 بناء data.json…"
python3 /tmp/safka-build.py /tmp/safka-raw.json "$OUT"
say "   اليوم: $(jq -r .today "$OUT") · طلبات النهاردة: $(jq -r '.days[-1].orders' "$OUT")"

say "3/4 رفع الملف على الريبو من المتصفح…"
GH=$(tools cloud_browser create-tab --lease-id="$L" --url "https://github.com/$OWNER/$REPO/upload/main" --json | jq -r '.tab_id')
sleep 5
page=$(tools cloud_browser read-page --lease-id="$L" --tab-id="$GH")
REF=$(printf '%s' "$page" | grep -i 'Choose your files' | grep -o '\[ref=[^]]*\]' | head -1 | tr -d '[]' | cut -d= -f2)
if [ -z "${REF:-}" ]; then
  say "مش لاقي زرار رفع الملفات — الصفحة يمكن محتاجة تسجيل دخول جيتهاب. التاب $GH سايبه مفتوح."
  exit 1
fi
tools cloud_browser upload-file --lease-id="$L" --ref="$REF" --file-path="$OUT" --json > /tmp/safka-upload.json
sleep 2
page=$(tools cloud_browser read-page --lease-id="$L" --tab-id="$GH")
SUM=$(printf '%s' "$page" | grep -i 'Commit summary' | grep -o '\[ref=[^]]*\]' | head -1 | tr -d '[]' | cut -d= -f2)
BTN=$(printf '%s' "$page" | grep -i 'button "Commit changes"' | grep -o '\[ref=[^]]*\]' | head -1 | tr -d '[]' | cut -d= -f2)
[ -n "${SUM:-}" ] && tools cloud_browser form-input --lease-id="$L" --ref="$SUM" \
  --value "data: snapshot $(jq -r .today "$OUT") $(date +%H:%M)" --json > /dev/null
[ -n "${BTN:-}" ] && tools cloud_browser click --lease-id="$L" --ref="$BTN" --json > /dev/null
sleep 8
tools cloud_browser close-tab --lease-id="$L" --tab-id="$GH" --json > /dev/null || true

say "4/4 التطبيق: https://$OWNER.github.io/$REPO/"
say "   الملف المرفوع: $OUT (اليوم $(jq -r .today "$OUT"))"
