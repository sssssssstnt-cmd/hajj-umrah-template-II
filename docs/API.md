# API Layer Documentation — `ApiClient`

## 1. Purpose

`js/api/ApiClient.js` provides a unified asynchronous transport facade between UI components (`UmmatApp`, `CallbackForm`) and backend data sources. Today it returns immediately resolved `Promise`s backed by `APP_CONFIG` (`ENV.API_MODE === "mock"`), while providing built-in timeout handling, uniform envelopes, `ApiError` normalization, and adapter hooks for REST and Firebase.

---

## 2. Configuration (`js/config/env.js`)

| Setting | Default | Description |
| :--- | :--- | :--- |
| `ENV.API_MODE` | `"mock"` | Transport mode: `"mock"`, `"rest"`, or `"firebase"` |
| `ENV.API_BASE_URL` | `"/api/v1"` | Base URL prefix used when `API_MODE === "rest"` |
| `ENV.REQUEST_TIMEOUT_MS` | `10000` | `AbortController` timeout in milliseconds for REST requests |
| `ENV.MOCK_DELAY_MS` | `0` | Optional artificial latency for testing loading states |

> **CSP Note**: When pointing `API_BASE_URL` to an external origin (for example `https://api.ummats.com` or Firebase endpoints), add that origin to the `connect-src` directive in `index.html`'s `<meta http-equiv="Content-Security-Policy">`.

---

## 3. Response & Error Contract

### Success Envelope
Every `ApiClient` method resolves to:
```json
{
  "ok": true,
  "data": {},
  "meta": {
    "source": "mock",
    "timestamp": "2026-11-23T13:30:00.000Z"
  }
}
```

### Failure (`ApiError`)
HTTP errors (`!response.ok`), network failures, timeouts (`408 REQUEST_TIMEOUT`), and invalid payloads (`400 INVALID_PAYLOAD`) throw an `ApiError` instance:
```js
{
  name: "ApiError",
  message: "Request timed out.",
  status: 408,
  code: "REQUEST_TIMEOUT",
  details: null
}
```

---

## 4. Available Methods

### `apiClient.getPackages(filters = {})`
Fetches all Umrah packages or filters by `{ id, featured }`.
- **REST Endpoint**: `GET /api/v1/packages?featured=...&id=...`
- **Returns**: `{ ok: true, data: UmrahPackage[], meta }`

### `apiClient.getHajjPackage()`
Fetches the Hajj 2027 Platinum package configuration, pricing tiers, inclusions, exclusions, and 36-day itinerary.
- **REST Endpoint**: `GET /api/v1/packages/hajj-2027`
- **Returns**: `{ ok: true, data: HajjPackage, meta }`

### `apiClient.getSpecialServices()`
Fetches complementary services (Hajj 2027, Custom Private Family Umrah, Ziyarat & Visa extensions).
- **REST Endpoint**: `GET /api/v1/services`
- **Returns**: `{ ok: true, data: SpecialService[], meta }`

### `apiClient.getDocumentsAndFaqs()`
Fetches registration document checklist items and FAQ entries.
- **REST Endpoint**: `GET /api/v1/content/faq-documents`
- **Returns**: `{ ok: true, data: { documentsRequired, faqs }, meta }`

### `apiClient.submitInquiry(payload)`
Submits a pilgrim callback / quote inquiry.
- **REST Endpoint**: `POST /api/v1/inquiries`
- **Payload**:
  ```json
  {
    "fullName": "Mohammed Irfan Shaikh",
    "phone": "98765 43210",
    "cleanPhone": "9876543210",
    "city": "Mumbai",
    "service": "Super Deluxe Umrah Package (₹95,000)",
    "pilgrims": "3 – 4 Family Members",
    "notes": "Wheelchair required",
    "lang": "en"
  }
  ```
- **Mock Response**:
  ```json
  {
    "ok": true,
    "data": {
      "inquiryId": "INQ-...",
      "status": "accepted",
      "channel": "whatsapp_handoff",
      "receivedAt": "2026-11-23T13:30:00.000Z",
      "payload": { ... }
    },
    "meta": { "source": "mock", "timestamp": "..." }
  }
  ```

### `apiClient.submitBooking(payload)`
Submits a structured booking pre-registration payload for future online advance payments / CRM integration.
- **REST Endpoint**: `POST /api/v1/bookings`
- **Mock Response**: `{ ok: true, data: { bookingRef: "UMM-...", status: "pending_verification", ... }, meta }`

---

## 5. Switching to REST or Firebase

### REST Backend
1. Set `API_MODE: "rest"` and `API_BASE_URL: "https://api.ummats.com/v1"` in `js/config/env.js`.
2. Update `connect-src` in `index.html` to allow your API origin.
3. Ensure endpoints return `{ "data": ... }` JSON payloads (or raw JSON objects/arrays).

### Firebase Adapter
Pass a `firebaseAdapter` implementing `getPackages`, `getHajjPackage`, `getSpecialServices`, `getDocumentsAndFaqs`, `submitInquiry`, and `submitBooking` into `new ApiClient({ mode: "firebase", firebaseAdapter })` inside `js/main.js`. Missing adapter methods throw a structured `ApiError` (`501 FIREBASE_ADAPTER_UNAVAILABLE`). No UI component changes are required.
