# Landing Redesign (Artifact) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** یک Artifact زنده از لندینگ جدید Projia که دادهٔ همهٔ صحنه‌ها با نوع تیم بازدیدکننده عوض می‌شود.

**Architecture:** یک صفحه (`project/Main.dc.html`) روی بوم Design. یک شیء `TEAMS` تنها منبع داده است؛ هر صحنه از یک شمارندهٔ گام (`step`) و گذارهای CSS ساخته می‌شود و تابع `layout(view, i, narrow)` جای شش کارت را در هر نما می‌دهد.

**Tech Stack:** HTML، CSS، SVG، JavaScript ساده. بدون کتابخانهٔ انیمیشن.

**Artifact:** https://claude.ai/artifact/ALUQr5BZH8btDFEbHZo1NJ

**Spec:** `docs/superpowers/specs/2026-12-24-landing-redesign-design.md`

## Global Constraints

- متن انگلیسی، ویژگی‌های منطقی CSS، ۳۶۰ تا ۱۴۴۰ پیکسل.
- بدون قیمت، آمار، نام مشتری و «no credit card». چهار نقش AI همیشه `Coming soon`.
- همهٔ جمع‌ها از `TEAMS` حساب می‌شوند.
- `prefers-reduced-motion`: هر صحنه در گام آخر، بدون حرکت خودکار.
- اصلاح نسبت به سند: گره‌های نقشهٔ ذهنی در محصول فقط ماژول‌اند، پس کارت‌ها در نمای Mindmap به **نوار پیشرفت ماژول خودشان** تبدیل می‌شوند، نه به گره.
- موعد در محصول فقط تاریخ است؛ تفاوت منطقهٔ زمانی روی «آخرین به‌روزرسانی» نشان داده می‌شود.

## Review Focus

- عوض کردن تیم وسط اجرای یک صحنه: داده عوض شود و صحنه گیر نکند.
- مبلغ‌های بزرگ ریالی: از کادر بیرون نزند.
- موبایل ۳۶۰: عنوان کارت‌ها خوانا بماند.
- خاموش کردن حرکت وسط چرخش هیرو: همان نما بماند.
- متن فارسی و عربی: جهت درست در دل صفحهٔ انگلیسی.

## Tasks

- [x] **۱. داده و هیرو:** `TEAMS`، `layout()`، انتخاب تیم، چهار نما، توقف. بررسی: هر تیم × هر نما بدون روی‌هم‌افتادگی.
- [x] **۲. کار و ساختار:** بخش‌های ۳ تا ۶ سند.
- [x] **۳. زمان، هزینه، داشبورد، گردش کار:** بخش‌های ۷ تا ۹. بررسی: هزینهٔ داشبورد = مجموع ساعت × نرخ در `TEAMS`.
- [x] **۴. کاربر، AI، دیوار، آزمایش، پرسش‌ها، فوتر:** بخش‌های ۱۰ تا ۱۴.
- [x] **۵. بررسی:** ۱۴۴۰، ۷۶۸ و ۳۶۰ پیکسل، صفحه‌کلید، کاهش حرکت، بدون خطای کنسول.

## بعد از تأیید Artifact (Claude Code)

`TEAMS` و متن‌ها به `apps/marketing/src/i18n/en.ts` و `src/data/teams.ts`، نشانه‌گذاری به `src/render.ts`، CSS به `src/styles.css` و منطق صحنه‌ها به `src/scenes/*.ts` می‌روند. این کار برنامهٔ جداگانه می‌خواهد.
