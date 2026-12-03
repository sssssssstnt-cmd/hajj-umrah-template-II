/**
 * @fileoverview Tutorial UI component managing the Umrah vs Hajj
 * step-by-step pilgrim guide tabs and video walkthrough panels.
 */

import { defaultErrorHandler } from "../core/ErrorHandler.js";

/**
 * Controls the Pilgrim Guide Umrah/Hajj tutorial switcher.
 */
export class Tutorial {
  /**
   * @param {{
   *   errorHandler?: import("../core/ErrorHandler.js").ErrorHandler
   * }} [options={}]
   */
  constructor(options = {}) {
    this.errorHandler = options.errorHandler || defaultErrorHandler;
    this.activeTab = "umrah";
    this._cleanups = [];
    this._els = {};
  }

  /**
   * Binds click listeners to `[data-tutorial-tab]` buttons.
   */
  init() {
    this.errorHandler.safeExecute(() => {
      const tabBtns = this.errorHandler.safeQuerySelectorAll("[data-tutorial-tab]");
      const umrahPanel = this.errorHandler.safeGetById("tutorial-panel-umrah");
      const hajjPanel = this.errorHandler.safeGetById("tutorial-panel-hajj");

      if (!tabBtns.length || !umrahPanel || !hajjPanel) return;

      this._els = { tabBtns, umrahPanel, hajjPanel };

      tabBtns.forEach((btn) => {
        const handler = () => {
          const tab = btn.getAttribute("data-tutorial-tab") || "umrah";
          this.setActiveTab(tab);
        };
        btn.addEventListener("click", handler);
        this._cleanups.push(() => btn.removeEventListener("click", handler));
      });

      this.setActiveTab(this.activeTab);
    }, undefined, "TutorialInit");
  }

  /**
   * Switches active tutorial panel between `"umrah"` and `"hajj"`.
   * @param {string} tab
   */
  setActiveTab(tab) {
    this.errorHandler.safeExecute(() => {
      const normalized = tab === "hajj" ? "hajj" : "umrah";
      this.activeTab = normalized;

      const tabBtns = this._els.tabBtns || this.errorHandler.safeQuerySelectorAll("[data-tutorial-tab]");
      const umrahPanel = this._els.umrahPanel || this.errorHandler.safeGetById("tutorial-panel-umrah");
      const hajjPanel = this._els.hajjPanel || this.errorHandler.safeGetById("tutorial-panel-hajj");
      if (!umrahPanel || !hajjPanel) return;

      tabBtns.forEach((b) => {
        if (b.getAttribute("data-tutorial-tab") === normalized) {
          b.classList.add("active", "text-amber-950", "bg-gold-gradient");
          b.classList.remove("text-emerald-200");
          b.setAttribute("aria-pressed", "true");
        } else {
          b.classList.remove("active", "text-amber-950", "bg-gold-gradient");
          b.classList.add("text-emerald-200");
          b.setAttribute("aria-pressed", "false");
        }
      });

      if (normalized === "hajj") {
        umrahPanel.classList.add("hidden");
        hajjPanel.classList.remove("hidden");
      } else {
        hajjPanel.classList.add("hidden");
        umrahPanel.classList.remove("hidden");
      }
    }, undefined, "TutorialSetTab");
  }

  /**
   * Removes bound DOM listeners.
   */
  destroy() {
    this._cleanups.forEach((cleanup) => cleanup());
    this._cleanups = [];
    this._els = {};
  }
}
