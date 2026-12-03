# Architecture Guide — Ummat Hajj Umrah Tours & Travels

## 1. Overview

This codebase uses a zero-build, native ES Module (`<script type="module">`) layered frontend architecture designed for static edge hosting (GitHub Pages / Cloudflare Pages) while maintaining clean separation of concerns, reactive state management, pure testable services, and backend readiness.

---

## 2. Directory Structure

```text
ummat hajj umrah/
├── index.html                      # Semantic HTML shell & Tailwind layout
├── css/
│   └── styles.css                  # Serene Sanctuary theme, royal gold hover, splash FLIP styles
├── images/                         # Brand logo & sanctuary photography
├── docs/
│   ├── ARCHITECTURE.md             # System architecture, state flow, extension guide
│   └── API.md                      # ApiClient contract & REST/Firebase switch guide
└── js/
    ├── main.js                     # UmmatApp composition root & lifecycle orchestrator
    ├── config/
    │   ├── env.js                  # Runtime environment flags (ENV, DEBUG, API_MODE, API_BASE_URL)
    │   └── app.config.js           # Immutable business catalog, agency metadata, rules, timings
    ├── core/
    │   ├── AppStore.js             # Reactive state store (currentLang, journeyMode, sharingState, estimatorInput, splashCompleted)
    │   ├── EventBus.js             # Decoupled pub/sub bus with listener error isolation
    │   └── ErrorHandler.js         # Safe storage, safe DOM queries, safe URL navigation, XSS escaping, logging
    ├── services/
    │   ├── estimator.service.js    # Pure family cost, room sharing delta & group discount formulas
    │   ├── whatsapp.service.js     # Pure multilingual WhatsApp message & wa.me URL builders
    │   └── validation.service.js   # Pure phone, text sanitization & callback form validation
    ├── api/
    │   └── ApiClient.js            # Scalable mock/REST/Firebase API client & ApiError
    ├── i18n/
    │   ├── I18nLoader.js           # Translation lookup, RTL/LTR detection & DOM localization applier
    │   ├── en.js                   # English dictionary
    │   ├── hi.js                   # Hindi (हिन्दी) dictionary
    │   └── ur.js                   # Urdu (اردو) dictionary
    └── components/
        ├── SplashIntro.js          # 0.9s Sacred Logo FLIP animation & skip controls
        ├── Navbar.js               # Language switcher, journey tabs, mobile drawer, metadata hydration
        ├── PackageCards.js         # Boarding-pass package cards, room sharing pills, special services
        ├── CostEstimator.js        # Interactive family quote controls & itemized breakdown
        ├── Tutorial.js             # Umrah / Hajj step-by-step pilgrim guide tabs
        ├── FAQ.js                  # Required registration documents & FAQ accordion
        └── CallbackForm.js         # Callback inquiry validation, ApiClient submission & WhatsApp handoff
```

---

## 3. Layer Responsibilities & Dependency Rules

1. **Configuration (`js/config/`)**:
   - Holds immutable constants (`UPPER_SNAKE_CASE`, frozen via `Object.freeze` / `deepFreeze`).
   - `env.js` must contain **zero business catalog logic**; `app.config.js` must contain **zero environment flags or DOM code**.
2. **Core Infrastructure (`js/core/`)**:
   - `ErrorHandler`: wraps `localStorage`, DOM queries, external URL opening (`https:`/`http:` allowlist), HTML escaping, and async boundaries.
   - `EventBus`: synchronous publish/subscribe with `try/catch` isolation per subscriber.
   - `AppStore`: single source of truth for reactive UI state.
3. **Pure Business Services (`js/services/`)**:
   - **Zero DOM dependencies** (`document` / `window` are never accessed here).
   - Every function takes explicit inputs and returns deterministic outputs so services can run directly under Node.js unit tests.
4. **API Layer (`js/api/`)**:
   - Abstracts catalog fetching (`getPackages()`, `getHajjPackage()`, `getSpecialServices()`, `getDocumentsAndFaqs()`) and mutations (`submitInquiry()`, `submitBooking()`).
   - UI components never call `fetch()` directly.
