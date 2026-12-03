/**
 * @fileoverview CallbackForm UI component managing localized form dropdowns,
 * validation feedback, async API inquiry submission, and WhatsApp redirect handoff.
 */

import { APP_CONFIG } from "../config/app.config.js";
import { defaultErrorHandler, escapeHTML } from "../core/ErrorHandler.js";
import { EVENTS } from "../core/EventBus.js";
import { validateCallbackForm } from "../services/validation.service.js";
import { buildCallbackWhatsAppURL } from "../services/whatsapp.service.js";

const DEFAULT_CALLBACK_PACKAGES = Object.freeze([
  "Super Deluxe Umrah Package (₹95,000)",
  "Economy Umrah Package (₹78,000)",
  "Royal 5-Star Haram View Umrah (₹1,38,000)",
  "Ramadan Special Umrah Package (₹1,15,000)",
  "Hajj 2027 Package (₹7,50,000)",
  "Custom Private Family Umrah"
]);

const DEFAULT_CALLBACK_PILGRIMS = Object.freeze([
  "1 Person",
  "2 Persons (Couple)",
  "3 – 4 Family Members",
  "5 – 9 Family Members",
  "10+ Group / Jamat"
]);

const FIELD_ID_MAP = Object.freeze({
  fullName: "cb-name",
  phone: "cb-phone",
  city: "cb-city"
});

/**
 * Interactive Callback Request & Brochure form component.
 */
export class CallbackForm {
  /**
   * @param {{
   *   store: import("../core/AppStore.js").AppStore,
   *   i18n: import("../i18n/I18nLoader.js").I18nLoader,
   *   apiClient: import("../api/ApiClient.js").ApiClient,
   *   eventBus?: import("../core/EventBus.js").EventBus | null,
   *   config?: Object,
   *   errorHandler?: import("../core/ErrorHandler.js").ErrorHandler
   * }} options
   */
  constructor({
    store,
    i18n,
    apiClient,
    eventBus = null,
    config = APP_CONFIG,
    errorHandler = defaultErrorHandler
  }) {
    this.store = store;
    this.i18n = i18n;
    this.apiClient = apiClient;
    this.eventBus = eventBus;
    this.config = config;
    this.errorHandler = errorHandler;
    this._isSubmitting = false;
    this._cleanups = [];
    this._unsubscribes = [];
  }

  /**
   * Populates localized dropdowns, binds validation/submit listeners, and subscribes to language state.
   */
  init() {
    this.errorHandler.safeExecute(() => {
      this.populateDropdowns();

      this._unsubscribes.push(
        this.store.subscribe(() => this.populateDropdowns(), ["currentLang"])
      );

      const form = this.errorHandler.safeGetById("callback-request-form");
      if (!form) return;

      // Clear aria-invalid state immediately as the user edits a field
      Object.values(FIELD_ID_MAP).forEach((fieldId) => {
        const input = this.errorHandler.safeGetById(fieldId);
        if (!input) return;
        const onInput = () => {
          input.removeAttribute("aria-invalid");
          if (typeof input.setCustomValidity === "function") {
            input.setCustomValidity("");
          }
        };
        input.addEventListener("input", onInput);
        this._cleanups.push(() => input.removeEventListener("input", onInput));
      });

      const onSubmit = async (event) => {
        event.preventDefault();
        if (this._isSubmitting) return;
        await this.handleSubmit(form);
      };

      form.addEventListener("submit", onSubmit);
      this._cleanups.push(() => form.removeEventListener("submit", onSubmit));
    }, undefined, "CallbackFormInit");
  }

