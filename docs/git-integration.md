# اتصال گیت به Projia (GitHub / GitLab / Gitea)

این سند معماری، مدل داده، تنظیمات، راهنمای اتصال، محدودیت‌ها و تصمیم‌های طراحی (ADR) یکپارچه‌سازی گیت را توضیح می‌دهد.

## خلاصه معماری

- **Webhook-first و بدون Clone:** همه عملیات خواندن/نوشتن از REST API رسمی هر سرویس انجام می‌شود. هیچ مخزنی clone نمی‌شود و سورس کامل ذخیره نمی‌شود.
- **مسیر رویداد:** `Provider → /api/git/webhooks/<provider>/<connection_id>/ → اعتبارسنجی امضا → GitEvent (Inbox پایدار، یکتا روی connection+delivery_id) → صف Celery موجود → process_git_event → Adapter → PostgreSQL → پنل توسعه در UI`.
- **بدون سرویس جدید:** از همان API، Worker، Celery، PostgreSQL و UI موجود Plane استفاده می‌شود. صف پیش‌فرض Celery به کار می‌رود تا Workerهای فعلی رویدادها را بردارند. سرویس Live موجود فقط برای چت/صفحه است و برای این فیچر کانال جدیدی نساخته‌ایم (پنل در باز شدن صفحه داده را می‌خواند).
- **حمله‌سطح:** درخواست‌های خروجی با `pinned_fetch` (ضد SSRF و DNS rebinding) انجام می‌شود. میزبان‌های داخلی فقط با `GIT_ALLOWED_HOSTS` مجاز می‌شوند.

## Provider Abstraction

`apps/api/plane/utils/git/`:

| فایل          | نقش                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `base.py`     | قرارداد مشترک، خطاها (`ProviderError`، `ProviderAuthError`، `ProviderRateLimited`، `ProviderNotFound`)، استخراج رویداد و HTTP امن |
| `github.py`   | GitHub Cloud / Enterprise (`/api/v3`) و GitHub App (JWT + installation token)                                                     |
| `gitlab.py`   | GitLab.com و Self-hosted (`/api/v4`)                                                                                              |
| `gitea.py`    | Gitea / Forgejo (`/api/v1`)                                                                                                       |
| `registry.py` | ثبت Adapterها؛ افزودن Provider جدید فقط با اضافه‌کردن یک کلاس و یک ورودی                                                          |
| `linking.py`  | استخراج شناسه تسک و ایجاد لینک idempotent به Work Item                                                                            |

رویدادهای Webhook به واژگان مشترک نگاشت می‌شوند: `push`، `pull_request.opened|updated|reopened|closed|merged`، `pull_request.review_submitted`، `pipeline.completed`، `branch.created|deleted` (Gitea).

### جدول قابلیت‌ها (بر پایه APIهای رسمی؛ تاریخ بررسی: دسامبر ۲۰۲۶)

| قابلیت                | GitHub                                        | GitLab                                     | Gitea                                  |
| --------------------- | --------------------------------------------- | ------------------------------------------ | -------------------------------------- |
| امضای Webhook         | HMAC-SHA256 (`X-Hub-Signature-256`)           | Token (`X-Gitlab-Token`)                   | HMAC-SHA256 (`X-Gitea-Signature`)      |
| احراز هویت            | PAT، OAuth، GitHub App (JWT)                  | PAT، OAuth                                 | Token، OAuth                           |
| فهرست مخازن           | `/user/repos` یا `/installation/repositories` | `/projects?membership=true`                | `/user/repos`                          |
| شاخه / Commit / محتوا | ✅                                            | ✅                                         | ✅                                     |
| Diff پول‌ریکوئست      | ✅ (متن کامل، سقف ۲۰۰ هزار کاراکتر)           | ✅ از `/changes` (سقف ۲۰۰ هزار کاراکتر)    | ✅ `.diff`                             |
| Review                | ✅                                            | از طریق Note/Approval (فعلاً لینک نمی‌شود) | ✅                                     |
| CI/CD                 | Actions (`workflow_run`، `check_run`)         | Pipelines / Jobs                           | Actions (`workflow_run`؛ بسته به نسخه) |
| ساخت Branch و PR/MR   | ✅                                            | ✅                                         | ✅                                     |
| نصب خودکار Webhook    | ✅                                            | ✅                                         | ✅                                     |
| Deployments           | ✅ (API موجود؛ در این نسخه مدل/UI ندارد)      | ✅ (همان)                                  | ❌                                     |

