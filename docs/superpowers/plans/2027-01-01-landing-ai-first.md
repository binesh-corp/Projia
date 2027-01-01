# Landing AI-first Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make AI the first thing a visitor sees on the Projia landing page, in seven languages.

**Architecture:** Copy changes in the locale files; the AI section moves up under the hero; the hero scene gets a fifth view, `ai`, placed first. Inside that view the request → proposal → approval sequence is CSS animation with delays, so the scene timer logic does not change.

**Tech Stack:** Vite, React 19 (class `Landing`), plain CSS, vitest.

**Spec:** `docs/superpowers/specs/2027-01-01-landing-ai-first-design.md`

## Global Constraints

- Only `apps/marketing` changes. No product code, no feature flag (no new product capability).
- Every new or changed text exists in `en, fa, ar, fr, ru, tr, zh`; `Projia` stays Latin and stays in `sub`.
- Active: creating tasks; changing state, priority, assignee and dates; finding work and answering questions; comments and timers. Every change waits for the user's approval.
- Coming soon, always labelled: reporting, supervisor, agent.
- CSS uses logical properties (`inset-inline-start`), so RTL needs no second design. No `letter-spacing` for fa, ar, zh.
- No animation or UI library.
- Work on branch `feat/landing-ai-first` from `preview`; never commit on `preview`. Leave `.claude/launch.json`, `packages/*/package.json` and `docker-compose-preview.local.yml` out of commits.
- Test command: `pnpm --filter marketing test`. Types: `pnpm --filter marketing check:types`.

## Review Focus

- Reduced motion, pause and no-JavaScript: the AI view must show its finished state (approved, three tasks added), never an empty panel.
- Narrow screens (< 620 px): chat and new tasks stack inside the 470 px stage without being cut, also with the longest text (ru, fr).
- RTL (fa, ar): bubbles and columns mirror.
- Switching team while the AI view is showing: request and tasks change with the team.
- Picking another hero tab in the middle of the sequence: no AI panel left over.

---

### Task 1: Headline, subtitle and FAQ

**Files:**

- Modify: `apps/marketing/src/i18n/locales/{en,fa,ar,fr,ru,tr,zh}.json` (`ui.h1`, `ui.sub`, `ui.qa[4]`)
- Test: `apps/marketing/tests/locales.test.ts`

- [ ] **Step 1: Branch**: `git switch -c feat/landing-ai-first`
- [ ] **Step 2: Failing test**, in `locales.test.ts`:

```ts
it("leads with AI and asks for approval", () => {
  expect(LOCALES.en.ui.h1).toBe("Say what needs doing. AI sets up your board.");
  expect(LOCALES.fa.ui.h1).toBe("بگویید چه کاری لازم است، AI تسک بورد را می‌چیند.");
  expect(LOCALES.en.ui.sub).toContain("approve");
});
```

- [ ] **Step 3:** Run the test command. Expected: this test FAILS.
- [ ] **Step 4: Set the text**

