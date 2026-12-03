/**
 * @fileoverview Navbar UI component handling language selection, sacred journey
 * mode switching (Umrah vs Hajj 2027), mobile drawer toggle, and agency metadata hydration.
 */

import { APP_CONFIG } from "../config/app.config.js";
import { defaultErrorHandler, escapeHTML } from "../core/ErrorHandler.js";
import { buildGeneralInquiryURL } from "../services/whatsapp.service.js";

/**
 * Updates a phone link element safely without erasing child icons or localized labels.
 * @param {Element} el
 * @param {string} displayPhone
 */
function updatePhoneElement(el, displayPhone) {
  if (!el || !displayPhone) return;
  if (el.tagName === "A") {
    el.setAttribute("href", `tel:${displayPhone.replace(/\s+/g, "")}`);
  }
  if (el.children.length === 0) {
    el.textContent = displayPhone;
    return;
  }
  const lastChild = el.lastElementChild;
  if (
    lastChild &&
    lastChild.children.length === 0 &&
    !lastChild.hasAttribute("data-i18n") &&
    /\d{5}/.test(lastChild.textContent || "")
  ) {
    lastChild.textContent = displayPhone;
  }
}

/**
 * Restarts the generative transition animation on a DOM section safely.
 * @param {HTMLElement | null} el
 */
function triggerViewTransition(el) {
  if (!el) return;
  el.classList.remove("journey-view-transition");
  void el.offsetWidth;
  el.classList.add("journey-view-transition");
}

/**
 * Navigation, language, journey mode, and agency header/footer hydration component.
 */
