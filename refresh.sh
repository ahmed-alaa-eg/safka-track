#!/usr/bin/env bash
# تراك صفقة — تحديث بيانات التطبيق في أمر واحد.
#
# الاستخدام:
# bash refresh.sh <LEASE_ID> <SAFKA_TAB_ID> [DAYS]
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
OUT="${OUT:-/tmp/data.json}"

say() { printf '%s\n' "$*" >&2; }

say "1/5 سحب الطلبات من صفقة…"
tools web_fetch --url "$RAW/collect.js" --json | jq -r '.[0].text' > /tmp/safka-collect.js
tools web_fetch --url "$RAW/build_data.py" --json | jq -r '.[0].text' > /tmp/safka-build.py
{ echo "window.__SAFKA_ARGS = {\"days\":$DAYS};"; cat /tmp/safka-collect.js; } \
 | tools cloud_browser execute-js --lease-id="$L" --tab-id="$T" --script-stdin > /tmp/safka-raw.json
if [ "$(jq -r '.ok // false' /tmp/safka-raw.json)" != "true" ]; then
 say "فشل السحب: $(jq -r '.error // "خطأ"' /tmp/safka-raw.json) — غالبًا محتاج تسجيل دخول جديد على صفقة."
 exit 1
fi

say "2/5 بناء data.json…"
python3 /tmp/safka-build.py /tmp/safka-raw.json "$OUT"
say " اليوم: $(jq -r .today "$OUT") · طلبات النهاردة: $(jq -r '.days[-1].orders' "$OUT")"

say "3/5 نسخ الملف لملفات الوكيل (الرفع بيقرا من هناك)…"
tools workspace put --path "$OUT" --json > /tmp/safka-put.json
if ! jq -e '.content' /tmp/safka-put.json > /dev/null; then
 say "فشل النسخ: $(jq -c . /tmp/safka-put.json)"
 exit 1
fi

# خطوة الرفع نفسها. بترجع 1 لو أي جزء منها متمش، عشان نحاول تاني.
push_data() {
 local GH REF page SUM BTN
 say "4/5 رفع الملف على الريبو من المتصفح…"
 GH=$(tools cloud_browser create-tab --lease-id="$L" --url "https://github.com/$OWNER/$REPO/upload/main" --json | jq -r '.tab_id')
 sleep 6
 page=$(tools cloud_browser read-page --lease-id="$L" --tab-id="$GH")
 REF=$(printf '%s' "$page" | grep -i 'Choose your files' | grep -o '\[ref=[^]]*\]' | head -1 | tr -d '[]' | cut -d= -f2)
 if [ -z "${REF:-}" ]; then
  say "مش لاقي زرار رفع الملفات — تاب جيتهاب يمكن محتاج تسجيل دخول. التاب $GH سايبه مفتوح."
  return 1
 fi
 tools cloud_browser upload-file --lease-id="$L" --ref="$REF" --file-path="$OUT" --json > /tmp/safka-upload.json
 if [ "$(jq -r '.uploaded // false' /tmp/safka-upload.json)" != "true" ]; then
  say "فشل الرفع: $(jq -c . /tmp/safka-upload.json)"
  tools cloud_browser close-tab --lease-id="$L" --tab-id="$GH" --json > /tmp/safka-close.json || true
  return 1
 fi
 sleep 2
 page=$(tools cloud_browser read-page --lease-id="$L" --tab-id="$GH")
 SUM=$(printf '%s' "$page" | grep -i 'textbox "Commit summary"' | grep -o '\[ref=[^]]*\]' | head -1 | tr -d '[]' | cut -d= -f2)
 BTN=$(printf '%s' "$page" | grep -i 'button "Commit changes"' | grep -o '\[ref=[^]]*\]' | head -1 | tr -d '[]' | cut -d= -f2)
 if [ -z "${BTN:-}" ]; then
  say "مش لاقي زرار الكوميت. التاب $GH سايبه مفتوح."
  return 1
 fi
 if [ -n "${SUM:-}" ]; then
  tools cloud_browser form-input --lease-id="$L" --ref="$SUM" \
   --value "data: snapshot $(jq -r .today "$OUT") $(date +%H:%M)" --json > /tmp/safka-summary.json
 fi
 tools cloud_browser click --lease-id="$L" --ref="$BTN" --json > /tmp/safka-commit.json
 sleep 8
 # لو الصفحة لسه على تاب الرفع يبقى الكوميت متمش
 page=$(tools cloud_browser read-page --lease-id="$L" --tab-id="$GH" --format=text)
 if printf '%s' "$page" | grep -q '/upload/'; then
  say "الكوميت متمش (الصفحة لسه على الرفع). آخر صفحة:"
  printf '%s\n' "$page" | head -15 >&2
  tools cloud_browser close-tab --lease-id="$L" --tab-id="$GH" --json > /tmp/safka-close.json || true
  return 1
 fi
 tools cloud_browser close-tab --lease-id="$L" --tab-id="$GH" --json > /tmp/safka-close.json || true
 return 0
}

# بيتحقق إن main فيه الملف الجديد فعلًا.
verify_main() {
 local WANT GOT i
 WANT=$(jq -r '.generated_at' "$OUT")
 GOT=""
 for i in 1 2 3 4 5 6; do
  GOT=$(tools web_fetch --url "https://api.github.com/repos/$OWNER/$REPO/contents/data.json?ref=main&x=$(date +%s%N)" --json \
   | jq -r '.[0].text' | jq -r '.content' | base64 -d | jq -r '.generated_at')
  if [ "$GOT" = "$WANT" ]; then break; fi
  sleep 5
 done
 if [ "$GOT" = "$WANT" ]; then
  say " الرفع اتأكد على main: $GOT"
  return 0
 fi
 say "main لسه فيه $GOT والمتوقع $WANT"
 return 1
}

push_data || say "المحاولة الأولى للرفع مكمّلتش، هجرب تاني…"
say "5/5 التحقق إن main خد الملف الجديد…"
if ! verify_main; then
 say "إعادة محاولة الرفع مرة واحدة…"
 push_data || { say "الرفع فشل في المحاولتين."; exit 1; }
 if ! verify_main; then
  say "الرفع مش متأكد بعد المحاولتين — راجع صفحة الرفع أو ارفع data.json يدوي."
  exit 1
 fi
fi

say "التطبيق: https://$OWNER.github.io/$REPO/"
say " الملف: $OUT (اليوم $(jq -r .today "$OUT"))"
