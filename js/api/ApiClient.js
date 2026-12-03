/**
 * @fileoverview Scalable API transport layer (`ApiClient`) supporting mock data today
 * and immediate switchover to REST or Firebase backends via `ENV.API_MODE`.
 */

import { APP_CONFIG } from "../config/app.config.js";
import { ENV } from "../config/env.js";
import { defaultErrorHandler } from "../core/ErrorHandler.js";

/**
 * Structured API error for transport, timeout, and validation failures.
 */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, code?: string, details?: unknown }} [options={}]
   */
  constructor(message, options = {}) {
    super(message);
    this.name = "ApiError";
    this.status = options.status ?? 500;
    this.code = options.code ?? "API_ERROR";
    this.details = options.details ?? null;
  }
}

/**
 * Safely clones plain data objects so callers cannot mutate shared mock state.
 * @template T
 * @param {T} data
 * @returns {T}
 */
function cloneData(data) {
  if (data === undefined) return undefined;
  if (typeof structuredClone === "function") {
    return structuredClone(data);
  }
  return JSON.parse(JSON.stringify(data));
}

/**
 * Generates a deterministic-format unique client reference ID for inquiries/bookings.
 * @param {string} prefix
 * @returns {string}
 */
function createReferenceId(prefix) {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

/**
 * Unified API Client for packages, bookings, and inquiries.
 */
export class ApiClient {
  /**
   * @param {{
   *   baseUrl?: string,
   *   mode?: "mock" | "rest" | "firebase",
   *   timeoutMs?: number,
   *   mockDelayMs?: number,
   *   mockCatalog?: Object,
   *   fetchImpl?: typeof fetch | null,
   *   firebaseAdapter?: Object | null,
   *   errorHandler?: import("../core/ErrorHandler.js").ErrorHandler
   * }} [options={}]
   */
  constructor(options = {}) {
    this.baseUrl = String(options.baseUrl ?? ENV.API_BASE_URL).replace(/\/+$/, "");
    this.mode = options.mode ?? ENV.API_MODE;
    this.timeoutMs = Number(options.timeoutMs ?? ENV.REQUEST_TIMEOUT_MS);
    this.mockDelayMs = Number(options.mockDelayMs ?? ENV.MOCK_DELAY_MS);
    this.mockCatalog = options.mockCatalog ?? APP_CONFIG;
    this.fetchImpl =
      options.fetchImpl ?? (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    this.firebaseAdapter = options.firebaseAdapter ?? null;
    this.errorHandler = options.errorHandler ?? defaultErrorHandler;
  }

  /**
   * Optional simulated delay helper (0ms by default for instant mock resolution).
   * @private
   * @returns {Promise<void>}
   */
  _maybeDelay() {
    if (!this.mockDelayMs || this.mockDelayMs <= 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => setTimeout(resolve, this.mockDelayMs));
  }

  /**
   * Builds a standardized API response envelope.
   * @template T
   * @param {T} data
   * @param {string} [source=this.mode]
   * @returns {{ ok: true, data: T, meta: { source: string, timestamp: string } }}
   */
  _ok(data, source = this.mode) {
    return {
      ok: true,
      data,
      meta: {
        source,
        timestamp: new Date().toISOString()
      }
    };
  }

  /**
   * Executes a Firebase adapter method with uniform error normalization.
   * @private
   * @param {string} methodName
   * @param {...unknown} args
   * @returns {Promise<{ ok: true, data: any, meta: { source: string, timestamp: string } }>}
   */
  async _callFirebase(methodName, ...args) {
    const adapterFn = this.firebaseAdapter?.[methodName];
    if (typeof adapterFn !== "function") {
      const err = new ApiError(
        `Firebase adapter does not implement "${methodName}".`,
        {
          status: 501,
          code: "FIREBASE_ADAPTER_UNAVAILABLE"
        }
      );
      this.errorHandler.captureError("ApiClientFirebase", err, { methodName });
      throw err;
    }

    try {
      const data = await adapterFn.apply(this.firebaseAdapter, args);
      return this._ok(data, "firebase");
    } catch (error) {
      if (error instanceof ApiError) {
        this.errorHandler.captureError("ApiClientFirebase", error, { methodName });
        throw error;
      }
      const wrapped = new ApiError(
        error?.message || `Firebase request "${methodName}" failed.`,
        {
          status: error?.status ?? 503,
          code: error?.code || "FIREBASE_ERROR",
          details: error
        }
      );
      this.errorHandler.captureError("ApiClientFirebase", wrapped, { methodName });
      throw wrapped;
    }
  }

  /**
   * Executes an HTTP REST request with AbortController timeout and uniform error parsing.
   * @param {string} endpoint
   * @param {{ method?: string, headers?: Record<string, string>, body?: unknown }} [options={}]
   * @returns {Promise<{ ok: true, data: any, meta: { source: string, timestamp: string } }>}
   */
  async request(endpoint, options = {}) {
    if (!this.fetchImpl) {
      throw new ApiError("Fetch API is unavailable in this environment.", {
        status: 503,
        code: "FETCH_UNAVAILABLE"
      });
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const hasValidTimeout = Number.isFinite(this.timeoutMs) && this.timeoutMs > 0;
    const timer = controller && hasValidTimeout
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : null;

    const normalizedPath = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = `${this.baseUrl}${normalizedPath}`;

    try {
      const response = await this.fetchImpl(url, {
        method: options.method || "GET",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(options.headers || {})
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller?.signal
      });

      let parsedBody = null;
      const contentType = String(response.headers?.get?.("content-type") || "").toLowerCase();
      if (response.status !== 204 && contentType.includes("application/json")) {
        if (typeof response.text === "function") {
          const rawText = await response.text();
          if (rawText && rawText.trim()) {
            try {
              parsedBody = JSON.parse(rawText);
            } catch (parseErr) {
              throw new ApiError("Invalid JSON payload returned by API.", {
                status: response.status || 502,
                code: "INVALID_JSON",
                details: parseErr
              });
            }
          }
        } else if (typeof response.json === "function") {
          parsedBody = await response.json();
        }
      } else if (response.status !== 204 && typeof response.text === "function") {
        const text = await response.text();
        parsedBody = text ? { message: text } : null;
      }

      if (!response.ok) {
        throw new ApiError(
          parsedBody?.message || `API request failed with status ${response.status}`,
          {
            status: response.status,
            code: parsedBody?.code || "HTTP_ERROR",
            details: parsedBody
          }
        );
      }

      const data = parsedBody && "data" in parsedBody ? parsedBody.data : parsedBody;
      return this._ok(data, "rest");
    } catch (error) {
      if (error instanceof ApiError) {
        this.errorHandler.captureError("ApiClientRequest", error, { url });
        throw error;
      }
      const isAbort = error?.name === "AbortError";
      const wrapped = new ApiError(
        isAbort ? "Request timed out." : error?.message || "Network request failed.",
        {
          status: isAbort ? 408 : 503,
          code: isAbort ? "REQUEST_TIMEOUT" : "NETWORK_ERROR",
          details: error
        }
      );
      this.errorHandler.captureError("ApiClientRequest", wrapped, { url });
      throw wrapped;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Fetches Umrah packages list (supports optional `{ featured, id }` filter).
   * @param {{ featured?: boolean, id?: string }} [filters={}]
   * @returns {Promise<{ ok: true, data: Array<Object>, meta: Object }>}
   */
  async getPackages(filters = {}) {
    const safeFilters = filters && typeof filters === "object" ? filters : {};

    if (this.mode === "rest") {
      const query = new URLSearchParams();
      if (safeFilters.featured !== undefined) query.set("featured", String(safeFilters.featured));
      if (safeFilters.id) query.set("id", String(safeFilters.id));
      const suffix = query.toString() ? `?${query.toString()}` : "";
      return this.request(`/packages${suffix}`);
    }

    if (this.mode === "firebase") {
      return this._callFirebase("getPackages", safeFilters);
    }

    await this._maybeDelay();
    let list = cloneData(this.mockCatalog.umrahPackages || []);
    if (safeFilters.id) {
      list = list.filter((pkg) => pkg.id === safeFilters.id);
    }
    if (safeFilters.featured !== undefined) {
      list = list.filter((pkg) => Boolean(pkg.featured) === Boolean(safeFilters.featured));
    }
    return this._ok(list, "mock");
  }

  /**
   * Fetches official Hajj 2027 Platinum package details.
   * @returns {Promise<{ ok: true, data: Object, meta: Object }>}
   */
  async getHajjPackage() {
    if (this.mode === "rest") {
      return this.request("/packages/hajj-2027");
    }
    if (this.mode === "firebase") {
      return this._callFirebase("getHajjPackage");
    }
    await this._maybeDelay();
    return this._ok(cloneData(this.mockCatalog.hajj2027 || {}), "mock");
  }

  /**
   * Fetches complementary special services (Hajj, Custom Private Family, Ziyarat).
   * @returns {Promise<{ ok: true, data: Array<Object>, meta: Object }>}
   */
  async getSpecialServices() {
    if (this.mode === "rest") {
      return this.request("/services");
    }
    if (this.mode === "firebase") {
      return this._callFirebase("getSpecialServices");
    }
    await this._maybeDelay();
    return this._ok(cloneData(this.mockCatalog.specialServices || []), "mock");
  }

  /**
   * Fetches required registration documents and FAQs.
   * @returns {Promise<{ ok: true, data: { documentsRequired: Array<Object>, faqs: Array<Object> }, meta: Object }>}
   */
  async getDocumentsAndFaqs() {
    if (this.mode === "rest") {
      return this.request("/content/faq-documents");
    }
    if (this.mode === "firebase") {
      return this._callFirebase("getDocumentsAndFaqs");
    }
    await this._maybeDelay();
    return this._ok(
      cloneData({
        documentsRequired: this.mockCatalog.documentsRequired || [],
        faqs: this.mockCatalog.faqs || []
      }),
      "mock"
    );
  }

  /**
   * Submits a callback or package inquiry payload.
   * @param {{
   *   fullName: string,
   *   phone: string,
   *   city?: string,
   *   service?: string,
   *   pilgrims?: string,
   *   notes?: string,
   *   lang?: string
   * }} payload
   * @returns {Promise<{ ok: true, data: Object, meta: Object }>}
   */
  async submitInquiry(payload) {
    if (!payload || typeof payload !== "object") {
      throw new ApiError("Inquiry payload is required.", {
        status: 400,
        code: "INVALID_PAYLOAD"
      });
    }

    if (this.mode === "rest") {
      return this.request("/inquiries", {
        method: "POST",
        body: payload
      });
    }

    if (this.mode === "firebase") {
      return this._callFirebase("submitInquiry", payload);
    }

    await this._maybeDelay();
    return this._ok(
      {
        inquiryId: createReferenceId("INQ"),
        status: "accepted",
        channel: "whatsapp_handoff",
        receivedAt: new Date().toISOString(),
        payload: cloneData(payload)
      },
      "mock"
    );
  }

  /**
   * Submits a structured booking pre-registration request (ready for live checkout/CRM).
   * @param {Object} payload
   * @returns {Promise<{ ok: true, data: Object, meta: Object }>}
   */
  async submitBooking(payload) {
    if (!payload || typeof payload !== "object") {
      throw new ApiError("Booking payload is required.", {
        status: 400,
        code: "INVALID_PAYLOAD"
      });
    }

    if (this.mode === "rest") {
      return this.request("/bookings", {
        method: "POST",
        body: payload
      });
    }

    if (this.mode === "firebase") {
      return this._callFirebase("submitBooking", payload);
    }

    await this._maybeDelay();
    return this._ok(
      {
        bookingRef: createReferenceId("UMM"),
        status: "pending_verification",
        receivedAt: new Date().toISOString(),
        payload: cloneData(payload)
      },
      "mock"
    );
  }
}