  /**
   * Populates `#cb-service` and `#cb-pilgrims` dropdown options in the active language.
   */
  populateDropdowns() {
    this.errorHandler.safeExecute(() => {
      const srvSelect = this.errorHandler.safeGetById("cb-service");
      const plgSelect = this.errorHandler.safeGetById("cb-pilgrims");
      if (!srvSelect || !plgSelect) return;

      const savedSrvIdx = srvSelect.selectedIndex >= 0 ? srvSelect.selectedIndex : 0;
      const savedPlgIdx = plgSelect.selectedIndex >= 0 ? plgSelect.selectedIndex : 2;

      const lang = this.store.getState().currentLang;
      const contactData = this.i18n.getTranslation("contact", lang) || {};
      const pkgList = Array.isArray(contactData.cbPackages) && contactData.cbPackages.length
        ? contactData.cbPackages
        : DEFAULT_CALLBACK_PACKAGES;
      const plgList = Array.isArray(contactData.cbPilgrims) && contactData.cbPilgrims.length
        ? contactData.cbPilgrims
        : DEFAULT_CALLBACK_PILGRIMS;

      srvSelect.innerHTML = pkgList
        .map(
          (p, idx) =>
            `<option value="${escapeHTML(p)}"${idx === 0 ? " selected" : ""}>${escapeHTML(p)}</option>`
        )
        .join("");
      plgSelect.innerHTML = plgList
        .map(
          (p, idx) =>
            `<option value="${escapeHTML(p)}"${idx === 2 ? " selected" : ""}>${escapeHTML(p)}</option>`
        )
        .join("");

      if (savedSrvIdx < srvSelect.options.length) srvSelect.selectedIndex = savedSrvIdx;
      if (savedPlgIdx < plgSelect.options.length) plgSelect.selectedIndex = savedPlgIdx;
    }, undefined, "CallbackFormPopulateDropdowns");
  }