> موارد پوشش‌داده‌نشده در UI غیرفعال یا نمایش داده نمی‌شوند. برای نسخه‌های قدیمی‌تر Gitea ممکن است API Actions خطای ۴۰۴ بدهد که در Adapter به فهرست خالی تبدیل می‌شود.

## مدل داده

فایل تعریف: `apps/api/plane/db/models/integration/git.py` — مهاجرت: `0183_git_integration`.

- `GitConnection`: حساب متصل به Workspace. توکن، refresh token، کلید خصوصی GitHub App و secret وب‌هوک با `encrypt_data` (Fernet با کلید مشتق از `SECRET_KEY`) رمز می‌شوند و هرگز در API/log برنمی‌گردند.
- `GitRepository`: مخزن کشف‌شده روی اتصال (یکتا روی connection + external_id).
- `GitProjectMapping`: اتصال مخزن به پروژه (چند مخزن برای هر پروژه، چند پروژه برای یک مخزن).
- `GitWebhook`: وب‌هوک نصب‌شده روی Provider.
- `GitEvent`: Inbox پایدار رویدادها؛ قید یکتا `(connection, delivery_id)` تضمین Idempotency می‌کند.
- `GitBranch`، `GitCommit`، `GitPullRequest`، `GitReview`، `GitPipeline`: وضعیت همگام‌شده.
- `GitWorkItemLink`: لینک تسک به Branch/Commit/PR/Review/Pipeline. قید یکتا روی `(work_item, repository, kind, external_id)` با شرط `external_id != ''`. لینک دستی (`source=manual`) با لینک خودکار تداخل نمی‌کند.
- `GitSyncCheckpoint`: نقطه همگام‌سازی هر مخزن.
- `GitAutomationRule`: قاعده اختیاری تغییر وضعیت؛ پیش‌فرض غیرفعال.
- `GitAuditLog`: ثبت عملیات حساس (اتصال، حذف اتصال، ساخت Branch/PR، اجرای Automation، Replay).

قطع اتصال (`DELETE connection`) داده‌های همگام‌شده (لینک‌ها، مخازن، رویدادها) را برای همیشه حذف می‌کند.

## امنیت

- احراز هویت Webhook فقط با امضای Provider؛ در نبود Secret یا امضای نامعتبر پاسخ ۴۰۱ داده می‌شود (fail-closed).
- `delivery_id` تکراری پاسخ ۲۰۰ می‌گیرد و دوباره پردازش نمی‌شود؛ Replay دستی فقط با نقش Admin.
- مجوزها: مدیریت اتصال/رویدادها/Audit در سطح Workspace فقط Admin؛ خواندن مخازن و پنل توسعه برای اعضای پروژه؛ عملیات نوشتن (ساخت Branch، PR، حذف لینک دستی، قواعد Automation) فقط Admin پروژه.
- `base_url` اتصال و درخواست‌های خروجی با `validate_url`/`pinned_fetch` بررسی می‌شوند؛ میزبان داخلی باید در `GIT_ALLOWED_HOSTS` فهرست شود.
- نام/ایمیل نویسنده Git فقط متن است و به حساب کاربری داخلی منتسب نمی‌شود.
- لینک به تسک فقط برای شناسه پروژه‌هایی ساخته می‌شود که به همان مخزن متصل‌اند؛ مثلاً `utf-8` لینک نمی‌سازد.

## پردازش، خطا و بازیابی

- پاسخ Webhook بلافاصله بعد از ثبت `GitEvent` و صف‌کردن برمی‌گردد (۲۰۲).
- `process_git_event` با backoff نمایی + jitter تا ۵ تلاش می‌کند؛ سپس رویداد `dead` می‌شود و Admin می‌تواند از `POST .../git/events/<id>/replay/` دوباره صف کند.
- Rate Limit Provider: خطای `ProviderRateLimited` با `Retry-After` (در صورت وجود) زمان‌بندی مجدد می‌کند.
- همگام‌سازی اولیه/دستی: `POST .../git/repositories/<mapping_id>/sync/` تسک `sync_git_repository` را اجرا می‌کند (شاخه‌ها، PR/MR باز/بسته/مرج‌شده، Pipeline‌ها) و Checkpoint فقط بعد از Commit داده‌ها جلو می‌رود.
- تسک‌های `reconcile_git_repositories` (هر ۱۵ دقیقه) و `retry_stale_git_events` (هر ۵ دقیقه) در `plane/celery.py` در Celery Beat ثبت شده‌اند و رویدادهای ازدست‌رفته و ناموفق را با API بازیابی می‌کنند.
- Webhook تکراری،جعلی، مربوط به مخزن نگاشت‌نشده، خارج از دسترس Provider و قطع اتصال همه پوشش تست دارند.

