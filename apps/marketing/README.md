# Projia — marketing site

The public site of **Projia**: the landing page and the price page, in seven languages. It is a static site: one
complete HTML file for each page and language, one client script, no backend of its own.

The approved design is in `docs/superpowers/specs/landing/`. `reference.html` there is the final word on how the
page looks and behaves. Do not publish that file.

## Run, build, deploy

```bash
pnpm --filter marketing dev        # http://localhost:3003
pnpm --filter marketing build      # writes apps/marketing/dist
pnpm --filter marketing preview    # serves the built site on http://localhost:3003
pnpm --filter marketing test       # vitest
```

`pnpm dev` at the repo root also starts this site, beside web (3000), admin (3001) and space (3002).

Deploy: set the variables below, build, and upload `apps/marketing/dist` to any static host. The host must serve
`index.html` for a folder (`/fa/` → `fa/index.html`). There is no server runtime.

## Environment

All are read at build time, so rebuild after a change. Copy `.env.example` to `.env` locally.

| Variable            | Default                 | Meaning                                                                           |
| ------------------- | ----------------------- | --------------------------------------------------------------------------------- |
| `VITE_APP_URL`      | `http://localhost:3000` | Origin of the product: `/sign-up`, `/` (log in) and the chosen plan.              |
| `VITE_API_BASE_URL` | `http://localhost:3010` | API with the plans and prices. It must allow this site in `CORS_ALLOWED_ORIGINS`. |
| `VITE_SITE_URL`     | `https://projia.io`     | Origin of this site: canonical, hreflang, Open Graph, `sitemap`.                  |

## Price page

`/pricing/` (`/fa/pricing/` and so on) shares the menu, footer, fonts and styles of the landing page. Plans, prices,
terms and features are read from `/api/billing/public/pricing/` when the page opens, and every total is the server's own
quote. Nothing about a plan is written in this app except the translated feature names in `src/i18n/pricing`; a feature
without a translation shows the name the product gives it.

A chosen plan stays in the address (`?plan=&seats=&months=`). "Sign up and buy" opens `/pricing?…&next=sign-up` in the
product, which puts the plan in its cart. Set `VITE_WEBSITE_URL` in `apps/web` to this site, and `/pricing` there opens
this page.

## Contact form

The `#contact` section shows our phone and address and posts the form to `/api/instances/contact/`. The messages are in
god mode, under "Contact messages". The phone number is in `src/lib/contact.ts`, the address is `coPlace` in every
locale file. The `contact_form` flag switches the form off; the phone and the address stay. As with the prices, the API
must allow this site in `CORS_ALLOWED_ORIGINS`.

## Tech choice

**Vite, TypeScript and React 19, rendered to HTML at build time.** The earlier page had no framework. This is a
deliberate change: the approved reference is a class with React's model (`state`, `setState`, life cycle), eight
timed scenes and one shared data source, and React is the lowest-risk way to carry it over exactly. No animation,
UI, chart or translation library is used.

The build has three steps: the client bundle, a server bundle of the same page, and `tools/prerender.mjs`, which
writes every page, `sitemap.xml` and `robots.txt`. The browser then takes over the markup with `hydrateRoot`.

## Structure

```
index.html              template of every page
src/entry-client.tsx    loads one language and hydrates the page
src/entry-server.tsx    page, head, sitemap and robots.txt as text
src/Landing.tsx         state, timing of the scenes, renderVals()
src/Pricing.tsx         price page
src/lib/pricing.ts      requests, the choice and the comparison of the price page
src/lib/contact.ts      our phone number, the rules of the form and its request
src/i18n/pricing/*.json text of the price page
src/sections/*.tsx      one file for each section, markup only
src/data/teams.ts       the only source of numbers on the page
src/data/wall.ts        feature wall: category, and the teams each feature matters most to
src/i18n/locales/*.json all text, one file for each language
src/lib/format.ts       numbers, hours, money and dates in each language
src/lib/stage.ts        where the six cards sit in each view
src/lib/chat.ts, people.ts, links.ts, util.ts
src/styles.css          all styles
tools/og.html         source of public/og.jpg
tests/                  text, values, layout, motion and pages
```

`renderVals()` turns state into plain values; the sections only place them. Totals are always worked out from
`data/teams.ts`, never written by hand.

## Addresses

English is at `/`; the others are at `/fa/`, `/ar/`, `/fr/`, `/ru/`, `/tr/` and `/zh/`. The language list opens the
other address and keeps the team with `?team=`. The page never switches by browser language.

## Add a language

1. Copy `src/i18n/locales/en.json`, translate the values, keep the keys and the `{a}`, `{b}`, `{p}`, `{t}`, `{u}`
   placeholders. `Projia` and `Intake` are never translated.
2. Add the code to `LANGS` in `src/i18n/index.ts` and the file to `LOCALES` in `src/entry-server.tsx`. TypeScript
   then points at the tables that need an entry: `LC`, `HOUR` and `RIAL` in `lib/format.ts`, `LANG` in `lib/people.ts`.
3. Add the option to the two lists in `sections/Header.tsx` and `sections/Personal.tsx`.
4. For a right-to-left language, extend `isRtl` and the `[lang=fa]`, `[lang=ar]` rules in `styles.css`.
5. For another script, add its font (see below).

## Add a team

1. Add the key to `TeamKey`, `BASE` and `CREW` in `src/data/teams.ts`, and its letter to `LETTER` in `Landing.tsx`.
2. Add its text to `teams` in every locale file, in the order of `TeamText` in `src/i18n/index.ts`.
3. Add its colours, `--t` and `--s`, at the top of `styles.css`, and its letter to the features in `data/wall.ts`.

