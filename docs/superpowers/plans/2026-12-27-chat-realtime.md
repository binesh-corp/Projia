# زمان واقعی چت، حضور آنلاین و اسپات‌لایت: برنامه‌ی پیاده‌سازی

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** توزیع پیام‌های چت از طریق ورکرهای ادمین (event-hub)، حضور آنلاین با Redis و `apps/live`، اسپات‌لایت، و فلگ‌ها و تنظیمات پلن برای همه‌ی آن‌ها.

**Architecture:** Django پیام را در تراکنش و outbox ثبت می‌کند و گیرندگان را همان‌جا محاسبه می‌کند. event-hub رویداد را با کلید گفتگو پارتیشن‌بندی می‌کند. ورکرهای ادمین رویدادها را روی Redis منتشر می‌کنند و `apps/live` به مرورگرها می‌رساند. حضور و اسپات‌لایت هم از `apps/live` و Redis می‌گذرند؛ حضور مستقیم است، اسپات‌لایت از ورکرها.

**Tech Stack:** Django (apps/api)، Rust event-hub (apps/ai-hub)، Node/TypeScript `apps/live`، Redis، React + MobX (apps/web، apps/admin)، Postgres، فلگ‌های billing.

**Spec:** `docs/superpowers/specs/2026-12-27-chat-realtime-design.md` و طرح برنچ `docs/superpowers/specs/2026-12-24-chat-design.md` (روی `feat/workspace-chat`، ادغام‌شده در `preview` محلی).

## Global Constraints

- پایه‌ی کار برنچ `preview` محلی (کامیت `a3b379506`) است؛ شاخه‌ی جدید `feat/chat-realtime` از همان ساخته می‌شود، در worktree جدا.
- فلگ‌ها: `chat` (از برنچ)، `project_spotlight`، `project_presence`، `project_presence_mode`؛ همه پیش‌فرض فعال برای همه‌ی پلن‌ها.
- گیرندگان هر رویداد فقط در Django محاسبه می‌شوند؛ ورکر و `apps/live` دسترسی را نمی‌سنجند.
- کلید پارتیشن event-hub = شناسه‌ی گفتگو؛ ۱۶ پارتیشن.
- هر کلید Redis و هر کانال شامل `workspace_id` است؛ کانال پروژه شامل `project_id` هم هست.
- مرجع منشن و ارجاع: `@` عضو، `!` تسک و ماژول، `#` برچسب.
- همه‌ی دستورهای پروژه داخل کانتینر (`docker compose ... exec`)، روی هاست فقط git و docker؛ پورت‌ها در خانواده‌ی 3xxx.
- commit و push فقط با درخواست صریح کاربر.
- متن کاربر-رو فارسی و انگلیسی، با i18n؛ پیش‌فرض فارسی برای کاربر تست.

## Review Focus

1. کاربری که عضو پروژه نیست، با داشتن شناسه‌ی گفتگو یا پروژه، نباید پیام یا حضور آن را ببیند (تست tenant و عضویت).
2. پیام‌های یک گفتگو باید به ترتیب ارسال و تحویل شوند، حتی با چند ورکر (تست پارتیشن).
3. قطع یک ورکر نباید پیام را گم کند؛ پیام بعد از تقسیم مجدد پارتیشن باید برسد (تست outbox).
4. ارسال تکراری از مرورگر نباید پیام را دو بار ثبت کند (تست شناسه‌ی سمت مرورگر).
5. خاموش بودن فلگ نباید داده را پاک کند و API باید خطای پلن بدهد (تست حالت خاموش).

---

## File Structure

- `apps/api/plane/billing/migrations/0067_register_project_realtime_flags.py` (create): ثبت سه فلگ جدید و اعطای آن‌ها به همه‌ی پلن‌ها.
- `apps/api/plane/app/views/chat/presence.py` (create): تنظیم حالت حضور برای workspace و خواندن تنظیم پلن.
- `apps/api/plane/app/views/chat/spotlight.py` (create): شروع و پایان اسپات‌لایت، با gate فلگ.
- `apps/api/plane/bgtasks/chat_outbox.py` (create): ثبت رویداد در outbox و محاسبه‌ی گیرندگان در تراکنش.
- `apps/api/plane/license/api/views/worker.py` (create) و `apps/api/plane/license/models/worker.py` (create): ثبت ورکرهای پیام در god-mode.
- `apps/ai-hub/src/chat_relay.rs` (create): مسیر event-hub → Redis.
- `apps/live/src/chat/presence.ts` (create): heartbeat و TTL در Redis.
- `apps/live/src/chat/spotlight.ts` (create): پخش اسپات‌لایت به گیرندگان.
- `apps/web/components/workspace/presence/` (create): پاپ‌آپ نوار بالا.
- `apps/web/components/chat/spotlight-banner.tsx` (create): نوار اسپات‌لایت در گفتگو.
- `apps/admin/app/(all)/workers/` (create): صفحه‌ی ورکرهای پیام در god-mode.