export class Navbar {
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
  }

  /**
   * Binds DOM event listeners, subscribes to store updates, and renders initial state.
   */
  init() {
    this.errorHandler.safeExecute(() => {
      this._bindLanguageButtons();
      this._bindJourneyButtons();
      this._bindJourneyAnchorLinks();
      this._bindMobileMenu();
      this._bindFloatingPillClearance();

      this._unsubscribes.push(
        this.store.subscribe(
          (state) => this.renderLanguage(state.currentLang),
          ["currentLang"]
        ),
        this.store.subscribe(
          (state) => this.renderJourneyMode(state.journeyMode, false),
          ["journeyMode"]
        )
      );

      const initialState = this.store.getState();
      this.renderJourneyMode(initialState.journeyMode, false);
      this.renderLanguage(initialState.currentLang);
    }, undefined, "NavbarInit");
  }

  /**
   * Renders active language across document attributes, buttons, metadata, and stats strip.
   * @param {string} lang
   */
  renderLanguage(lang) {
    this.errorHandler.safeExecute(() => {
      const normalized = this.i18n.applyDocumentLanguage(lang);

      this.errorHandler.safeQuerySelectorAll("[data-lang-btn]").forEach((btn) => {
        if (btn.getAttribute("data-lang-btn") === normalized) {
          btn.classList.add("active");
          btn.setAttribute("aria-pressed", "true");
        } else {
          btn.classList.remove("active");
          btn.setAttribute("aria-pressed", "false");
        }
      });

      this.hydrateAgencyMetadata(normalized);
    }, undefined, "NavbarRenderLanguage");
  }

  /**
   * Hydrates phone numbers, email, address, WhatsApp quick links, and stats strip.
   * @param {string} lang
   */
  hydrateAgencyMetadata(lang) {
    const agency = this.config.agency || {};

    this.errorHandler.safeQuerySelectorAll("[data-agency-phone-primary]").forEach((el) => {
      updatePhoneElement(el, agency.displayPhonePrimary);
    });

    this.errorHandler.safeQuerySelectorAll("[data-agency-phone-secondary]").forEach((el) => {
      updatePhoneElement(el, agency.displayPhoneSecondary);
    });

    this.errorHandler.safeQuerySelectorAll("[data-agency-email]").forEach((el) => {
      el.textContent = agency.email || "";
      if (el.tagName === "A") {
        el.setAttribute("href", `mailto:${agency.email || ""}`);
      }
    });

    this.errorHandler.safeQuerySelectorAll("[data-agency-address]").forEach((el) => {
      el.textContent = agency.address || "";
    });

    this.errorHandler.safeQuerySelectorAll("[data-agency-hours]").forEach((el) => {
      el.textContent = agency.workingHours || "";
    });

    this.errorHandler.safeQuerySelectorAll("[data-agency-branches]").forEach((el) => {
      if (el.hasAttribute("data-i18n")) {
        const translated = this.i18n.getTranslation(el.getAttribute("data-i18n"), lang);
        if (translated) {
          el.textContent = translated;
          return;
        }
      }
      el.textContent = agency.branchCities || "";
    });

    const generalWaUrl = buildGeneralInquiryURL(lang, agency);
    this.errorHandler.safeQuerySelectorAll("[data-whatsapp-general]").forEach((el) => {
      el.setAttribute("href", generalWaUrl);
    });

    const statsContainer = this.errorHandler.safeGetById("agency-stats-grid");
    if (statsContainer) {
      const statsDict = this.i18n.getTranslation("stats", lang) || {};
      const statsList = [
        {
          value: statsDict.thousandsVal || "Thousands",
          label: statsDict.thousandsLabel || "Of Pilgrims Served with Trust"
        },
        {
          value: statsDict.minaVal || "Zone 2",
          label: statsDict.minaLabel || "Category B Mina Luxury Tents"
        },
        {
          value: statsDict.hiltonVal || "Hilton",
          label: statsDict.hiltonLabel || "Makkah Sharif Tower Hotel"
        },
        {
          value: statsDict.saudiVal || "Saudi Airlines",
          label: statsDict.saudiLabel || "Direct Flights Included"
        }
      ];

      statsContainer.innerHTML = statsList
        .map(
          (st) => `
          <div class="sanctuary-card text-center px-4 py-4 rounded-2xl">
            <div class="text-2xl md:text-3xl font-extrabold text-emerald-950 font-serif-islamic">${escapeHTML(st.value)}</div>
            <div class="text-xs md:text-sm text-slate-700 mt-1 font-bold">${escapeHTML(st.label)}</div>
          </div>
        `
        )
        .join("");
    }
  }

  /**
   * Switches hero & page sections cleanly between Umrah and Hajj 2027 modes.
   * @param {"umrah" | "hajj"} mode
   * @param {boolean} [scrollToContent=false]
   * @param {string} [scrollTargetId]
   */
  renderJourneyMode(mode, scrollToContent = false, scrollTargetId) {
    this.errorHandler.safeExecute(() => {
      const normalized = mode === "hajj" ? "hajj" : "umrah";
      const isHajj = normalized === "hajj";

      this.errorHandler.safeQuerySelectorAll("[data-journey-btn]").forEach((btn) => {
        if (btn.getAttribute("data-journey-btn") === normalized) {
          btn.classList.add("active");
          btn.classList.remove("text-emerald-200");
        } else {
          btn.classList.remove("active");
          btn.classList.add("text-emerald-200");
        }
      });

      const heroUmrah = this.errorHandler.safeGetById("hero-content-umrah");
      const heroHajj = this.errorHandler.safeGetById("hero-content-hajj");
      if (heroUmrah && heroHajj) {
        if (isHajj) {
          heroUmrah.classList.add("hidden");
          heroHajj.classList.remove("hidden");
          triggerViewTransition(heroHajj);
        } else {
          heroUmrah.classList.remove("hidden");
          triggerViewTransition(heroUmrah);
          heroHajj.classList.add("hidden");
        }
      }

      const umrahSec = this.errorHandler.safeGetById("umrah-packages");
      const calcSec = this.errorHandler.safeGetById("cost-estimator");
      const hajjSec = this.errorHandler.safeGetById("hajj-2027-section");
      const hajjInvite = this.errorHandler.safeGetById("hajj-switcher-invite");
      const umrahInvite = this.errorHandler.safeGetById("umrah-switcher-invite");

      if (isHajj) {
        if (hajjSec) {
          hajjSec.classList.remove("hidden");
          triggerViewTransition(hajjSec);
        }
        if (umrahInvite) {
          umrahInvite.classList.remove("hidden");
          umrahInvite.classList.add("journey-view-transition");
        }
        if (umrahSec) umrahSec.classList.add("hidden");
        if (calcSec) calcSec.classList.add("hidden");
        if (hajjInvite) hajjInvite.classList.add("hidden");

        if (scrollToContent && hajjSec) {
          hajjSec.scrollIntoView({ behavior: "smooth" });
        }
      } else {
        if (umrahSec) {
          umrahSec.classList.remove("hidden");
          triggerViewTransition(umrahSec);
        }
        if (calcSec) {
          calcSec.classList.remove("hidden");
          calcSec.classList.add("journey-view-transition");
        }
        if (hajjInvite) {
          hajjInvite.classList.remove("hidden");
          hajjInvite.classList.add("journey-view-transition");
        }
        if (hajjSec) hajjSec.classList.add("hidden");
        if (umrahInvite) umrahInvite.classList.add("hidden");

        if (scrollToContent) {
          const targetEl = scrollTargetId
            ? this.errorHandler.safeGetById(scrollTargetId)
            : umrahSec;
          targetEl?.scrollIntoView({ behavior: "smooth" });
        }
      }
    }, undefined, "NavbarRenderJourney");
  }

  /**
   * @private
   */
  _bindLanguageButtons() {
    this.errorHandler.safeQuerySelectorAll("[data-lang-btn]").forEach((btn) => {
      const handler = () => {
        const lang = btn.getAttribute("data-lang-btn");
        this.store.setLanguage(lang);
      };
      btn.addEventListener("click", handler);
      this._cleanups.push(() => btn.removeEventListener("click", handler));
    });
  }

  /**
   * @private
   */
  _bindJourneyButtons() {
    this.errorHandler.safeQuerySelectorAll("[data-journey-btn]").forEach((btn) => {
      const handler = () => {
        const mode = btn.getAttribute("data-journey-btn");
        this.store.setJourneyMode(mode);
      };
      btn.addEventListener("click", handler);
      this._cleanups.push(() => btn.removeEventListener("click", handler));
    });
  }

  /**
   * @private
   */
  _bindJourneyAnchorLinks() {
    const scrollToTarget = (targetId, hash) => {
      const targetEl = this.errorHandler.safeGetById(targetId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth" });
      }
      try {
        if (typeof history !== "undefined" && typeof history.replaceState === "function") {
          history.replaceState(null, "", hash);
        }
      } catch {
        // Ignore history restrictions
      }
    };

    this.errorHandler
      .safeQuerySelectorAll('a[href="#hajj-2027-section"]')
      .forEach((link) => {
        const handler = (event) => {
          event.preventDefault();
          if (this.store.getState().journeyMode !== "hajj") {
            this.store.setJourneyMode("hajj");
          }
          scrollToTarget("hajj-2027-section", "#hajj-2027-section");
        };
        link.addEventListener("click", handler);
        this._cleanups.push(() => link.removeEventListener("click", handler));
      });

    this.errorHandler
      .safeQuerySelectorAll('a[href="#umrah-packages"], a[href="#cost-estimator"]')
      .forEach((link) => {
        const handler = (event) => {
          event.preventDefault();
          const href = link.getAttribute("href") || "#umrah-packages";
          const targetId = href.replace(/^#/, "");
          if (this.store.getState().journeyMode !== "umrah") {
            this.store.setJourneyMode("umrah");
          }
          scrollToTarget(targetId, href);
        };
        link.addEventListener("click", handler);
        this._cleanups.push(() => link.removeEventListener("click", handler));
      });
  }

  /**
   * @private
   */
  _bindMobileMenu() {
    const toggleBtn = this.errorHandler.safeGetById("mobile-menu-btn");
    const mobileMenu = this.errorHandler.safeGetById("mobile-menu-panel");
    if (!toggleBtn || !mobileMenu) return;

    const onToggle = () => {
      const isHidden = mobileMenu.classList.toggle("hidden");
      toggleBtn.setAttribute("aria-expanded", String(!isHidden));
    };
    toggleBtn.addEventListener("click", onToggle);
    this._cleanups.push(() => toggleBtn.removeEventListener("click", onToggle));

    this.errorHandler.safeQuerySelectorAll("a", mobileMenu).forEach((link) => {
      const onLinkClick = () => {
        mobileMenu.classList.add("hidden");
        toggleBtn.setAttribute("aria-expanded", "false");
      };
      link.addEventListener("click", onLinkClick);
      this._cleanups.push(() => link.removeEventListener("click", onLinkClick));
    });
  }

  /**
   * Automatically clears floating journey pill when scrolling into footer
   * to avoid blocking copyright or contact links.
   * @private
   */
  _bindFloatingPillClearance() {
    const pill = this.errorHandler.safeGetById("floating-journey-pill");
    const footer = this.errorHandler.safeGetById("footer");
    if (!pill || !footer) return;

    if (typeof window !== "undefined" && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          const isFooterVisible = entries.some((entry) => entry.isIntersecting);
          if (isFooterVisible) {
            pill.classList.add("floating-pill-hidden");
          } else {
            pill.classList.remove("floating-pill-hidden");
          }
        },
        { threshold: 0.05, rootMargin: "0px 0px 60px 0px" }
      );

      observer.observe(footer);
      this._cleanups.push(() => observer.disconnect());
    } else if (typeof window !== "undefined") {
      const onScroll = () => {
        const scrollBottom = (window.scrollY || window.pageYOffset) + window.innerHeight;
        const docHeight = document.documentElement.scrollHeight;
        if (docHeight - scrollBottom < 260) {
          pill.classList.add("floating-pill-hidden");
        } else {
          pill.classList.remove("floating-pill-hidden");
        }
      };

      window.addEventListener("scroll", onScroll, { passive: true });
      this._cleanups.push(() => window.removeEventListener("scroll", onScroll));
    }
  }

  /**
   * Unbinds listeners and store subscriptions.
   */
  destroy() {
    this._cleanups.forEach((cleanup) => cleanup());
    this._cleanups = [];
    this._unsubscribes.forEach((unsub) => unsub());
    this._unsubscribes = [];
  }
}
