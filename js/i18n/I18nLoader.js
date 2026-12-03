/**
 * @fileoverview Translation loader, dictionary registry, RTL detection,
 * package localization helper, and DOM translation applier.
 */

import { defaultErrorHandler, setSafeInlineMarkup } from "../core/ErrorHandler.js";
import { EN_PACKAGE_UI, EN_TRANSLATIONS } from "./en.js";
import { HI_PACKAGES, HI_PACKAGE_UI, HI_TRANSLATIONS } from "./hi.js";
import { UR_PACKAGES, UR_PACKAGE_UI, UR_TRANSLATIONS } from "./ur.js";

export const SUPPORTED_LANGUAGES = Object.freeze(["en", "hi", "ur"]);
export const DEFAULT_LANGUAGE = "en";
export const RTL_LANGUAGES = Object.freeze(["ur"]);

/**
 * Combined UI translation dictionaries keyed by language code.
 */
export const TRANSLATION_DICTIONARIES = Object.freeze({
  en: EN_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
  ur: UR_TRANSLATIONS
});

/**
 * Combined Umrah package card UI & localized package field dictionaries.
 */
export const PACKAGE_DICTIONARIES = Object.freeze({
  ui: Object.freeze({
    en: EN_PACKAGE_UI,
    hi: HI_PACKAGE_UI,
    ur: UR_PACKAGE_UI
  }),
  packages: Object.freeze({
    hi: HI_PACKAGES,
    ur: UR_PACKAGES
  })
});

/**
 * Traverses an object along a dot-delimited key path.
 * @param {Object} dict
 * @param {string} path
 * @returns {unknown}
 */
function lookupPath(dict, path) {
  if (!dict || typeof path !== "string" || !path) return undefined;
  return path.split(".").reduce((acc, part) => {
    if (acc && typeof acc === "object" && part in acc) {
      return acc[part];
    }
    return undefined;
  }, dict);
}

/**
 * Centralized internationalization loader & localization helper.
 */
export class I18nLoader {
  /**
   * @param {{
   *   dictionaries?: Object,
   *   packageDictionaries?: Object,
   *   errorHandler?: import("../core/ErrorHandler.js").ErrorHandler
   * }} [options={}]
   */
  constructor(options = {}) {
    this.dictionaries = options.dictionaries || TRANSLATION_DICTIONARIES;
    this.packageDictionaries = options.packageDictionaries || PACKAGE_DICTIONARIES;
    this.errorHandler = options.errorHandler || defaultErrorHandler;
  }

  /**
   * Normalizes a requested language code to a supported code.
   * @param {string | null | undefined} lang
   * @returns {"en" | "hi" | "ur"}
   */
  normalizeLanguage(lang) {
    if (typeof lang === "string" && this.dictionaries[lang]) {
      return /** @type {"en" | "hi" | "ur"} */ (lang);
    }
    return DEFAULT_LANGUAGE;
  }

  /**
   * Returns whether a language uses right-to-left (RTL) directionality.
   * @param {string} lang
   * @returns {boolean}
   */
  isRTL(lang) {
    return RTL_LANGUAGES.includes(this.normalizeLanguage(lang));
  }

  /**
   * Safely looks up a translation key path with fallback to English.
   * @param {string} path
   * @param {string} [lang=DEFAULT_LANGUAGE]
   * @returns {any}
   */
  getTranslation(path, lang = DEFAULT_LANGUAGE) {
    const normalized = this.normalizeLanguage(lang);
    const primary = lookupPath(this.dictionaries[normalized], path);
    if (primary !== undefined && primary !== null && primary !== "") {
      return primary;
    }
    const fallback = lookupPath(this.dictionaries[DEFAULT_LANGUAGE], path);
    return fallback !== undefined && fallback !== null ? fallback : "";
  }

  /**
   * Returns localized UI labels for Umrah package cards.
   * @param {string} [lang=DEFAULT_LANGUAGE]
   * @returns {Record<string, string>}
   */
  getPackageUIStrings(lang = DEFAULT_LANGUAGE) {
    const normalized = this.normalizeLanguage(lang);
    return (
      this.packageDictionaries?.ui?.[normalized] ||
      this.packageDictionaries?.ui?.[DEFAULT_LANGUAGE] ||
      {}
    );
  }

  /**
   * Merges base package data with localized strings for the given language.
   * @param {Object} pkg
   * @param {string} [lang=DEFAULT_LANGUAGE]
   * @returns {Object}
   */
  getLocalizedPackage(pkg, lang = DEFAULT_LANGUAGE) {
    if (!pkg || typeof pkg !== "object") return {};
    const normalized = this.normalizeLanguage(lang);
    const loc = this.packageDictionaries?.packages?.[normalized]?.[pkg.id] || {};
    return {
      ...pkg,
      title: loc.title || pkg.title,
      subtitle: loc.subtitle || pkg.subtitle,
      badge: loc.badge || pkg.badge,
      duration: loc.duration || pkg.duration,
      nightsSplit: loc.nightsSplit || pkg.nightsSplit,
      makkahHotel: { ...(pkg.makkahHotel || {}), ...(loc.makkahHotel || {}) },
      madinahHotel: { ...(pkg.madinahHotel || {}), ...(loc.madinahHotel || {}) },
      flights: loc.flights || pkg.flights,
      meals: loc.meals || pkg.meals,
      highlights: Array.isArray(loc.highlights) ? loc.highlights : (pkg.highlights || [])
    };
  }

  /**
   * Applies document `lang` & `dir` attributes and updates all `[data-i18n]`
   * and `[data-i18n-placeholder]` DOM nodes safely without using `innerHTML`.
   * @param {string} lang
   * @returns {"en" | "hi" | "ur"}
   */
  applyDocumentLanguage(lang) {
    const normalized = this.normalizeLanguage(lang);

    this.errorHandler.safeExecute(() => {
      if (typeof document === "undefined") return;

      document.documentElement.lang = normalized;
      document.documentElement.dir = this.isRTL(normalized) ? "rtl" : "ltr";

      this.errorHandler.safeQuerySelectorAll("[data-i18n]").forEach((el) => {
        const key = el.getAttribute("data-i18n");
        const value = this.getTranslation(key, normalized);
        if (value !== undefined && value !== null && value !== "") {
          setSafeInlineMarkup(el, String(value));
        }
      });

      this.errorHandler.safeQuerySelectorAll("[data-i18n-placeholder]").forEach((el) => {
        const key = el.getAttribute("data-i18n-placeholder");
        const value = this.getTranslation(key, normalized);
        if (typeof value === "string" && value) {
          el.setAttribute("placeholder", value);
        }
      });
    }, undefined, "I18nApplyDocumentLanguage");

    return normalized;
  }

  /**
   * Exposes legacy global dictionary structures for 100% backward compatibility.
   * @returns {{ UMMAT_TRANSLATIONS: Object, UMMAT_PACKAGES_I18N: Object }}
   */
  getCompatibilityGlobals() {
    return {
      UMMAT_TRANSLATIONS: this.dictionaries,
      UMMAT_PACKAGES_I18N: this.packageDictionaries
    };
  }
}