## Tasks

### Task 1: فلگ‌ها و تنظیم پلن (Haiku، موازی)

**Files:**
- Create: `apps/api/plane/billing/migrations/0067_register_project_realtime_flags.py`
- Test: `apps/api/plane/tests/contract/app/test_project_realtime_flags.py`

**Interfaces:**
- Consumes: `has_feature(workspace, code)` از `plane.billing.services.entitlements`.
- Produces: کدهای فلگ `project_spotlight`، `project_presence`، `project_presence_mode` ثبت‌شده و فعال برای همه‌ی پلن‌ها.

- [ ] **Step 1: تست حالت روشن و خاموش هر فلگ را بنویس.** برای هر کد: پلن بدون اعطا → `has_feature` برابر False؛ با اعطای فعال → True.
- [ ] **Step 2: اجرا کن و شکست را ببین.**
- [ ] **Step 3: migration را با الگوی `0065_register_instance_favicon_flag` بنویس.**
- [ ] **Step 4: تست‌ها را اجرا کن و پاس شدن را ببین.** اجرا داخل `projia-api-1`: `cd /code && python -m pytest <path> -q -p no:cacheprovider --create-db`.

### Task 2: outbox و محاسبه‌ی گیرندگان (Sonnet، حساس)

**Files:**
- Create: `apps/api/plane/bgtasks/chat_outbox.py`
- Test: `apps/api/plane/tests/unit/bgtasks/test_chat_outbox.py`

**Interfaces:**
- Consumes: مدل‌های گفتگو و پیام از برنچ چت.
- Produces: `record_chat_event(conversation_id: UUID, event_type: str, payload: dict, recipient_ids: list[UUID]) -> None`، که در همان تراکنش رویداد را در outbox می‌نویسد.

- [ ] **Step 1: تست: رویداد در تراکنش ثبت می‌شود و اگر تراکنش برگردد، رویداد نمی‌ماند.**
- [ ] **Step 2: تست: گیرندگان فقط اعضای فعال گفتگو هستند، و عضو حذف‌شده در فهرست نیست.**
- [ ] **Step 3: پیاده‌سازی `record_chat_event`.**
- [ ] **Step 4: اجرای تست‌ها و پاس شدن.**

### Task 3: ثبت ورکرها در god-mode (Sonnet، حساس)

**Files:**
- Create: `apps/api/plane/license/models/worker.py`، `apps/api/plane/license/api/views/worker.py`
- Test: `apps/api/plane/tests/contract/license/test_chat_workers_app.py`

**Interfaces:**
- Consumes: الگوی credential ورکرهای AI.
- Produces: `ChatWorker(name, address, status, last_heartbeat_at, partition_count)` و endpointهای فهرست، افزودن، غیرفعال و حذف.

- [ ] **Step 1: تست: ورکر بدون credential وصل نمی‌شود.**
- [ ] **Step 2: تست: فقط ادمین سامانه به فهرست دسترسی دارد.**
- [ ] **Step 3: پیاده‌سازی مدل، سریالایزر و view.**
- [ ] **Step 4: اجرای تست‌ها.**

### Task 4: مسیر event-hub به Redis (Sonnet، حساس)

**Files:**
- Create: `apps/ai-hub/src/chat_relay.rs`
- Test: `apps/ai-hub/tests/chat_relay.rs`

**Interfaces:**
- Consumes: رویدادهای outbox از Task 2.
- Produces: انتشار هر رویداد روی کانال `chat:{workspace_id}:{conversation_id}` در Redis، با پارتیشن هم‌ترتیب.

- [ ] **Step 1: تست: رویدادهای یک گفتگو به ترتیب منتشر می‌شوند.**
- [ ] **Step 2: تست: قطع ورکر، پیام‌های عقب‌افتاده را بعد از تقسیم مجدد پارتیشن منتشر می‌کند.**
- [ ] **Step 3: پیاده‌سازی.**
- [ ] **Step 4: اجرای `cargo test` داخل کانتینر `ai-hub` و پاس شدن.**