| lang | h1                                                     | sub                                                                                                                                      | qa[4]                                                                                                                                                                                                             |
| ---- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| en   | Say what needs doing. AI sets up your board.           | Projia’s AI assistant creates and updates tasks and answers questions about your work. Nothing changes until you approve it.             | Today the task assistant creates and updates work items, finds work, comments and runs timers, each change after your approval. Reporting, supervisor and agent roles are coming soon.                            |
| fa   | بگویید چه کاری لازم است، AI تسک بورد را می‌چیند.       | دستیار هوش مصنوعی Projia وظیفه می‌سازد و به‌روز می‌کند و به سؤال‌ها دربارهٔ کارتان جواب می‌دهد. هیچ تغییری بدون تأیید شما اعمال نمی‌شود. | امروز دستیار وظایف آیتم کاری می‌سازد و به‌روز می‌کند، کارها را پیدا می‌کند، کامنت می‌گذارد و تایمر را اجرا می‌کند؛ هر تغییر بعد از تأیید شما. دستیار گزارش، ناظر و عامل به‌زودی می‌آیند.                          |
| ar   | قل ما يجب إنجازه، والذكاء الاصطناعي يجهّز لوحتك.       | ينشئ مساعد الذكاء الاصطناعي في Projia المهام ويحدّثها ويجيب عن أسئلتك حول العمل. لا يتغير شيء قبل موافقتك.                               | اليوم ينشئ مساعد المهام عناصر العمل ويحدّثها ويبحث عنها ويعلّق ويشغّل المؤقتات، وكل تغيير بعد موافقتك. أدوار التقارير والمشرف والوكيل قريبًا.                                                                     |
| fr   | Dites ce qu’il faut faire. L’IA prépare votre tableau. | L’assistant IA de Projia crée et met à jour les tâches et répond à vos questions sur le travail. Rien ne change sans votre accord.       | Aujourd’hui, l’assistant de tâches crée et met à jour les éléments de travail, les retrouve, commente et gère les chronos, chaque changement après votre accord. Rapports, superviseur et agent arrivent bientôt. |
| ru   | Скажите, что нужно сделать. ИИ соберёт доску.          | ИИ-помощник Projia создаёт и обновляет задачи и отвечает на вопросы о работе. Ничего не меняется без вашего подтверждения.               | Сейчас помощник по задачам создаёт и обновляет рабочие элементы, ищет их, комментирует и запускает таймеры — каждое изменение после вашего подтверждения. Отчёты, контролёр и агент появятся скоро.               |
| tr   | Yapılacak işi söyleyin. Panoyu yapay zekâ kursun.      | Projia’nın yapay zekâ asistanı görev oluşturur, günceller ve işinizle ilgili soruları yanıtlar. Siz onaylamadan hiçbir şey değişmez.     | Bugün görev asistanı iş öğesi oluşturur ve günceller, işleri bulur, yorum yazar ve zamanlayıcı çalıştırır; her değişiklik sizin onayınızdan sonra. Rapor, denetçi ve ajan rolleri çok yakında.                    |
| zh   | 说出要做的事，AI 帮您排好看板。                        | Projia 的 AI 助手创建和更新任务，并回答有关工作的问题。未经您批准，任何内容都不会改变。                                                  | 目前任务助手可以创建和更新工作项、查找工作、发表评论和计时，每项更改都需您批准。报告、监督员和智能体角色即将推出。                                                                                                |

- [ ] **Step 5:** Run the test command. Expected: PASS.
- [ ] **Step 6: Commit** the seven locale files and the test: `feat(marketing): lead the landing with AI`

### Task 2: AI section under the hero, with honest labels

**Files:**

- Modify: `src/Landing.tsx` (render order; `aiTabs`), `src/sections/AiRoles.tsx`, `src/sections/Masthead.tsx`, `src/styles.css`, the seven locale files
- Test: `tests/values.test.ts`, `tests/pages.test.ts`

**Interfaces:**

- Produces: `ui.soon: string`, `ui.aCan: string[4]` (flattened to `aCan0…aCan3`); `aiTabs[i]: { name, on, pick, soon: string }` where `soon` is `""` for index 0 and `ui.soon` otherwise.

- [ ] **Step 1: Failing tests**

```ts
// values.test.ts
it("marks the three AI roles that are not built yet", () => {
  expect(valsOf("en", "software").aiTabs.map((t) => t.soon)).toEqual(["", "Coming soon", "Coming soon", "Coming soon"]);
});
// pages.test.ts
it("shows the AI section first, in the page and in the menu", () => {
  const html = renderPage(template, "en");
  expect(html.indexOf('id="ai"')).toBeLessThan(html.indexOf('id="views"'));
  expect(html.indexOf('href="#ai"')).toBeLessThan(html.indexOf('href="#views"'));
});
```

- [ ] **Step 2:** Run the test command. Expected: both FAIL.
- [ ] **Step 3: Implement**
  - `Landing.render`: `<AiRoles>` directly after `<Hero>`. `Masthead`: the `#ai` link first.
  - `AiRoles`: a `<ul className="can">` of `aCan0…3` under `aP`; in each tab button and in each panel heading, `<small className="soon">` when the role has `soon`.
  - `.soon`: a small pill, border `1px solid currentColor`, radius 999px, margin-inline-start 8px, font size 12px.
