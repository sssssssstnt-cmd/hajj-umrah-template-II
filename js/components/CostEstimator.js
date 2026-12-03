/**
 * @fileoverview CostEstimator UI component managing interactive Umrah package
 * quote controls, stepper bindings, and live summary rendering.
 * Pure cost calculation formulas live in `js/services/estimator.service.js`.
 */

import { APP_CONFIG, BUSINESS_RULES } from "../config/app.config.js";
import {
  defaultErrorHandler,
  escapeHTML,
  setSafeInlineMarkup
} from "../core/ErrorHandler.js";
import {
  calculateUmrahEstimate,
  formatINR
} from "../services/estimator.service.js";
import { clampInteger } from "../services/validation.service.js";
import { buildEstimatorQuoteURL } from "../services/whatsapp.service.js";

/**
 * Interactive Umrah Cost Estimator UI component.
 */
export class CostEstimator {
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
    this._cleanups = [];
    this._unsubscribes = [];
    this._els = {};
  }

  /**
   * Resolves a control element from cache or document lookup.
   * @private
   * @param {string} id
   * @returns {HTMLElement | null}
   */
  _getEl(id) {
    if (this._els[id]) return this._els[id];
    const el = this.errorHandler.safeGetById(id);
    if (el) this._els[id] = el;
    return el;
  }

  /**
   * Binds form controls, steppers, and store subscriptions.
   */
  init() {
    this.errorHandler.safeExecute(() => {
      const pkgSelect = this._getEl("calc-package");
      const sharingSelect = this._getEl("calc-sharing");
      const citySelect = this._getEl("calc-city");
      const monthSelect = this._getEl("calc-month");
      const adultsInput = this._getEl("calc-adults");
      const childrenInput = this._getEl("calc-children");
      const infantsInput = this._getEl("calc-infants");

      if (!pkgSelect || !sharingSelect || !citySelect || !monthSelect) return;

      const initialPatch = this.populateDropdowns();
      if (initialPatch) {
        this.store.updateEstimatorInput(initialPatch);
      }
      this._syncControlsFromState(this.store.getState().estimatorInput);

      const syncFromInputs = () => {
        this.store.updateEstimatorInput({
          packageId: pkgSelect.value,
          sharingId: sharingSelect.value,
          cityId: citySelect.value,
          month: monthSelect.value,
          adults: clampInteger(
            adultsInput?.value,
            BUSINESS_RULES.MIN_ADULTS,
            BUSINESS_RULES.MAX_ADULTS,
            BUSINESS_RULES.DEFAULT_ADULTS
          ),
          children: clampInteger(
            childrenInput?.value,
            BUSINESS_RULES.MIN_CHILDREN,
            BUSINESS_RULES.MAX_CHILDREN,
            BUSINESS_RULES.DEFAULT_CHILDREN
          ),
          infants: clampInteger(
            infantsInput?.value,
            BUSINESS_RULES.MIN_INFANTS,
            BUSINESS_RULES.MAX_INFANTS,
            BUSINESS_RULES.DEFAULT_INFANTS
          )
        });
      };

      [
        pkgSelect,
        sharingSelect,
        citySelect,
        monthSelect,
        adultsInput,
        childrenInput,
        infantsInput
      ].forEach((el) => {
        if (!el) return;
        el.addEventListener("change", syncFromInputs);
        el.addEventListener("input", syncFromInputs);
        this._cleanups.push(() => {
          el.removeEventListener("change", syncFromInputs);
          el.removeEventListener("input", syncFromInputs);
        });
      });

      this.errorHandler
        .safeQuerySelectorAll("[data-stepper-target]")
        .forEach((btn) => {
          const handler = () => {
            const targetId = btn.getAttribute("data-stepper-target");
            const delta = Number.parseInt(
              btn.getAttribute("data-stepper-delta") || "0",
              10
            ) || 0;
            const input = this._getEl(targetId);
            if (!input) return;

            const min = Number.parseInt(input.getAttribute("min") || "0", 10) || 0;
            const max = Number.parseInt(input.getAttribute("max") || "30", 10) || 30;
            const currentVal = Number.parseInt(input.value || "0", 10) || 0;
            const nextVal = clampInteger(currentVal + delta, min, max, min);
            input.value = String(nextVal);
            syncFromInputs();
          };
          btn.addEventListener("click", handler);
          this._cleanups.push(() => btn.removeEventListener("click", handler));
        });

      this._unsubscribes.push(
        this.store.subscribe(
          (state) => {
            const patch = this.populateDropdowns();
            if (patch) {
              this.store.updateEstimatorInput(patch);
              return;
            }
            this._syncControlsFromState(state.estimatorInput);
            this.render();
          },
          ["currentLang", "packages"]
        ),
        this.store.subscribe(
          (state) => {
            this._syncControlsFromState(state.estimatorInput);
            this.render();
          },
          ["estimatorInput"]
        )
      );

      this.render();
    }, undefined, "CostEstimatorInit");
  }

  /**
   * Populates localized dropdowns for package, room sharing, departure city, and batch month.
   * Returns a partial `estimatorInput` patch if selected options had to be normalized/translated.
   * @returns {Object | null}
   */
  populateDropdowns() {
    return this.errorHandler.safeExecute(() => {
      const pkgSelect = this._getEl("calc-package");
      const sharingSelect = this._getEl("calc-sharing");
      const citySelect = this._getEl("calc-city");
      const monthSelect = this._getEl("calc-month");

      if (!pkgSelect || !sharingSelect || !citySelect || !monthSelect) return null;

      const state = this.store.getState();
      const lang = state.currentLang;
      const packages = state.packages?.length
        ? state.packages
        : (this.config.umrahPackages || []);
      const sharingTypes = this.config.sharingTypes || {};
      const departureCities = this.config.departureCities || [];

      const rawPkg = pkgSelect.value || state.estimatorInput?.packageId;
      const savedPkg = packages.some((p) => p.id === rawPkg)
        ? rawPkg
        : (packages[0]?.id || "");

      const rawSharing = sharingSelect.value || state.estimatorInput?.sharingId;
      const savedSharing = sharingTypes[rawSharing]
        ? rawSharing
        : (sharingTypes[BUSINESS_RULES.DEFAULT_SHARING_TYPE]
          ? BUSINESS_RULES.DEFAULT_SHARING_TYPE
          : Object.keys(sharingTypes)[0] || "");

      const rawCity = citySelect.value || state.estimatorInput?.cityId;
      const savedCity = departureCities.some((c) => c.id === rawCity)
        ? rawCity
        : (departureCities[0]?.id || "");

      const savedMonthIdx = monthSelect.selectedIndex >= 0 ? monthSelect.selectedIndex : 0;

      const estOpts = this.i18n.getTranslation("estimatorOptions", lang) || {};
      const sharingLabels = estOpts.sharing || {};
      const cityLabels = estOpts.cities || {};
      const monthsList = Array.isArray(estOpts.months) && estOpts.months.length
        ? estOpts.months
        : (this.config.departureMonths || []);
      const est = this.i18n.getTranslation("estimator", lang) || {};
      const fromWord = est.fromPrefix || "From";

      pkgSelect.innerHTML = packages
        .map((pkg) => {
          const viewPkg = this.i18n.getLocalizedPackage(pkg, lang);
          return `<option value="${escapeHTML(pkg.id)}">${escapeHTML(viewPkg.title)} (${escapeHTML(fromWord)} ${escapeHTML(formatINR(pkg.basePriceQuad))})</option>`;
        })
        .join("");
      if (savedPkg) pkgSelect.value = savedPkg;

      sharingSelect.innerHTML = Object.values(sharingTypes)
        .map((sh) => {
          const label = sharingLabels[sh.id] || sh.label;
          const addonTxt =
            sh.priceAddon > 0
              ? `(+${formatINR(sh.priceAddon)}${est.perPersonSuffix || "/person"})`
              : (est.baseRate || "(Base Rate)");
          return `<option value="${escapeHTML(sh.id)}">${escapeHTML(label)} ${escapeHTML(addonTxt)}</option>`;
        })
        .join("");
      if (savedSharing) sharingSelect.value = savedSharing;

      citySelect.innerHTML = departureCities
        .map((city) => {
          const fallbackLabel = `${city.name} — ${city.airline}${
            city.addon > 0 ? " (+" + formatINR(city.addon) + ")" : ""
          }`;
          const label = cityLabels[city.id] || fallbackLabel;
          return `<option value="${escapeHTML(city.id)}">${escapeHTML(label)}</option>`;
        })
        .join("");
      if (savedCity) citySelect.value = savedCity;

      monthSelect.innerHTML = monthsList
        .map((m) => `<option value="${escapeHTML(m)}">${escapeHTML(m)}</option>`)
        .join("");

      const patch = {};
      if (savedPkg && state.estimatorInput?.packageId !== savedPkg) {
        patch.packageId = savedPkg;
      }
      if (savedSharing && state.estimatorInput?.sharingId !== savedSharing) {
        patch.sharingId = savedSharing;
      }
      if (savedCity && state.estimatorInput?.cityId !== savedCity) {
        patch.cityId = savedCity;
      }

      if (monthSelect.options.length > 0) {
        const idx = savedMonthIdx >= 0 && savedMonthIdx < monthSelect.options.length
          ? savedMonthIdx
          : 0;
        monthSelect.selectedIndex = idx;
        if (state.estimatorInput?.month !== monthSelect.value) {
          patch.month = monthSelect.value;
        }
      }

      return Object.keys(patch).length > 0 ? patch : null;
    }, null, "CostEstimatorPopulate");
  }

  /**
   * Keeps DOM controls synchronized with store state (e.g. when selected from PackageCards).
   * @private
   * @param {Object} estimatorInput
   */
  _syncControlsFromState(estimatorInput) {
    if (!estimatorInput) return;
    const pkgSelect = this._getEl("calc-package");
    const sharingSelect = this._getEl("calc-sharing");
    const citySelect = this._getEl("calc-city");
    const monthSelect = this._getEl("calc-month");
    const adultsInput = this._getEl("calc-adults");
    const childrenInput = this._getEl("calc-children");
    const infantsInput = this._getEl("calc-infants");

    if (
      pkgSelect &&
      estimatorInput.packageId &&
      pkgSelect.value !== estimatorInput.packageId &&
      Array.from(pkgSelect.options).some((o) => o.value === estimatorInput.packageId)
    ) {
      pkgSelect.value = estimatorInput.packageId;
    }
    if (
      sharingSelect &&
      estimatorInput.sharingId &&
      sharingSelect.value !== estimatorInput.sharingId &&
      Array.from(sharingSelect.options).some((o) => o.value === estimatorInput.sharingId)
    ) {
      sharingSelect.value = estimatorInput.sharingId;
    }
    if (
      citySelect &&
      estimatorInput.cityId &&
      citySelect.value !== estimatorInput.cityId &&
      Array.from(citySelect.options).some((o) => o.value === estimatorInput.cityId)
    ) {
      citySelect.value = estimatorInput.cityId;
    }
    if (
      monthSelect &&
      estimatorInput.month &&
      Array.from(monthSelect.options).some((o) => o.value === estimatorInput.month)
    ) {
      monthSelect.value = estimatorInput.month;
    }
    if (adultsInput && estimatorInput.adults !== undefined) {
      adultsInput.value = String(estimatorInput.adults);
    }
    if (childrenInput && estimatorInput.children !== undefined) {
      childrenInput.value = String(estimatorInput.children);
    }
    if (infantsInput && estimatorInput.infants !== undefined) {
      infantsInput.value = String(estimatorInput.infants);
    }
  }

  /**
   * Computes estimate via `EstimatorService` and renders the itemized DOM summary.
   */
  render() {
    this.errorHandler.safeExecute(() => {
      const state = this.store.getState();
      const lang = state.currentLang;
      const packages = state.packages?.length
        ? state.packages
        : (this.config.umrahPackages || []);
      const monthSelect = this._getEl("calc-month");

      const estimate = calculateUmrahEstimate(
        {
          ...state.estimatorInput,
          month: monthSelect?.value || state.estimatorInput?.month
        },
        {
          ...this.config,
          umrahPackages: packages
        }
      );

      const setText = (id, txt) => {
        const el = this._getEl(id);
        if (el) el.textContent = txt;
      };

      const est = this.i18n.getTranslation("estimator", lang) || {};
      const estOpts = this.i18n.getTranslation("estimatorOptions", lang) || {};
      const viewPkg = this.i18n.getLocalizedPackage(estimate.pkg, lang);
      const locSharingLabel =
        estOpts.sharing?.[estimate.sharing.id] || estimate.sharing.label;
      const locCityLabel =
        estOpts.cities?.[estimate.city.id] ||
        `${estimate.city.name} (${estimate.city.airline})`;

      setText("est-pkg-name", viewPkg.title || estimate.pkg.title);
      setText(
        "est-pkg-duration",
        `${viewPkg.duration || estimate.pkg.duration} • ${locSharingLabel}`
      );
      setText("est-city-name", locCityLabel);

      const { adults, children, infants, totalPilgrims } = estimate.counts;
      const { perAdultRate, perChildRate, perInfantRate } = estimate.rates;
      const { adultsTotal, childrenTotal, infantsTotal, grandTotal, advanceAmount } =
        estimate.totals;

      const adultWord =
        adults > 1 ? (est.adultPlural || "Adults") : (est.adult || "Adult");
      setText("est-adult-line", `${adults} ${adultWord} × ${formatINR(perAdultRate)}`);
      setText("est-adult-total", formatINR(adultsTotal));

      const childRow = this._getEl("est-child-row");
      if (childRow) {
        if (children > 0) {
          childRow.classList.remove("hidden");
          const childWord =
            children > 1 ? (est.childPlural || "Children") : (est.child || "Child");
          setText(
            "est-child-line",
            `${children} ${childWord} (2–11 yrs) × ${formatINR(perChildRate)}`
          );
          setText("est-child-total", formatINR(childrenTotal));
        } else {
          childRow.classList.add("hidden");
        }
      }

      const infantRow = this._getEl("est-infant-row");
      if (infantRow) {
        if (infants > 0) {
          infantRow.classList.remove("hidden");
          const infantWord =
            infants > 1 ? (est.infantPlural || "Infants") : (est.infant || "Infant");
          setText(
            "est-infant-line",
            `${infants} ${infantWord} (<2 yrs) × ${formatINR(perInfantRate)}`
          );
          setText("est-infant-total", formatINR(infantsTotal));
        } else {
          infantRow.classList.add("hidden");
        }
      }

      setText("est-grand-total", formatINR(grandTotal));
      setText("est-booking-advance", formatINR(advanceAmount));
      const pilgrimWord =
        totalPilgrims > 1
          ? (est.pilgrimPlural || "Pilgrims")
          : (est.pilgrim || "Pilgrim");
      setText("est-pilgrim-count", `${totalPilgrims} ${pilgrimWord}`);

      const groupHint = this._getEl("est-group-discount-badge");
      const groupHintText = this._getEl("est-group-discount-text");
      if (groupHint) {
        if (estimate.groupDiscountEligible) {
          groupHint.classList.remove("hidden");
          if (est.groupDiscountText) {
            setSafeInlineMarkup(groupHintText || groupHint, est.groupDiscountText);
          }
        } else {
          groupHint.classList.add("hidden");
        }
      }

      const waQuoteBtn = this._getEl("est-whatsapp-btn");
      if (waQuoteBtn) {
        const waUrl = buildEstimatorQuoteURL(
          {
            ...estimate,
            pkg: viewPkg
          },
          lang,
          this.config.agency
        );
        waQuoteBtn.setAttribute("href", waUrl);
      }
    }, undefined, "CostEstimatorRender");
  }

  /**
   * Unbinds listeners and subscriptions cleanly.
   */
  destroy() {
    this._cleanups.forEach((cleanup) => cleanup());
    this._cleanups = [];
    this._unsubscribes.forEach((unsub) => unsub());
    this._unsubscribes = [];
    this._els = {};
  }
}