### Task 5: حضور و اسپات‌لایت در `apps/live` (Sonnet، حساس)

**Files:**
- Create: `apps/live/src/chat/presence.ts`، `apps/live/src/chat/spotlight.ts`
- Test: `apps/live/tests/chat/presence.test.ts`، `apps/live/tests/chat/spotlight.test.ts`

**Interfaces:**
- Consumes: کلیدهای Redis و احراز کوکی از `apps/live`.
- Produces: `heartbeat(userId, projectId, workspaceId, mode)` با TTL؛ و `publishSpotlight(event)` که فقط به گیرندگان می‌رسد.

- [ ] **Step 1: تست: heartbeat برای کاربر غیرعضو پذیرفته نمی‌شود.**
- [ ] **Step 2: تست: TTL بعد از ۶۰ ثانیه بدون heartbeat کاربر را آفلاین می‌کند.**
- [ ] **Step 3: تست: اسپات‌لایت فقط به اعضای پروژه‌ی همان `project_id` می‌رسد.**
- [ ] **Step 4: پیاده‌سازی و اجرای تست‌ها داخل کانتینر `live`.**

### Task 6: API حضور و اسپات‌لایت (Haiku، موازی)

**Files:**
- Create: `apps/api/plane/app/views/chat/presence.py`، `apps/api/plane/app/views/chat/spotlight.py`
- Test: `apps/api/plane/tests/contract/app/test_chat_presence_spotlight_app.py`

**Interfaces:**
- Consumes: `has_feature` و فلگ‌های Task 1، و `record_chat_event` از Task 2.
- Produces: `PATCH /api/workspaces/<slug>/presence-mode/` و `POST`/`DELETE` روی `/projects/<id>/spotlight/`؛ وقتی فلگ خاموش است خطای ۴۰۳ با پیام پلن.

- [ ] **Step 1: تست: مدیر ورک‌اسپیس حالت را تغییر می‌دهد وقتی پلن اجازه دارد؛ وگرنه ۴۰۳.**
- [ ] **Step 2: تست: شروع اسپات‌لایت با فلگ خاموش ۴۰۳ می‌دهد و هیچ رویدادی ثبت نمی‌شود.**
- [ ] **Step 3: پیاده‌سازی.**
- [ ] **Step 4: اجرای تست‌ها.**

### Task 7: UI کاربر و ادمین (Sonnet، موازی)

**Files:**
- Create: `apps/web/components/workspace/presence/presence-popover.tsx`، `apps/web/components/chat/spotlight-banner.tsx`، `apps/admin/app/(all)/workers/page.tsx`
- Test: کنار هر فایل، `*.test.tsx` برای منطق (فرمت وضعیت، فیلتر آنلاین)

**Interfaces:**
- Consumes: API Task 3 و Task 6، و کانال `/live/chat` از Task 5.
- Produces: پاپ‌آپ آنلاین در نوار بالا (طبق ماکت A)، نوار اسپات‌لایت در گفتگو (طبق ماکت B)، صفحه‌ی ورکرها در god-mode.

- [ ] **Step 1: تست منطق فیلتر «همه / آنلاین / دور».**
- [ ] **Step 2: پیاده‌سازی کامپوننت‌ها با propel و استاندارد RTL.**
- [ ] **Step 3: بررسی در مرورگر، فارسی و ۳۷۵ پیکسل.**

### Task 8: بررسی نهایی

- [ ] **Step 1: تست‌های API، live، ai-hub و web مربوط به فایل‌های تغییریافته را اجرا کن.**
- [ ] **Step 2: بررسی دستی با دو کاربر هم‌زمان و یک کاربر غیرعضو در پروژه‌ی دیگر.**
- [ ] **Step 3: گزارش: چه تست پاس شد، چه چیزی دستی تأیید شد، و چه چیزی تأیید نشد.**

---

## Parallel Plan

- **همزمان اول:** Task 1، Task 2، Task 3، Task 4، Task 5 (هر کدام روی فایل‌های جدا).
- **بعد از Task 2 و Task 5:** Task 6.
- **بعد از Task 3 و Task 6:** Task 7.
- **آخر:** Task 8.

## Self-Review

- پوشش طرح: بخش‌های ۱ تا ۴ به Task 1–8 نگاشت شده‌اند.
- هم‌خوانی نام‌ها: `record_chat_event`، `heartbeat`، `publishSpotlight` در Task 2 و Task 5 تعریف و در Task 6 و Task 7 استفاده شده‌اند.
- هر مورد Review Focus یک تست در Task مالک دارد.