## متغیرهای محیطی

| متغیر                    | توضیح                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GIT_ALLOWED_HOSTS`      | فهرست میزبان‌های جدا با کاما برای GitLab/Gitea داخلی روی شبکه خصوصی (مثلاً `git.company.local,gitea:3000`)                            |
| `GIT_INTEGRATION` (پرچم) | پرچم فیچر `git_integration` در جدول `FeatureFlag`؛ با مهاجرت `0070_register_git_integration_flag` ساخته و برای همه پلن‌ها فعال می‌شود |

Secretها در دیتابیس رمزنگاری‌شده‌اند؛ `SECRET_KEY` باید مثل بقیه رمزها محافظت شود.

## راهنمای اتصال

### GitHub

1. Admin در `POST /api/workspaces/<slug>/git/connections/` با `provider=github`، `name`، `auth_type=token` (یا `github_app` با `app_id`، `app_private_key`، `installation_id`) و `access_token` اتصال را بسازد. `webhook_secret` و `webhook_url` یک‌بار در پاسخ برمی‌گردد.
2. مخزن را با `POST .../projects/<project_id>/git/repositories/` (‏`connection_id`، `full_name`، `install_webhook=true`) وصل کنید. اگر خودکار ممکن نبود، در تنظیمات GitHub Webhook با همان URL و Secret و رویدادهای `push, pull_request, pull_request_review, workflow_run, check_run` بسازید.
3. برای GitHub App، در نصب App دسترسی‌های `contents:read` (و برای نوشتن `contents:write`, `pull_requests:write`, `metadata:read`) بدهید.

### GitLab

1. اتصال با `provider=gitlab`، `base_url` (اختیاری برای Self-hosted)، و `access_token` (Personal/Project Access Token با حداقل `read_api`؛ برای ساخت Branch/PR: `api`).
2. مخزن را از `/projects` وصل کنید. Webhook خودکار رویدادهای push، merge request، note، pipeline و tag را فعال می‌کند. برای نصب دستی، Secret را در فیلد «Secret token» بگذارید.

### Gitea / Forgejo

1. اتصال با `provider=gitea`، `base_url` سرور، و `access_token`.
2. برای سرور داخلی، میزبان را در `GIT_ALLOWED_HOSTS` قرار دهید. Webhook خودکار با secret و رویدادهای `push, pull_request, pull_request_review, workflow_run` نصب می‌شود.

## APIها

- اتصال‌ها: `GET/POST /api/workspaces/<slug>/git/connections/`، `GET/PATCH/DELETE .../<id>/`، `POST .../<id>/verify/`، `GET .../<id>/repositories/`
- مخازن پروژه: `GET/POST .../projects/<project_id>/git/repositories/`، `DELETE .../<mapping_id>/`، `POST .../<mapping_id>/sync/`، `GET .../branches/`، `GET .../pull-requests/?state=open|closed|merged`، `GET .../pull-requests/<number>/?diff=1`
- پنل توسعه: `GET/POST .../work-items/<work_item_id>/git/`، `DELETE .../git/links/<link_id>/`
- نوشتن: `POST .../git/branches/`، `POST .../git/pull-requests/`
- رویدادها: `GET .../git/events/`، `POST .../git/events/<id>/replay/`، `GET .../git/audit-logs/`
- Automation: `GET/POST .../git/automation-rules/`، `GET/PATCH/DELETE .../automation-rules/<id>/`
- دریافت Webhook (عمومی، امضاشده): `POST /api/git/webhooks/<provider>/<connection_id>/`

## Automation

قواعد در `GitAutomationRule` هستند و **پیش‌فرض خاموش‌اند**. هر قاعده `trigger` (مثل `pull_request.merged` یا الگوی پیشوندی `pull_request.*`)، `conditions` (مثل `target_branch`) و `action_type=set_state` با `action_config.state_id` دارد. قاعده فقط وقتی تسک را تغییر می‌دهد که وضعیت فعلی با وضعیت مقصد فرق داشته باشد؛ هر تغییر در `GitAuditLog` ثبت می‌شود و چون محرک فقط رویداد Git است، حلقه ایجاد نمی‌شود. قواعد مربوط به PRهای هم‌زمان به لینک همان PR اعمال می‌شوند و PR نامرتبط (بدون شناسه تسک) تغییری ایجاد نمی‌کند.

## UI

- کامپوننت `GitDevelopmentPanel` در صفحه تسک (زیر توضیحات) شاخه‌ها، کامیت‌ها، PR/MR، Review و Pipelineهای لینک‌شده را نشان می‌دهد؛ نام شاخه و دستور Git قابل کپی است و لینک مستقیم به Provider دارد.
- صفحه تنظیمات اتصال‌ها هنوز UI اختصاصی ندارد و از APIهای بالا استفاده می‌شود (در بخش «محدودیت‌ها» آمده).

## ADR

- **ADR-1: بدون سرویس جدید.** صف پیش‌فرض Celery + Worker موجود کافی است؛ در صورت رشد بار می‌توان صف `git` و Worker با همان Image اضافه کرد بدون تغییر کد.
- **ADR-2: Inbox پایدار به‌جای پردازش در HTTP.** ثبت `GitEvent` در تراکنش + قید یکتا، هم Idempotency و هم Replay و تحمل قطع Worker را می‌دهد.
- **ADR-3: API به‌جای Clone.** برای Commit، Diff و وضعیت Pipeline نیازی به Checkout نیست؛ Clone فقط در آینده برای اجرای تست/Build اختیاری در محیط ایزوله قابل افزودن است.
- **ADR-4: GitHub App اختیاری.** حالت Token ساده‌تر است؛ GitHub App برای دسترسی‌های محدود سازمانی با JWT و Installation Token پشتیبانی می‌شود.

## محدودیت‌ها و ریسک‌ها

- به‌روزرسانی زنده (push) به UI پیاده نشده؛ پنل هنگام باز شدن صفحه/تغییر تسک از API می‌خواند. برای Realtime می‌توان از Webhook/Live موجود استفاده کرد.
- UI مدیریت اتصال، انتخاب مخزن و قواعد Automation ساخته نشده؛ API آن آماده است.
- Review در GitLab از طریق Approval/Note لینک نمی‌شود.
- Deployments، Tags و Releases در مدل/UI فعلی نیستند (فقط در Capability Matrix به‌عنوان قابلیت Provider ثبت شده‌اند).
- تست واقعی با Providerهای واقعی انجام نشده؛ تست‌ها با Fixture و Mock نوشته شده‌اند.
- تسک‌های دوره‌ای Git در `plane/celery.py` ثبت شده‌اند؛ پس از استقرار، Beat و Worker باید یک‌بار ری‌استارت شوند تا زمان‌بندی و تسک‌های جدید بارگذاری شوند.

## چنج‌لیست

**افزوده‌شده**

- مدل‌ها و مهاجرت `0183_git_integration` (دیتابیس `db`)
- لایه Providerها در `apps/api/plane/utils/git/` (GitHub، GitLab، Gitea)
- پردازش رویداد و همگام‌سازی در `apps/api/plane/bgtasks/git_event_task.py` و `git_sync_task.py`
- APIها، سریالایزرها و URLها در `apps/api/plane/app/views/git/`، `serializers/git.py`، `urls/git.py`
- پرچم فیچر `git_integration` در `entitlements.py` و مهاجرت `billing/0070_register_git_integration_flag.py`
- تنظیم `GIT_ALLOWED_HOSTS` در `settings/common.py`
- سرویس `apps/web/services/git.service.ts` و کامپوننت `development-panel.tsx` در صفحه تسک
- تست‌های `tests/unit/git/test_git_providers.py` و `tests/contract/app/test_git_integration_app.py`

**خواستهٔ PO (فارسی ساده):** مدیران پروژه بتوانند GitHub، GitLab و Gitea را وصل کنند و روی هر تسک ببینند چه شاخه، کامیت و Pull Requestی به آن وصل است، بدون این‌که کد پروژه clone یا روی سرور ذخیره شود. کار باید روی همان Workerها و سرویس‌های فعلی Projia اجرا شود و وضعیت تسک فقط با قاعده‌ای که مدیر فعال کند عوض شود.