  /**
   * Validates inputs, submits inquiry via `ApiClient`, renders status banner, and launches WhatsApp.
   * @param {HTMLFormElement} form
   */
  async handleSubmit(form) {
    const statusBanner = this.errorHandler.safeGetById("callback-form-status");
    const submitBtn = form.querySelector('button[type="submit"]');

    const rawInput = {
      fullName: this.errorHandler.safeGetById("cb-name")?.value,
      phone: this.errorHandler.safeGetById("cb-phone")?.value,
      city: this.errorHandler.safeGetById("cb-city")?.value,
      service: this.errorHandler.safeGetById("cb-service")?.value,
      pilgrims: this.errorHandler.safeGetById("cb-pilgrims")?.value,
      notes: this.errorHandler.safeGetById("cb-notes")?.value
    };

    const validation = validateCallbackForm(rawInput, { requireCity: true });

    if (!validation.valid) {
      Object.entries(FIELD_ID_MAP).forEach(([fieldKey, elId]) => {
        const inputEl = this.errorHandler.safeGetById(elId);
        if (!inputEl) return;
        if (validation.errors[fieldKey]) {
          inputEl.setAttribute("aria-invalid", "true");
        } else {
          inputEl.removeAttribute("aria-invalid");
        }
      });

      if (validation.firstInvalidField && FIELD_ID_MAP[validation.firstInvalidField]) {
        this.errorHandler.safeGetById(FIELD_ID_MAP[validation.firstInvalidField])?.focus();
      }

      if (validation.firstErrorMessage) {
        this._renderWarningBanner(statusBanner, validation.firstErrorMessage);
      }
      return;
    }

    this._isSubmitting = true;
    if (submitBtn) submitBtn.disabled = true;

    try {
      const lang = this.store.getState().currentLang;
      const inquiryPayload = {
        ...validation.sanitized,
        lang
      };

      let apiResponse = null;
      let apiFallback = false;
      try {
        apiResponse = await this.apiClient.submitInquiry(inquiryPayload);
      } catch (apiError) {
        apiFallback = true;
        this.errorHandler.captureError("CallbackFormSubmitInquiry", apiError);
      }

      const waUrl = buildCallbackWhatsAppURL(
        validation.sanitized,
        this.config.agency
      );

      const openResult = this.errorHandler.safeOpenExternalURL(waUrl, "_blank");

      this._renderSuccessBanner(
        statusBanner,
        validation.sanitized.fullName,
        waUrl,
        {
          apiFallback,
          popupBlocked: Boolean(openResult?.blocked)
        }
      );

      this.eventBus?.emit(EVENTS.INQUIRY_SUBMITTED, {
        inquiry: inquiryPayload,
        apiResponse,
        apiFallback
      });

      form.reset();
    } catch (error) {
      this.errorHandler.captureError("CallbackFormHandleSubmit", error);
      this._renderWarningBanner(
        statusBanner,
        "We could not submit your request automatically. Please tap WhatsApp Us directly."
      );
    } finally {
      this._isSubmitting = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  /**
   * Renders an accessible warning alert safely via DOM APIs (no untrusted innerHTML).
   * @private
   * @param {HTMLElement | null} statusBanner
   * @param {string} message
   */
  _renderWarningBanner(statusBanner, message) {
    if (!statusBanner) return;
    statusBanner.classList.remove("hidden");
    statusBanner.setAttribute("role", "alert");
    statusBanner.textContent = "";

    const warnBox = document.createElement("div");
    warnBox.className =
      "p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2";

    const svgNS = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(svgNS, "svg");
    icon.setAttribute("class", "w-4 h-4 text-amber-700 shrink-0 fill-none stroke-current");
    icon.setAttribute("stroke-width", "2");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute(
      "d",
      "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
    );
    const l1 = document.createElementNS(svgNS, "line");
    l1.setAttribute("x1", "12");
    l1.setAttribute("y1", "9");
    l1.setAttribute("x2", "12");
    l1.setAttribute("y2", "13");
    const l2 = document.createElementNS(svgNS, "line");
    l2.setAttribute("x1", "12");
    l2.setAttribute("y1", "17");
    l2.setAttribute("x2", "12.01");
    l2.setAttribute("y2", "17");

    icon.appendChild(path);
    icon.appendChild(l1);
    icon.appendChild(l2);

    const textSpan = document.createElement("span");
    textSpan.textContent = message;

    warnBox.appendChild(icon);
    warnBox.appendChild(textSpan);
    statusBanner.appendChild(warnBox);
  }

  /**
   * Renders a safe success confirmation banner with clickable WhatsApp fallback link.
   * @private
   * @param {HTMLElement | null} statusBanner
   * @param {string} fullName
   * @param {string} waUrl
   * @param {{ apiFallback?: boolean, popupBlocked?: boolean }} [options={}]
   */
  _renderSuccessBanner(statusBanner, fullName, waUrl, options = {}) {
    if (!statusBanner) return;
    statusBanner.classList.remove("hidden");
    statusBanner.setAttribute("role", "status");
    statusBanner.textContent = "";

    const okBox = document.createElement("div");
    okBox.className =
      "p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs md:text-sm";

    const titleEl = document.createElement("strong");
    titleEl.className = "block font-bold text-emerald-900";
    titleEl.textContent = `JazakAllah Khair, ${fullName}!`;
    okBox.appendChild(titleEl);

    let leadText =
      "Opening WhatsApp to connect you directly with our Umrah counselor. If WhatsApp did not open automatically, ";
    if (options.popupBlocked) {
      leadText =
        "Your browser blocked the WhatsApp pop-up window. Please ";
    } else if (options.apiFallback) {
      leadText =
        "Connecting directly via WhatsApp fallback to reach our Umrah counselor right away — ";
    }

    okBox.appendChild(document.createTextNode(leadText));

    const linkEl = document.createElement("a");
    linkEl.href = waUrl;
    linkEl.target = "_blank";
    linkEl.rel = "noopener noreferrer";
    linkEl.className = "underline font-bold text-emerald-800";
    linkEl.textContent = options.popupBlocked
      ? "tap here to open WhatsApp and send your message"
      : "click here to send your message";
    okBox.appendChild(linkEl);
    okBox.appendChild(document.createTextNode("."));

    statusBanner.appendChild(okBox);
  }

  /**
   * Cleans up bound listeners and subscriptions.
   */
  destroy() {
    this._cleanups.forEach((cleanup) => cleanup());
    this._cleanups = [];
    this._unsubscribes.forEach((unsub) => unsub());
    this._unsubscribes = [];
  }
}
