# Profile settings on phones (2026-12-25)

## Added

- `ProfileSettingsMobileNav`: below 768px a menu button and the current page's name; the button opens the settings menu over the page. It closes on a choice, a press outside, or Escape.

## Changed

- `/settings/profile/*`: below 768px the sidebar no longer shares the row with the content, which takes the full width. 768px and up is unchanged.

## Removed

- Nothing.

## دلیل (خواسته‌ی PO)

Projia روی گوشی نصب می‌شود، اما صفحه‌های تنظیمات پروفایل آنجا خوانا نبودند. حالا منو فقط وقتی باز می‌شود که کاربر بخواهد.

## Fixed: workspace and project settings menu in RTL

- Below 768px the menu opened from the button's left edge and ran off the screen in Persian and Arabic. It now opens from the start edge. LTR is unchanged.

دلیل (خواسته‌ی PO): در فارسی، بیش از نیمی از منوی تنظیمات فضای کاری و پروژه روی گوشی بیرون از صفحه بود.
