# RUNBOOK — تحديث بيانات تطبيق تراك صفقة

التطبيق ثابت (GitHub Pages) وبيرسم اللي في `data.json`. التجديد بيحصل بأمر واحد من أي وكيل عنده
متصفح سحابي مفتوح على `aff.safka-eg.com`، وبيستخدم المتصفح نفسه للرفع — من غير أي توكن أو مفتاح.

## الأمر الواحد

```bash
bash refresh.sh <LEASE_ID> <SAFKA_TAB_ID> 14
```

بيعمل بالترتيب:
1. يسحب طلبات صفقة من التاب المفتوح (أو يفشل ويقول إن الجلسة محتاجة تسجيل دخول جديد).
2. يبني `data.json` (أعداد بس: منتج/طلبات/قطع/ملغي — مفيش فلوس ولا بيانات عملاء).
3. يفتح تاب جيتهاب ويرفع `data.json` على `main` من صفحة الرفع نفسها.
4. يطبع لينك التطبيق.

## قبل الأمر: جلسة صفقة صالحة

توكن صفقة بيقع بعد 12 ساعة، فلازم تسجيل دخول جديد في كل تشغيل:

```bash
tools cloud_browser guidance --url https://aff.safka-eg.com/
tools cloud_browser_scheduler acquire --task-description='Safka track refresh' \
  --url 'https://aff.safka-eg.com/' --save-cookies
# لو ظهرت شاشة الدخول:
tools vault fill --kind login --name 'Safka' --key username --field-ref <email-ref> --lease-id=$L --return-channel telegram
tools vault fill --kind login --name 'Safka' --key password --field-ref <password-ref> --lease-id=$L --return-channel telegram
# ثم اضغط «تسجيل الدخول» وتأكد إن الرابط /dashboard/overview
```

## بعد الأمر

- تأكد إن الرفع نجح: `https://github.com/ahmed-alaa-eg/safka-track/commits/main`
- التطبيق بيقرا الملف على طول؛ لو الكاش عنده قديم، زرار «تحديث» جواه بيجيب الجديد.
- اقفل المتصفح: `tools cloud_browser report --lease-id=$L --website safka-eg.com --outcome success --did found`
  ثم `tools cloud_browser_scheduler release --lease-id=$L`.

## لو وقع

| العرض | السبب | التصرف |
|---|---|---|
| `فشل السحب: no_auth_token` أو `http_401` | توكن صفقة وقع | سجّل دخول جديد (فوق) وأعد الأمر |
| `مش لاقي زرار رفع الملفات` | تاب جيتهاب مش مسجّل دخول | سجّل دخول جيتهاب من المتصفح، أو ارفع `data.json` يدوي من صفحة الرفع |
| الأرقام كلها صفر أيام ورا بعض | مفيش أوردرات فعلاً (مفيش إعلانات شغالة) | راجع صفحة الطلبات في صفقة قبل ما تفترض عطل |

## حدود معروفة

- صفقة مش بتدّي تقرير منتجات-باليوم في واجهتها؛ التقسيم محسوب من قايمة الطلبات.
- الـAPI مش بيسمح لغير أصله (CORS)، فالتطبيق بيقرا ملف جوه نفس الريبو مش بينادي صفقة مباشرة.
- تحسين مستقبلي: GitHub Actions تسحب لوحدها كل يوم (محتاجة مفتاح/باسورد في أسرار الريبو — مش معمول).
