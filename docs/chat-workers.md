# ورکر چت (Chat worker)

ورکر چت یه relay اضافه‌ست که رویدادهای چت رو از دیتابیس به Redis می‌فرسته. خود event-hub هم این کار رو انجام می‌ده، پس چت بدون این ورکر هم کار می‌کنه.

## راه‌اندازی

1. توی god-mode برو به صفحه‌ی `/chat-workers` و یه ورکر جدید بساز.
2. credential فقط همون یک بار نشون داده می‌شه؛ همون موقع کپیش کن.
3. توی فایل `.env` کنار `docker-compose-local.yml` (ریشه‌ی ریپو) یا توی shell مقدارش رو بذار:

   ```
   CHAT_WORKER_CREDENTIAL=<credential>
   ```

   توی `apps/api/.env` نذارش؛ مقدار compose روش می‌شینه و خالی می‌مونه.
4. سرویس رو بالا بیار:

   ```
   docker compose -f docker-compose-local.yml --profile chat-worker up -d chat-worker
   ```

وقتی وصل بشه، وضعیتش توی همون صفحه `active` می‌شه و heartbeat هر ۲ ثانیه آپدیت می‌شه. بار اول build و کامپایل Rust چند دقیقه طول می‌کشه.
اگه ورکر رو غیرفعال یا حذف کنی، دیگه چیزی منتشر نمی‌کنه و لاگش خطا می‌ده.

> این profile فقط برای محیط dev هست، نه production.