- [ ] **Step 4: Text**

| lang | soon        | aH                        | aP                                                                                | aCan                                                                                                                                         |
| ---- | ----------- | ------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| en   | Coming soon | AI on your team           | It works inside your permissions, and every change waits for your approval.       | Creates tasks · Updates state, priority, assignees and dates · Finds work and answers questions · Comments and runs timers                   |
| fa   | به‌زودی     | هوش مصنوعی در تیم شما     | در محدودهٔ دسترسی شما کار می‌کند و هر تغییر منتظر تأیید شما می‌ماند.              | وظیفه می‌سازد · وضعیت، اولویت، مسئول و تاریخ را تغییر می‌دهد · کارها را پیدا می‌کند و جواب می‌دهد · کامنت می‌گذارد و تایمر را اجرا می‌کند    |
| ar   | قريبًا      | الذكاء الاصطناعي في فريقك | يعمل ضمن صلاحياتك، وكل تغيير ينتظر موافقتك.                                       | ينشئ المهام · يغيّر الحالة والأولوية والمسؤول والتواريخ · يجد العمل ويجيب عن الأسئلة · يعلّق ويشغّل المؤقتات                                 |
| fr   | Bientôt     | L’IA dans votre équipe    | Elle agit dans vos droits, et chaque changement attend votre accord.              | Crée des tâches · Modifie état, priorité, responsables et dates · Retrouve le travail et répond aux questions · Commente et gère les chronos |
| ru   | Скоро       | ИИ в вашей команде        | Он действует в пределах ваших прав, а каждое изменение ждёт вашего подтверждения. | Создаёт задачи · Меняет статус, приоритет, исполнителей и даты · Находит работу и отвечает на вопросы · Комментирует и запускает таймеры     |
| tr   | Çok yakında | Ekibinizde yapay zekâ     | Yetkileriniz içinde çalışır ve her değişiklik onayınızı bekler.                   | Görev oluşturur · Durum, öncelik, atanan ve tarihleri değiştirir · İşleri bulur ve soruları yanıtlar · Yorum yazar ve zamanlayıcı çalıştırır |
| zh   | 即将推出    | 团队中的 AI               | 它在您的权限内工作，每项更改都等待您批准。                                        | 创建任务 · 更改状态、优先级、负责人和日期 · 查找工作并回答问题 · 评论和计时                                                                  |

- [ ] **Step 5:** Run tests and types. Expected: PASS.
- [ ] **Step 6: Commit**: `feat(marketing): move the AI section up and label what is coming`

### Task 3: AI view in the hero

**Files:**

- Create: `src/sections/AiStage.tsx`
- Modify: `src/lib/stage.ts`, `src/Landing.tsx`, `src/sections/Hero.tsx`, `src/styles.css`, the seven locale files
- Test: `tests/values.test.ts`, `tests/motion.test.tsx`

**Interfaces:**

- Produces: `HERO = ["ai", "board", "timeline", "mindmap", "dashboard"] as const`; `SCENES.hero = { n: 5, ms: 3800, loop: true }`; `Vals.prompt: { show: boolean; ask: string; tasks: { n: string; h: string }[] }` (ask = `F.t(U.quote, T.ask)`, tasks = `T.ai` with `F.h(6)`, `F.h(8)`, `F.h(3)`); `AiStage({ v }: SectionProps)`.

- [ ] **Step 1: Failing tests**

```ts
// values.test.ts
it("opens the hero on the AI view, with the team's request and three tasks", () => {
  const v = valsOf("en", "marketing");
  expect(v.heroTabs[0]).toMatchObject({ name: "AI", on: true });
  expect(v.prompt.show).toBe(true);
  expect(v.prompt.ask).toContain(LOCALES.en.teams.marketing[11]);
  expect(v.prompt.tasks.map((t) => t.n)).toEqual(LOCALES.en.teams.marketing[12]);
});
```

