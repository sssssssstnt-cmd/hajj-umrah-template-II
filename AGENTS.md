# Ummat Hajj Umrah — Ponytail Minimalism & Engineering Rules

Keep this site fast, sacred, dynamic, and minimal in lines of code.

## 1. Ponytail Decision Ladder (Run Before Writing Code)
1. **Does this need to exist?** Skip speculative abstractions, unused props/config, and future-proofing (YAGNI).
2. **Is it already in this repo?** Reuse existing tokens in `css/styles.css`, helpers in `js/core/ErrorHandler.js`, and business rules in `js/config/app.config.js`.
3. **Does native HTML/CSS/browser API do it?** Prefer `<details>`/`<summary>`, `<dialog>`, `popover`, CSS custom properties, `@starting-style`, `::details-content`, and `IntersectionObserver` over custom JS state or libraries.
4. **Keep zero unnecessary dependencies.** This project ships as a zero-build native ES Module + CSS site; never introduce heavy frameworks or npm packages when native web standards suffice.
5. **Write the minimum clean code that works.** Small, surgical diffs; never rewrite untouched files.

**Never cut:** XSS escaping (`escapeHTML`, `setSafeInlineMarkup`), input validation, error handling (`ErrorHandler`), keyboard/screen-reader accessibility, or `prefers-reduced-motion` guards.

## 2. Visual Identity & Sacred Design Tokens
Anchor styling in `:root` tokens inside `css/styles.css` rather than repeating raw hex values or curves:
- **Surfaces:** Ivory Marble (`--ivory-bg: #FBF9F4`), Warm Desert Sand (`--desert-sand: #F7F4EE`), Card Surface (`--card-surface: #FFFDF9`)
- **Brand:** Deep Haram Green (`--emerald-900: #062E22`), Royal Madinah Emerald (`--emerald-700: #0B4F3A`), Kiswah Gold (`--gold-500: #D4AF37`)
- **Motion:** `--ease-sanctuary: cubic-bezier(0.16, 1, 0.3, 1)` — crisp, restrained state-driven feedback, zero decorative AI-slop loops or neon gradients.
- **Sacred Craft:** Zero cartoon emojis (use vector SVGs only), preserve authentic Arabic script (`بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ`, `لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ`) in `Amiri`, maintain WCAG AA contrast (≥ 4.5:1).

## 3. Multilingual & Browser Support Policy
- **Supported languages:** English (`en`), Hindi (`hi`), and Urdu (`ur`, RTL). Every user-facing string must stay in sync across `js/i18n/en.js`, `js/i18n/hi.js`, and `js/i18n/ur.js`.
- **Browser support:** Baseline Widely Available features by default; Newly Available enhancements (`::details-content`, `interpolate-size`, `transition-behavior`) are permitted when they degrade gracefully without extra JS polyfills.

## 4. Verification & Git-Smart Workflow
- Always work on a feature/sub-branch — never commit or push directly to `main` without explicit approval.
- Before committing, run:
  ```bash
  node --test tests/services-and-core.test.mjs
  find js tests -name '*.js' -o -name '*.mjs' | xargs -n1 node -c
  ```