## Things to keep

- **Spaces from `Intl`.** Node and browsers write different narrow spaces. Everything goes through `plainSpaces`, or
  hydration breaks.
- **`inset-inline-start`, not `left`,** for cards and labels. Only the line drawings are mirrored in right-to-left.
- **`iso`** wraps Latin names in Persian and Arabic sentences, so the word order stays right.
- **No `letter-spacing`** in Persian, Arabic and Chinese. It pulls joined letters apart.
- **Currencies are never added together.**
- **Positional keys.** Lists use their index as key, so a card keeps its element, and its movement, when the team changes.

## Motion

A scene goes to its first step as it enters, plays once when it is well in view and stops outside it. Only the hero
loops. Pause keeps scenes in view where they are; Play moves on at once, or starts again if all of them are finished.
The label of the button follows what is really moving. With `prefers-reduced-motion` nothing starts by itself and
every scene shows its finished state, which is also what a visitor without JavaScript sees.

## Fonts and images

Fonts are served from this site. Inter, Plus Jakarta Sans and Noto Sans SC come from Fontsource; `vite.config.ts` gives
them the family names and weights of the reference. Only the Chinese page links Noto Sans SC. Vazirmatn is in
`public/fonts/vazirmatn` with its OFL licence, and a browser fetches it only for Persian or Arabic text. The two
people in the "own language" section use it on every page.

`public/og.jpg` is a screenshot of `tools/og.html` at 1200×630. Take it again when the English headline changes, and
keep it under 300 KB.

## License

The app is part of this AGPL-3.0 repository. At the PO's request the pages do not name
the Plane platform. The license notices in the repository and the source link inside the product must stay.

## Changelist

### AI first

Added:

- An AI view in the hero, shown first: a request, three proposed tasks, the approval and the new tasks.
- "Coming soon" on the reporting, supervisor and agent roles, and a list of what the task assistant does today.

Changed:

- Headline, subtitle, the AI FAQ answer and `public/og.jpg`, in seven languages where there is text.
- The AI section and its menu link come first.

#### دلیل تغییرات (برای PO)

بازدیدکننده باید همان اول ببیند که با یک جمله می‌شود برد را با AI چید. قابلیت‌های ساخته‌نشده با برچسب «به‌زودی» آمده‌اند.

### Landing redesign

Added:

- React 19 page rendered to static HTML in seven languages, with `canonical`, `hreflang` and a full `sitemap.xml`.
- Five teams that switch the colour and the data of every scene.
- Sixteen sections with eight timed scenes, two sliders, a pause button and a reduced-motion mode.
- `VITE_APP_URL`, and `VITE_SITE_URL` now takes effect.
- Vitest tests for text, totals, layout, motion and pages.

Changed:

- `public/og.jpg` has the new headline and colours.
- Fonts: Plus Jakarta Sans, Vazirmatn and Noto Sans SC join Inter.

Changed against the reference, at the PO's request:

- The footer has no credit line for the Plane platform.
- The price page is a page of this site, and the price links open it. The logo opens the front page.
- The main menu stays on screen while the page scrolls, and the team switch sticks under it. In the reference only the
  team switch stayed.
- A menu button on narrow screens opens the menu links, and on phones also log-in and sign-up. In the reference these
  were hidden there.

Fixed against the reference, which compared with a state that was one update behind:

- The motion button said "Play" while a scene was moving, after "Run it again" on a scene still in progress.
- The narrow layout could stay on after two quick size changes.

Removed:

- The waitlist form and `VITE_WAITLIST_ENDPOINT`, `VITE_LOCALE`, the dark theme and its button, and the earlier text and styles.

#### دلیل تغییرات (برای PO)

صفحهٔ قبلی فقط انگلیسی بود و محصول را با متن توضیح می‌داد. صفحهٔ جدید محصول را در حال کار نشان می‌دهد: بازدیدکننده نوع
تیمش را انتخاب می‌کند و همهٔ صحنه‌ها پروژه‌ای شبیه پروژهٔ خودش می‌شوند. هفت زبان، هرکدام با آدرس خودش، برای موتور جستجو
آماده‌اند. صفحهٔ قیمت‌ها بخشی از همین سایت شد تا بازدیدکننده همان ظاهر و منو را ببیند. منوی اصلی هنگام اسکرول و در گوشی (با دکمهٔ منو) در دسترس می‌ماند. فرم لیست انتظار برداشته شد، چون حالا مسیر اصلی شروع آزمایش ۱۴روزه است.

### Contact us

Added:

- A contact section with a form, our phone and our address, in seven languages. "Contact" is in the menu and the
  footer; the footer of both pages also shows the phone and the address.
- API: `ContactMessage`, `POST /api/instances/contact/` for visitors (5 a minute from one address, with a trap field for
  programs) and `/api/instances/contact-messages/` for instance admins only.
- God mode: "Contact messages" lists the new, handled or all messages, marks them handled and deletes them for good.
- The `contact_form` flag, on by default and granted to every plan. A visitor has no plan, so only the system default
  counts.

Changed:

- Below 1280 px the menu button replaces the menu in every language, because seven links no longer fit on one line.

#### دلیل تغییرات (برای PO)

بازدیدکننده باید بتواند بدون ثبت‌نام با ما تماس بگیرد یا شماره‌اش را بگذارد. پیام‌ها یک‌جا در God-mode می‌آیند تا هیچ‌کدام
بی‌جواب نماند.

### Copyright line

Added: the footer of both pages names the copyright holder, شرکت بینش خط سوم, in seven languages.

#### دلیل تغییرات (برای PO)

بازدیدکننده باید بداند کپی‌رایت متعلق به کدام شرکت است.