5. **UI Components (`js/components/`)**:
   - Every component follows a uniform lifecycle contract: `init()`, `render()` (for reactive components), and `destroy()`.
   - Components subscribe to `AppStore`, render templates safely (escaping untrusted/data strings via `escapeHTML` or building DOM nodes via `textContent`), and dispatch state actions (`store.setLanguage`, `store.setPackageSharing`, `store.updateEstimatorInput`, etc.).

---

## 4. State Management & Data Flow

```text
User Interaction (DOM event)
        │
        ▼
UI Component handler (e.g. PackageCards / CostEstimator / Navbar)
        │  delegates validation/calculations to Pure Services
        ▼
AppStore action (setLanguage / setJourneyMode / setPackageSharing / updateEstimatorInput / setSplashCompleted)
        │
        ├──► Persists preferences safely via ErrorHandler.safeStorageSet(...)
        ├──► Emits granular EVENTS.* on EventBus
        └──► Notifies key-filtered Store subscribers
                │
                ▼
        Subscribed Components re-render affected DOM slices cleanly
```

### Managed State Keys in `AppStore`

| State Key | Type | Default | Persistence |
| :--- | :--- | :--- | :--- |
| `currentLang` | `"en" \| "hi" \| "mr" \| "ur"` | `"en"` | `localStorage["ummat_lang"]` |
| `journeyMode` | `"umrah" \| "hajj"` | `"umrah"` | `localStorage["ummat_journey"]` + URL query/hash |
| `sharingState` | `Record<string, "quad" \| "triple" \| "double">` | All `"quad"` | In-memory reactive across language switches |
| `estimatorInput` | `{ packageId, sharingId, cityId, month, adults, children, infants }` | Economy / Quad / Mumbai / 2 Adults | In-memory reactive |
| `splashCompleted` | `boolean` | `false` | Session lifecycle flag |
| `packages` | `Array<Object>` | `APP_CONFIG.umrahPackages` | Synced via `ApiClient.getPackages()` |

---

## 5. Naming Conventions

- **Classes & Component Modules**: `PascalCase` (`AppStore`, `EventBus`, `ErrorHandler`, `ApiClient`, `I18nLoader`, `SplashIntro`, `Navbar`, `PackageCards`, `CostEstimator`, `Tutorial`, `FAQ`, `CallbackForm`).
- **Functions & Methods**: `camelCase` (`calculateUmrahEstimate`, `buildWhatsAppURL`, `validateCallbackForm`, `init`, `render`, `destroy`).
- **Immutable Constants**: `UPPER_SNAKE_CASE` (`ENV`, `APP_CONFIG`, `BUSINESS_RULES`, `STORAGE_KEYS`, `SPLASH_TIMINGS`, `EVENTS`, `SUPPORTED_LANGUAGES`).

---

## 6. Extension Guidelines

### Adding a New Umrah Package
1. Add the package entry to `APP_CONFIG.umrahPackages` in `js/config/app.config.js` (or serve it from your backend `/packages` endpoint).
2. Add localized package copy for `hi`, `mr`, and `ur` under `HI_PACKAGES`, `MR_PACKAGES`, `UR_PACKAGES` in `js/i18n/{hi,mr,ur}.js`.
3. `PackageCards`, `CostEstimator`, and `AppStore` pick it up automatically.

### Adding a New Language
1. Create `js/i18n/<code>.js` matching the 30 keys of `EN_TRANSLATIONS`, `EN_PACKAGE_UI`, and package fields.
2. Register it in `js/i18n/I18nLoader.js` (`SUPPORTED_LANGUAGES`, `TRANSLATION_DICTIONARIES`, `PACKAGE_DICTIONARIES`) and `VALID_LANGUAGES` in `js/core/AppStore.js`.
3. Add WhatsApp templates for the new code in `js/services/whatsapp.service.js` and add `[data-lang-btn="<code>"]` buttons in `index.html`.

### Adding a New UI Component
1. Create `js/components/<ComponentName>.js` exporting a `PascalCase` class with `init()` and `destroy()` methods.
2. Inject `{ store, i18n, apiClient, eventBus, errorHandler }` via constructor options (avoid importing singletons where injection makes testing easy).
3. Register the component lifecycle inside `UmmatApp` in `js/main.js`.

### Switching from Mock Data to Live REST or Firebase
See [API.md](./API.md) for endpoint contracts and configuration steps.
