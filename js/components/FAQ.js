/**
 * @fileoverview FAQ and Required Documents UI component rendering localized
 * registration checklist cards and native HTML `<details>`/`<summary>` FAQ disclosures.
 */

import { APP_CONFIG } from "../config/app.config.js";
import { defaultErrorHandler, escapeHTML } from "../core/ErrorHandler.js";

/**
 * Renders the Required Documents grid and native FAQ disclosures.
 */
export class FAQ {
  /**
   * @param {{
   *   store: import("../core/AppStore.js").AppStore,
   *   i18n: import("../i18n/I18nLoader.js").I18nLoader,
   *   config?: Object,
   *   errorHandler?: import("../core/ErrorHandler.js").ErrorHandler
   * }} options
   */
  constructor({
    store,
    i18n,
    config = APP_CONFIG,
    errorHandler = defaultErrorHandler
  }) {
    this.store = store;
    this.i18n = i18n;
    this.config = config;
    this.errorHandler = errorHandler;
    this._unsubscribes = [];
  }

  /**
   * Subscribes to language changes and renders initial documents & FAQs.
   */
  init() {
    this.errorHandler.safeExecute(() => {
      this._unsubscribes.push(
        this.store.subscribe(() => this.render(), ["currentLang"])
      );
      this.render();
    }, undefined, "FAQInit");
  }

  /**
   * Renders both `#documents-grid` and `#faq-accordion` in the current language.
   */
  render() {
    this.renderDocuments();
    this.renderFaqs();
  }

  /**
   * Renders the 6 required documents cards.
   */
  renderDocuments() {
    this.errorHandler.safeExecute(() => {
      const docsContainer = this.errorHandler.safeGetById("documents-grid");
      if (!docsContainer) return;

      const lang = this.store.getState().currentLang;
      const translatedDocs = this.i18n.getTranslation("documentsList", lang);
      const docsList =
        Array.isArray(translatedDocs) && translatedDocs.length
          ? translatedDocs
          : (this.config.documentsRequired || []);

      docsContainer.innerHTML = docsList
        .map(
          (doc, idx) => `
          <div class="sanctuary-card p-6 rounded-2xl flex items-start gap-4">
            <div class="w-10 h-10 rounded-xl bg-gold-gradient text-emerald-950 font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm">
              0${idx + 1}
            </div>
            <div>
              <h4 class="font-bold text-emerald-950 text-base">${escapeHTML(doc.title)}</h4>
              <p class="text-xs text-slate-600 mt-1 leading-relaxed">${escapeHTML(doc.detail)}</p>
            </div>
          </div>
        `
        )
        .join("");
    }, undefined, "DocumentsRender");
  }

  /**
   * Renders native `<details>`/`<summary>` FAQ items (zero JS toggle listeners,
   * built-in keyboard accessibility and find-in-page auto-reveal).
   */
  renderFaqs() {
    this.errorHandler.safeExecute(() => {
      const faqContainer = this.errorHandler.safeGetById("faq-accordion");
      if (!faqContainer) return;

      const lang = this.store.getState().currentLang;
      const translatedFaqs = this.i18n.getTranslation("faqsList", lang);
      const faqsList =
        Array.isArray(translatedFaqs) && translatedFaqs.length
          ? translatedFaqs
          : (this.config.faqs || []);

      faqContainer.innerHTML = faqsList
        .map(
          (item, index) => `
          <details class="faq-item sanctuary-card rounded-2xl overflow-hidden" ${index === 0 ? "open" : ""}>
            <summary class="faq-summary w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-amber-50/35 transition cursor-pointer select-none">
              <span class="font-bold text-emerald-950 text-sm md:text-base">${escapeHTML(item.question)}</span>
              <svg class="faq-chevron w-5 h-5 text-emerald-800 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/>
              </svg>
            </summary>
            <div class="faq-answer px-6">
              <p class="text-xs md:text-sm text-slate-600 pb-5 pt-2 leading-relaxed border-t border-amber-200/30">${escapeHTML(item.answer)}</p>
            </div>
          </details>
        `
        )
        .join("");
    }, undefined, "FaqRender");
  }

  /**
   * Cleans up store subscriptions.
   */
  destroy() {
    this._unsubscribes.forEach((unsub) => unsub());
    this._unsubscribes = [];
  }
}
