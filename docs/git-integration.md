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
| `GIT_ALLOWED_HOSTS`      | فهرست میزبان‌های جدا با کاما برای GitLab/Gitea داخلی روی شبکه خصوصی (مثلاً `git.company.local,gitea`؛ فقط نام میزبان، بدون پورت)      |
| `GIT_INTEGRATION` (پرچم) | پرچم فیچر `git_integration` در جدول `FeatureFlag`؛ با مهاجرت `0070_register_git_integration_flag` ساخته و برای همه پلن‌ها فعال می‌شود |

Secretها در دیتابیس رمزنگاری‌شده‌اند؛ `SECRET_KEY` باید مثل بقیه رمزها محافظت شود.

## راهنمای اتصال

### GitHub

1. Admin در تنظیمات Workspace ← Git (یا با `POST /api/workspaces/<slug>/git/connections/`) با `provider=github`، `name`، `auth_type=token` (یا `github_app` با `app_id`، `app_private_key`، `installation_id`) و `access_token` اتصال را بسازد. `webhook_secret` و `webhook_url` یک‌بار در پاسخ برمی‌گردد.
2. مخزن را در تنظیمات پروژه ← Git (یا با `POST .../projects/<project_id>/git/repositories/`) وصل کنید. اگر خودکار ممکن نبود، در تنظیمات GitHub Webhook با همان URL و Secret و رویدادهای `push, pull_request, pull_request_review, workflow_run, check_run` بسازید.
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

قواعد در `GitAutomationRule` هستند و **پیش‌فرض خاموش‌اند**. هر قاعده یک `trigger`، شرط اختیاری (`target_branch` یا `source_branch`) و `action_type=set_state` با `action_config.state_id` دارد. ۹ محرک وجود دارد:

| Trigger                    | کِی اجرا می‌شود                                                     |
| -------------------------- | ------------------------------------------------------------------- |
| `pull_request.opened`      | PR/MR باز شد (رویداد دیررسیده برای PR بسته‌شده نادیده گرفته می‌شود) |
| `pull_request.reopened`    | PR/MR دوباره باز شد                                                 |
| `pull_request.merged`      | PR/MR مرج شد                                                        |
| `pull_request.closed`      | PR/MR بدون مرج بسته شد                                              |
| `review.approved`          | Review تأیید شد                                                     |
| `review.changes_requested` | Review درخواست تغییر داد                                            |
| `pipeline.success`         | Pipeline کامل و موفق شد (موفقیت یک `check_run` تنها کافی نیست)      |
| `pipeline.failed`          | Pipeline یا Check شکست خورد                                         |
| `branch.created`           | شاخه‌ای ساخته شد                                                    |

تغییر وضعیت مثل تغییر دستی ثبت می‌شود (تاریخچه تسک و Webhook). اگر تسک مسدود باشد یا زیرتسک باز داشته باشد، جابه‌جا نمی‌شود و دلیل آن در `GitAuditLog` می‌آید. PR بدون شناسه تسک تغییری ایجاد نمی‌کند.

## UI

همه صفحه‌ها وقتی پرچم `git_integration` برای Workspace خاموش است پنهان‌اند. متن‌ها در همه زبان‌ها ترجمه شده‌اند.

| صفحه                                 | دسترسی                                 | کارها                                                                                                       |
| ------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| تنظیمات Workspace ← Git              | Admin فضای کاری                        | افزودن و ویرایش اتصال، بررسی اتصال (وضعیت و آخرین خطا)، تعویض Secret، قطع اتصال، نمایش یک‌باره URL و Secret |
| تنظیمات پروژه ← Git                  | اتصال مخزن: Admin فضای کاریِ عضو پروژه | وصل و حذف مخزن، همگام‌سازی دستی، راهنمای نصب دستی Webhook                                                   |
| تنظیمات پروژه ← Git (قانون‌ها)       | Admin پروژه                            | افزودن، ویرایش، روشن و خاموش کردن و حذف قانون خودکارسازی                                                    |
| پنل «توسعه» در صفحه تسک و نمای کناری | عضو پروژه (مهمان نه)                   | شاخه، کامیت، PR/MR، Review و Pipeline؛ کپی نام شاخه و دستور Git؛ افزودن پیوند دستی                          |
| دیالوگ‌های همان پنل                  | Admin پروژه                            | ساخت شاخه، باز کردن PR/MR، حذف پیوند دستی. تسک بایگانی‌شده فقط خواندنی است                                  |

## جدول‌های حذف‌شده

یکپارچه‌سازی قدیمی GitHub و Slack حذف شد. مهاجرت `0184_remove_old_integrations` این ۷ جدول را **همراه داده‌هایشان** پاک می‌کند: `integrations`، `workspace_integrations`، `github_repositories`، `github_repository_syncs`، `github_issue_syncs`، `github_comment_syncs`، `slack_project_syncs`. پیش از استقرار، روی staging و production بررسی کنید که ردیفی در آن‌ها نباشد.

## ADR