In `motion.test.tsx`, "loops only the hero" waits `SCENES.hero.ms * 6` (still expects `1`). Add:

```ts
it("removes the AI panel when another view is picked", () => {
  expect(host.querySelector("[data-stage=hero] .ask")).not.toBeNull();
  click(host.querySelectorAll("[data-scene=hero] .tab")[1]);
  expect(host.querySelector("[data-stage=hero] .ask")).toBeNull();
});
```

- [ ] **Step 2:** Run the test command. Expected: FAIL.
- [ ] **Step 3: Implement**
  - `place()`: `case "ai"` returns the board positions. Cards stay mounted and CSS hides them (`.stage.ai .k { opacity: 0 }`, with `opacity` in the `.k` transition), so the next step brings the board in.
  - `Landing`: `heroNote` gets `ai: U.nAiHero`; `heroTabs` name comes from `U[n]`.
  - `AiStage`: root `div.ask`, rendered inside `.stage` only when `prompt.show`. Two columns: the chat (request bubble `.say`, three proposed rows with hours, the line `a1q`, a mock button `U.approve` that is a `span`, not a control) and the list headed `U.added` with the same three tasks as cards. One column when `.nar`.
  - CSS animation, each with `both` fill: request at 0.2s, proposal at 0.9s, button press at 1.9s, added cards at 2.4s, 2.6s, 2.8s. `.pj.paused .ask *` and `@media (prefers-reduced-motion: reduce)` set `animation: none`, which leaves the finished state. Without JavaScript the animation plays once and ends there.
- [ ] **Step 4: Text**

| lang | ai  | approve     | added              | nAiHero                                                           |
| ---- | --- | ----------- | ------------------ | ----------------------------------------------------------------- |
| en   | AI  | Approve     | Added to the board | Ask in one sentence, approve, and the tasks are on the board.     |
| fa   | AI  | تأیید       | به برد اضافه شد    | با یک جمله بخواهید، تأیید کنید، وظیفه‌ها روی برد هستند.           |
| ar   | AI  | موافقة      | أُضيفت إلى اللوحة  | اطلب بجملة واحدة، ووافق، فتظهر المهام على اللوحة.                 |
| fr   | IA  | Approuver   | Ajouté au tableau  | Demandez en une phrase, approuvez, et les tâches sont au tableau. |
| ru   | ИИ  | Подтвердить | Добавлено на доску | Напишите одну фразу, подтвердите — и задачи на доске.             |
| tr   | AI  | Onayla      | Panoya eklendi     | Tek cümleyle isteyin, onaylayın; görevler panoda.                 |
| zh   | AI  | 批准        | 已添加到看板       | 一句话提出需求，批准后任务就出现在看板上。                        |

- [ ] **Step 5:** Run tests and types. Expected: PASS.
- [ ] **Step 6: Commit**: `feat(marketing): show the AI assistant first in the hero`

### Task 4: Share image, README and visual check

**Files:**

- Modify: `tools/og.html`, `public/og.jpg`, `README.md`

- [ ] **Step 1:** In `tools/og.html` set the new English headline; save a 1200×630 screenshot as `public/og.jpg`. Expected: under 300 KB.
- [ ] **Step 2:** README: a changelist entry "AI first" (added, changed) with a short `دلیل تغییرات (برای PO)` in Persian: بازدیدکننده باید همان اول ببیند که با یک جمله می‌شود برد را با AI چید.
- [ ] **Step 3:** `pnpm --filter marketing build && pnpm --filter marketing test && pnpm --filter marketing check:lint && pnpm --filter marketing check:types && pnpm --filter marketing check:format`. Expected: all succeed.
- [ ] **Step 4:** In the browser at `localhost:3003` check every Review Focus line: `/` and `/fa/` at desktop and 375 px, `/ru/` at 375 px, pause, and a team switch.
- [ ] **Step 5: Commit**: `docs(marketing): share image and changelist for the AI-first landing`
