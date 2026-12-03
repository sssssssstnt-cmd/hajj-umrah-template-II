/**
 * @fileoverview PackageCards UI component rendering the Umrah package boarding-pass
 * cards with interactive Quad/Triple/Double sharing switchers and complementary
 * special services cards.
 */

import { APP_CONFIG, BUSINESS_RULES } from "../config/app.config.js";
import { defaultErrorHandler, escapeHTML } from "../core/ErrorHandler.js";
import {
  calculatePackageSharingRate,
  formatINR
} from "../services/estimator.service.js";
import {
  buildPackageWhatsAppURL,
  buildWhatsAppURL
} from "../services/whatsapp.service.js";

const SERVICE_ICONS = Object.freeze({
  kaaba: `<svg class="w-6 h-6 fill-current text-amber-300" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>`,
  family: `<svg class="w-6 h-6 fill-none stroke-current text-amber-300" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  globe: `<svg class="w-6 h-6 fill-none stroke-current text-amber-300" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c-2 3-5 5-5 8a5 5 0 0 0 10 0c0-3-3-5-5-8zM4 21h16M7 21v-7M17 21v-7M12 21v-5"/></svg>`
});

/**
 * Renders and manages Umrah package cards and special services.
 */
export class PackageCards {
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
    this._cardCleanups = [];
  }

  /**
   * Initializes subscriptions and renders initial packages and special services.
   */
  init() {
    this.errorHandler.safeExecute(() => {
      this._unsubscribes.push(
        this.store.subscribe(
          () => this.render(),
          ["currentLang", "packages", "packagesError"]
        ),
        this.store.subscribe(
          (state, prevState) => this._syncSharingChanges(state, prevState),
          ["sharingState"]
        )
      );

      this.render();
    }, undefined, "PackageCardsInit");
  }

  /**
   * Renders both Umrah package cards and complementary special services.
   */
  render() {
    this.renderUmrahPackages();
    this.renderSpecialServices();
  }

  /**
   * Renders the 4 interactive Umrah package cards into `#umrah-packages-grid`.
   */
  renderUmrahPackages() {
    this.errorHandler.safeExecute(() => {
      const grid = this.errorHandler.safeGetById("umrah-packages-grid");
      if (!grid) return;

      this._clearCardListeners();

      const state = this.store.getState();
      const lang = state.currentLang;
      const packages = Array.isArray(state.packages) && state.packages.length > 0
        ? state.packages
        : (this.config.umrahPackages || []);

      if (!packages.length) {
        grid.innerHTML = `
          <div class="col-span-full sanctuary-card rounded-3xl p-8 text-center text-sm text-slate-700" role="status">
            ${escapeHTML(state.packagesError || "Package catalog is temporarily unavailable.")} Please reach out on WhatsApp for live departure rates.
          </div>
        `;
        return;
      }

      const errorNoticeHtml = state.packagesError
        ? `
          <div class="col-span-full rounded-2xl bg-amber-50 border border-amber-300/70 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2" role="status">
            <span>Showing saved offline package rates (${escapeHTML(state.packagesError)}). Confirm live availability on WhatsApp.</span>
          </div>
        `
        : "";

      const ui = this.i18n.getPackageUIStrings(lang);
      const sharingState = state.sharingState || {};

      grid.innerHTML =
        errorNoticeHtml +
        packages
          .map((pkg) => {
          const activeSharing = sharingState[pkg.id] || BUSINESS_RULES.DEFAULT_SHARING_TYPE;
          const viewPkg = this.i18n.getLocalizedPackage(pkg, lang);
          const rate = calculatePackageSharingRate(
            pkg,
            activeSharing,
            this.config.sharingTypes
          );

          const badgeClass =
            pkg.badgeType === "gold"
              ? "bg-gold-gradient text-emerald-950 font-bold"
              : pkg.badgeType === "royal"
              ? "bg-amber-950 text-amber-200 border border-amber-400/50 font-semibold"
              : "bg-emerald-800 text-emerald-100 border border-emerald-600/50 font-semibold";

          const featuredBorder = pkg.featured ? "package-card-featured" : "";
          const descMap = {
            quad: ui.bedsQuad || "4 Beds / Room",
            triple: ui.bedsTriple || "3 Beds / Room",
            double: ui.bedsDouble || "2 Beds / Room"
          };
          const waUrl = buildPackageWhatsAppURL(
            viewPkg,
            rate.sharing,
            rate.effectivePrice,
            lang,
            this.config.agency
          );

          const pillClass = (key) =>
            activeSharing === key
              ? "sharing-pill active text-xs font-bold py-2 px-2 rounded-lg text-center cursor-pointer"
              : "sharing-pill text-xs font-bold py-2 px-2 rounded-lg text-slate-700 hover:text-emerald-950 text-center cursor-pointer";

          return `
        <article id="card-${escapeHTML(pkg.id)}" class="card-3d-tilt ${featuredBorder} bg-[#FFFDF9] rounded-[28px] overflow-hidden flex flex-col justify-between relative shadow-[0_12px_36px_-12px_rgba(6,46,34,0.07)] border border-amber-300/30">
          <div class="foil-sheen"></div>

          <!-- Boarding Pass Header: Flight & Destination Strip -->
          <div>
            <div class="boarding-pass-header bg-gradient-to-br from-[#062E22] via-[#094230] to-[#0B4F3A] text-white p-5 sm:p-6 lg:p-5 xl:p-6 relative" style="background-image: radial-gradient(ellipse at 50% -15%, rgba(212, 175, 55, 0.35) 0%, rgba(212, 175, 55, 0.08) 55%, transparent 75%), linear-gradient(135deg, #062E22 0%, #094230 55%, #0B4F3A 100%);">
              <div>
                <div class="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                  <span class="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${badgeClass} shadow-sm shrink-0">
                    <svg class="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                    <span>${escapeHTML(viewPkg.badge)}</span>
                  </span>
                  <span class="text-[10px] sm:text-[11px] font-bold bg-white/10 text-amber-200 px-2.5 py-1 rounded-full border border-amber-300/30 flex items-center gap-1 shrink-0 max-w-full">
                    <svg class="w-3.5 h-3.5 fill-none stroke-current shrink-0" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                    <span class="break-words">${escapeHTML(viewPkg.duration)}</span>
                  </span>
                </div>
                <h3 class="text-lg xl:text-xl font-bold font-serif-islamic text-white leading-snug">${escapeHTML(viewPkg.title)}</h3>
                <p class="text-xs text-emerald-100/90 mt-1.5 leading-relaxed">${escapeHTML(viewPkg.subtitle)}</p>
              </div>

              <div class="mt-4 pt-3.5 border-t border-white/10 flex items-center justify-between text-xs text-amber-200 font-semibold">
                <span class="flex items-center gap-1.5 min-w-0 pr-1">
                  <svg class="w-4 h-4 fill-none stroke-current shrink-0" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                  <span class="truncate">${escapeHTML(viewPkg.nightsSplit)}</span>
                </span>
                <span class="px-2 py-0.5 rounded bg-amber-400/15 text-amber-200 text-[10px] font-black uppercase tracking-wider border border-amber-300/30 shrink-0">${escapeHTML(ui.confirmed || "Confirmed")}</span>
              </div>
            </div>

            <!-- Boarding Pass Ticket Perforation Divider -->
            <div class="ticket-perforation"></div>

            <!-- Interactive Room Sharing Price Switcher -->
            <div class="p-6 sm:p-7 pb-5 bg-gradient-to-b from-[#F7F4EE]/75 to-[#FFFDF9] border-b border-amber-200/25">
              <div class="flex items-center justify-between mb-2.5">
                <span class="text-xs font-bold uppercase tracking-wider text-slate-700">${escapeHTML(ui.selectSharing || "Select Room Sharing:")}</span>
                <span id="sharing-desc-${escapeHTML(pkg.id)}" class="text-xs text-emerald-800 font-semibold">${escapeHTML(descMap[activeSharing] || descMap.quad)}</span>
              </div>
              <div class="grid grid-cols-3 gap-1.5 bg-[#F7F4EE] p-1 rounded-xl border border-amber-300/25" role="tablist">
                <button type="button" data-pkg-id="${escapeHTML(pkg.id)}" data-sharing="quad" role="tab" aria-selected="${activeSharing === "quad"}" class="${pillClass("quad")}">
                  ${escapeHTML(ui.quadTab || "Quad (4)")}
                </button>
                <button type="button" data-pkg-id="${escapeHTML(pkg.id)}" data-sharing="triple" role="tab" aria-selected="${activeSharing === "triple"}" class="${pillClass("triple")}">
                  ${escapeHTML(ui.tripleTab || "Triple (3)")}
                </button>
                <button type="button" data-pkg-id="${escapeHTML(pkg.id)}" data-sharing="double" role="tab" aria-selected="${activeSharing === "double"}" class="${pillClass("double")}">
                  ${escapeHTML(ui.doubleTab || "Double (2)")}
                </button>
              </div>

              <!-- Live Price Display -->
              <div class="mt-4 pt-3.5 border-t border-amber-300/20">
                <div class="flex items-center justify-between gap-2 mb-1">
                  <span class="text-[11px] font-bold text-slate-700 uppercase tracking-wide">${escapeHTML(ui.startingFrom || "Starting From (All-Inclusive)")}</span>
                  <span class="inline-block bg-emerald-100/80 text-emerald-900 text-[11px] font-bold px-2.5 py-0.5 rounded-md shrink-0">
                    ${escapeHTML(ui.perPerson || "Per Person")}
                  </span>
                </div>
                <div class="flex items-baseline justify-between gap-2 flex-wrap">
                  <div class="flex items-baseline gap-2">
                    <span id="price-${escapeHTML(pkg.id)}" class="text-2xl sm:text-3xl font-extrabold text-emerald-900 tracking-tight">${escapeHTML(formatINR(rate.effectivePrice))}</span>
                    <span id="orig-price-${escapeHTML(pkg.id)}" class="text-xs text-slate-500 line-through font-bold">${escapeHTML(formatINR(rate.effectiveOriginalPrice))}</span>
                  </div>
                  <span class="text-[11px] text-emerald-800 font-semibold">${escapeHTML(ui.bookAdvance || "Book w/ ₹20,000")}</span>
                </div>
              </div>
            </div>

            <!-- Hotel Distance From Haram Box -->
            <div class="px-6 sm:px-7 py-5 space-y-3 bg-[#FFFDF9]">
              <div class="p-3.5 rounded-2xl bg-[#F2FAF7]/80 border border-emerald-900/10">
                <div class="flex items-start gap-2.5">
                  <div class="w-7 h-7 rounded-lg bg-emerald-950 text-amber-300 flex items-center justify-center shrink-0 mt-0.5 shadow-sm border border-amber-300/35">
                    <svg class="w-4 h-4 fill-current text-amber-300" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
                  </div>
                  <div class="text-xs">
                    <div class="font-bold text-emerald-950 uppercase tracking-wide">${escapeHTML(ui.makkahHotel || "Makkah Hotel")} • <span class="text-amber-700">${escapeHTML(viewPkg.makkahHotel?.distance)}</span></div>
                    <div class="text-slate-700 font-medium mt-0.5">${escapeHTML(viewPkg.makkahHotel?.name)}</div>
                    <div class="text-emerald-700 text-[11px] mt-0.5 font-semibold">${escapeHTML(viewPkg.makkahHotel?.shuttle)}</div>
                  </div>
                </div>
              </div>

              <div class="p-3.5 rounded-2xl bg-[#F7F4EE]/90 border border-amber-300/25">
                <div class="flex items-start gap-2.5">
                  <div class="w-7 h-7 rounded-lg bg-emerald-900 text-amber-200 flex items-center justify-center shrink-0 mt-0.5 shadow-sm border border-emerald-600/30">
                    <svg class="w-4 h-4 fill-none stroke-current text-amber-300" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c-2 3-5 5-5 8a5 5 0 0 0 10 0c0-3-3-5-5-8zM4 21h16M7 21v-7M17 21v-7M12 21v-5"/></svg>
                  </div>
                  <div class="text-xs">
                    <div class="font-bold text-emerald-950 uppercase tracking-wide">${escapeHTML(ui.madinahHotel || "Madinah Hotel")} • <span class="text-emerald-800">${escapeHTML(viewPkg.madinahHotel?.distance)}</span></div>
                    <div class="text-slate-700 font-medium mt-0.5">${escapeHTML(viewPkg.madinahHotel?.name)}</div>
                    <div class="text-emerald-700 text-[11px] mt-0.5 font-semibold">${escapeHTML(viewPkg.madinahHotel?.shuttle)}</div>
                  </div>
                </div>
              </div>

              <!-- Quick Logistics Summary -->
              <div class="grid grid-cols-1 gap-2 pt-1 text-xs text-slate-700">
                <div class="flex items-center gap-2 p-2.5 rounded-xl bg-[#F7F4EE]/75 border border-amber-300/20">
                  <svg class="w-4 h-4 text-emerald-800 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>
                  <span class="text-emerald-950 font-bold shrink-0">${escapeHTML(ui.flightsLabel || "Flights:")}</span>
                  <span class="font-medium leading-snug break-words">${escapeHTML(viewPkg.flights)}</span>
                </div>
                <div class="flex items-center gap-2 p-2.5 rounded-xl bg-[#F7F4EE]/75 border border-amber-300/20">
                  <svg class="w-4 h-4 text-emerald-800 fill-none stroke-current shrink-0" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8h1a4 4 0 0 1 0 8h-1M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/></svg>
                  <span class="text-emerald-950 font-bold shrink-0">${escapeHTML(ui.mealsLabel || "Meals:")}</span>
                  <span class="font-medium leading-snug break-words">${escapeHTML(viewPkg.meals)}</span>
                </div>
              </div>

              <!-- Inclusions Checklist -->
              <div class="pt-3.5 border-t border-amber-200/25">
                <div class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">${escapeHTML(ui.inclusionsHeader || "Package Inclusions:")}</div>
                <ul class="space-y-1.5 text-xs text-slate-700">
                  ${(viewPkg.highlights || [])
                    .map(
                      (item) => `
                    <li class="flex items-start gap-2">
                      <svg class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.3" d="M5 13l4 4L19 7"/>
                      </svg>
                      <span>${escapeHTML(item)}</span>
                    </li>
                  `
                    )
                    .join("")}
                </ul>
              </div>
            </div>
          </div>

          <!-- Card Footer CTA Buttons -->
          <div class="p-6 sm:p-7 pt-3 bg-[#FFFDF9] border-t border-amber-200/20 flex flex-col gap-2.5">
            <a id="wa-btn-${escapeHTML(pkg.id)}" href="${escapeHTML(waUrl)}" target="_blank" rel="noopener noreferrer"
               class="w-full py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#1DA851] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition cursor-pointer">
              <svg class="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.274.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.1.824z"/></svg>
              <span>${escapeHTML(ui.btnEnquireWa || "Enquire on WhatsApp")}</span>
            </a>
            <button type="button" data-select-calc="${escapeHTML(pkg.id)}"
               class="w-full py-2.5 px-4 rounded-xl bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-900 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer">
              <span>${escapeHTML(ui.btnCalcTotal || "Calculate Family Total for This Package")}</span>
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </button>
          </div>
        </article>
      `;
        })
        .join("");

      this.errorHandler.safeQuerySelectorAll(".sharing-pill", grid).forEach((btn) => {
        const handler = () => {
          const pkgId = btn.getAttribute("data-pkg-id");
          const sharingKey = btn.getAttribute("data-sharing");
          this.store.setPackageSharing(pkgId, sharingKey);
        };
        btn.addEventListener("click", handler);
        this._cardCleanups.push(() => btn.removeEventListener("click", handler));
      });

      this.errorHandler.safeQuerySelectorAll("[data-select-calc]", grid).forEach((btn) => {
        const handler = () => {
          const pkgId = btn.getAttribute("data-select-calc");
          const currentSharing =
            this.store.getState().sharingState?.[pkgId] ||
            BUSINESS_RULES.DEFAULT_SHARING_TYPE;

          this.store.updateEstimatorInput({
            packageId: pkgId,
            sharingId: currentSharing
          });

          const calcSection = this.errorHandler.safeGetById("cost-estimator");
          calcSection?.scrollIntoView({ behavior: "smooth" });
        };
        btn.addEventListener("click", handler);
        this._cardCleanups.push(() => btn.removeEventListener("click", handler));
      });
    }, undefined, "PackageCardsRender");
  }

  /**
   * Updates changed package cards when `sharingState` mutates in AppStore.
   * @private
   * @param {Object} nextState
   * @param {Object} prevState
   */
  _syncSharingChanges(nextState, prevState) {
    const nextSharing = nextState.sharingState || {};
    const prevSharing = prevState.sharingState || {};
    Object.keys(nextSharing).forEach((pkgId) => {
      if (nextSharing[pkgId] !== prevSharing[pkgId]) {
        this.updatePackageCardSharing(pkgId, nextSharing[pkgId]);
      }
    });
  }

  /**
   * Updates DOM price, active pill, description, and WhatsApp link for a single card.
   * @param {string} pkgId
   * @param {string} sharingKey
   */
  updatePackageCardSharing(pkgId, sharingKey) {
    this.errorHandler.safeExecute(() => {
      const state = this.store.getState();
      const packages = state.packages?.length
        ? state.packages
        : (this.config.umrahPackages || []);
      const pkg = packages.find((p) => p.id === pkgId);
      const sharing = this.config.sharingTypes?.[sharingKey];
      if (!pkg || !sharing) return;

      const card = this.errorHandler.safeGetById(`card-${pkgId}`);
      if (!card) return;

      this.errorHandler.safeQuerySelectorAll(".sharing-pill", card).forEach((pill) => {
        if (pill.getAttribute("data-sharing") === sharingKey) {
          pill.classList.add("active");
          pill.classList.remove("text-slate-700", "text-slate-600", "hover:text-emerald-950");
          pill.setAttribute("aria-selected", "true");
        } else {
          pill.classList.remove("active");
          pill.classList.add("text-slate-700", "hover:text-emerald-950");
          pill.setAttribute("aria-selected", "false");
        }
      });

      const rate = calculatePackageSharingRate(
        pkg,
        sharingKey,
        this.config.sharingTypes
      );

      const priceEl = this.errorHandler.safeGetById(`price-${pkgId}`);
      const origPriceEl = this.errorHandler.safeGetById(`orig-price-${pkgId}`);
      const descEl = this.errorHandler.safeGetById(`sharing-desc-${pkgId}`);
      const waBtn = this.errorHandler.safeGetById(`wa-btn-${pkgId}`);

      if (priceEl) {
        priceEl.textContent = formatINR(rate.effectivePrice);
        priceEl.classList.remove("price-animate");
        void priceEl.offsetWidth;
        priceEl.classList.add("price-animate");
      }

      if (origPriceEl) {
        origPriceEl.textContent = formatINR(rate.effectiveOriginalPrice);
      }

      if (descEl) {
        const ui = this.i18n.getPackageUIStrings(state.currentLang);
        const descMap = {
          quad: ui.bedsQuad || "4 Beds / Room",
          triple: ui.bedsTriple || "3 Beds / Room",
          double: ui.bedsDouble || "2 Beds / Room"
        };
        descEl.textContent = descMap[sharingKey] || "";
      }

      if (waBtn) {
        const viewPkg = this.i18n.getLocalizedPackage(pkg, state.currentLang);
        waBtn.setAttribute(
          "href",
          buildPackageWhatsAppURL(
            viewPkg,
            rate.sharing,
            rate.effectivePrice,
            state.currentLang,
            this.config.agency
          )
        );
      }
    }, undefined, "PackageCardsUpdateSharing");
  }

  /**
   * Renders complementary Hajj & Custom Family / Ziyarat services cards.
   */
  renderSpecialServices() {
    this.errorHandler.safeExecute(() => {
      const container = this.errorHandler.safeGetById("special-services-grid");
      if (!container) return;

      const lang = this.store.getState().currentLang;
      const translatedList = this.i18n.getTranslation("specialServicesList", lang);
      const srvList =
        Array.isArray(translatedList) && translatedList.length
          ? translatedList
          : (this.config.specialServices || []);
      const btnEnquireText =
        this.i18n.getTranslation("specialServices.btnEnquire", lang) || "Enquire Now";

      container.innerHTML = srvList
        .map((srv) => {
          const defaultPrompt =
            this.config.specialServices?.find((s) => s.id === srv.id)
              ?.whatsappPrompt || srv.title;
          const waUrl = buildWhatsAppURL(
            srv.whatsappPrompt || defaultPrompt,
            this.config.agency?.whatsappNumber
          );

          return `
        <div class="sanctuary-card rounded-3xl p-7 flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between gap-2 mb-4">
              <span class="w-12 h-12 rounded-2xl bg-emerald-900 flex items-center justify-center shadow-sm border border-amber-300/30">
                ${SERVICE_ICONS[srv.icon] || SERVICE_ICONS.kaaba}
              </span>
              <span class="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-100/80 text-amber-900 border border-amber-300/35">
                ${escapeHTML(srv.tag)}
              </span>
            </div>
            <h3 class="text-xl font-bold font-serif-islamic text-emerald-950">${escapeHTML(srv.title)}</h3>
            <p class="text-sm text-slate-600 mt-2 leading-relaxed">${escapeHTML(srv.description)}</p>

            <ul class="mt-4 pt-4 border-t border-amber-200/30 space-y-2 text-xs text-slate-700">
              ${(srv.features || [])
                .map(
                  (f) => `
                <li class="flex items-start gap-2">
                  <svg class="w-3.5 h-3.5 text-amber-600 fill-current shrink-0 mt-0.5" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.4 7.2h7.6l-6 4.8 2.4 7.2-6.4-4.8-6.4 4.8 2.4-7.2-6-4.8h7.6z"/></svg>
                  <span>${escapeHTML(f)}</span>
                </li>
              `
                )
                .join("")}
            </ul>
          </div>

          <div class="mt-6 pt-4 border-t border-amber-200/30 flex items-center justify-between gap-3">
            <span class="text-xs font-semibold text-emerald-800">${escapeHTML(srv.startingHint)}</span>
            <a href="${escapeHTML(waUrl)}" target="_blank" rel="noopener noreferrer"
               class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-amber-300 font-bold text-xs transition shrink-0">
              <span>${escapeHTML(btnEnquireText)}</span>
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
            </a>
          </div>
        </div>
      `;
        })
        .join("");
    }, undefined, "SpecialServicesRender");
  }

  /** @private */
  _clearCardListeners() {
    this._cardCleanups.forEach((cleanup) => cleanup());
    this._cardCleanups = [];
  }

  /**
   * Unbinds listeners and subscriptions cleanly.
   */
  destroy() {
    this._clearCardListeners();
    this._unsubscribes.forEach((unsub) => unsub());
    this._unsubscribes = [];
  }
}