- **ADR-1: بدون سرویس جدید.** صف پیش‌فرض Celery + Worker موجود کافی است؛ در صورت رشد بار می‌توان صف `git` و Worker با همان Image اضافه کرد بدون تغییر کد.
- **ADR-2: Inbox پایدار به‌جای پردازش در HTTP.** ثبت `GitEvent` در تراکنش + قید یکتا، هم Idempotency و هم Replay و تحمل قطع Worker را می‌دهد.
- **ADR-3: API به‌جای Clone.** برای Commit، Diff و وضعیت Pipeline نیازی به Checkout نیست؛ Clone فقط در آینده برای اجرای تست/Build اختیاری در محیط ایزوله قابل افزودن است.
- **ADR-4: GitHub App اختیاری.** حالت Token ساده‌تر است؛ GitHub App برای دسترسی‌های محدود سازمانی با JWT و Installation Token پشتیبانی می‌شود.

## محدودیت‌ها و ریسک‌ها

- به‌روزرسانی زنده (push) به UI پیاده نشده؛ پنل هنگام باز شدن صفحه و بعد از هر عملیات از API می‌خواند.
- Review در GitLab از طریق Approval/Note لینک نمی‌شود.
- Deployments، Tags و Releases در مدل/UI فعلی نیستند (فقط در Capability Matrix به‌عنوان قابلیت Provider ثبت شده‌اند).
- پیام خطای Provider (مثل `Provider unreachable`) ترجمه نمی‌شود و همان متن انگلیسی API نمایش داده می‌شود.
- اتصال تازه تا پیش از «بررسی اتصال» یا اولین استفاده، «فعال» نشان داده می‌شود.
- تست واقعی با حساب‌های GitHub، GitLab و Gitea انجام نشده (نیاز به توکن و URL عمومی Webhook دارد)؛ تست‌ها با Fixture و Mock‌اند.
- تسک‌های دوره‌ای Git در `plane/celery.py` ثبت شده‌اند؛ پس از استقرار، Beat و Worker باید یک‌بار ری‌استارت شوند.

## چنج‌لیست

**افزوده‌شده**

- مدل‌ها و مهاجرت `0183_git_integration`، لایه Providerها در `apps/api/plane/utils/git/`، پردازش رویداد و همگام‌سازی در `bgtasks/git_event_task.py` و `git_sync_task.py`
- APIها در `app/views/git/`، پرچم فیچر `git_integration` (مهاجرت `billing/0070`)، تنظیم `GIT_ALLOWED_HOSTS`
- صفحه تنظیمات Git در Workspace و پروژه، `GitService` و پنل «توسعه» با دیالوگ‌های پیوند، شاخه و PR/MR (`apps/web/components/git/`)

**تغییر و اصلاح‌شده**

- احراز هویت GitHub App، تشخیص Rate Limit، پیوند شاخه‌ها و اتصال دوباره مخزن
- رویدادهای تکراری یا دیررسیده، بازیابی رویدادها و نمایش خطای توکن روی اتصال
- هر ۹ محرک خودکارسازی، همراه تاریخچه تسک
- در UI: خطای بارگذاری دیگر «مخزنی پیدا نشد» یا «در حال بارگذاری» نشان نمی‌دهد؛ نام شاخه و مخزن در فارسی و عربی با رقم لاتین می‌ماند

**حذف‌شده**

- یکپارچه‌سازی قدیمی GitHub و Slack (کد وب، مدل‌ها و ۷ جدول)

**خواستهٔ PO (فارسی ساده):** تیم باید بتونه از خود Projia گیت رو وصل کنه، مخزن پروژه رو انتخاب کنه و روی هر تسک ببینه کدش کجای کاره، بدون اینکه با API سروکله بزنه. یکپارچه‌سازی قدیمی هم حذف شد که دو تا مسیر موازی نداشته باشیم.

### اصلاحات بازبینی نهایی

- ادمین پروژه‌ای که ادمین Workspace نیست دیگر ۴۰۳ نمی‌گیرد؛ حذف قانون خودکارسازی دیگر خطای ۵۰۰ نمی‌دهد.
- با تغییر `base_url` باید توکن (یا کلید App) دوباره وارد شود؛ Secret وب‌هوک تصادفی ساخته می‌شود.
- ستون‌های URL تا ۲۰۰۰ نویسه (مهاجرت `0185_git_long_urls`) و عنوان‌ها به اندازهٔ ستون کوتاه می‌شوند.
- خطای ۴۰۳ و پاسخ خراب Provider روی همان مخزن ثبت و نمایش داده می‌شود؛ فقط ۴۰۱ اتصال را خطا می‌کند. مخزن تغییرنام‌داده‌شده در GitHub و Gitea با شناسه‌اش پیدا می‌شود.
- با خاموش بودن پرچم `git_integration`، قانون‌ها اجرا نمی‌شوند، همگام‌سازی صف نمی‌شود و وب‌هوک با `200 ignored` پاسخ داده می‌شود (رویداد ذخیره نمی‌شود).

**خواستهٔ PO:** هر کسی که دسترسی داره باید بتونه از گیت استفاده کنه، توکن‌ها جای اشتباه نرن و اگه همگام‌سازی گیر کرد، معلوم باشه چرا.
