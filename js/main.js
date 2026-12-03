/**
 * @fileoverview Application entry point and lifecycle orchestrator (`UmmatApp`).
 * Wires together configuration, reactive AppStore, EventBus, ApiClient, I18nLoader,
 * and modular UI components.
 */

import { ApiClient } from "./api/ApiClient.js";
import { CallbackForm } from "./components/CallbackForm.js";
import { CostEstimator } from "./components/CostEstimator.js";
import { FAQ } from "./components/FAQ.js";
import { Navbar } from "./components/Navbar.js";
import { PackageCards } from "./components/PackageCards.js";
import { SplashIntro } from "./components/SplashIntro.js";
import { Tutorial } from "./components/Tutorial.js";
import { APP_CONFIG } from "./config/app.config.js";
import { ENV } from "./config/env.js";
import { AppStore } from "./core/AppStore.js";
import { ErrorHandler } from "./core/ErrorHandler.js";
import { EVENTS, EventBus } from "./core/EventBus.js";
import { I18nLoader } from "./i18n/I18nLoader.js";

/**
 * Main Ummat Hajj Umrah frontend application class.
 */
export class UmmatApp {
  /**
   * @param {{
   *   config?: Object,
   *   env?: Object,
   *   apiClient?: ApiClient
   * }} [options={}]
   */
  constructor(options = {}) {
    this.config = options.config || APP_CONFIG;
    this.env = options.env || ENV;

    this.eventBus = new EventBus();
    this.errorHandler = new ErrorHandler({
      debug: this.env.DEBUG,
      onError: (entry) => this.eventBus.emit(EVENTS.APP_ERROR, entry)
    });
    this.eventBus.errorHandler = this.errorHandler;

    this.store = new AppStore({
      eventBus: this.eventBus,
      errorHandler: this.errorHandler
    });

    this.i18n = new I18nLoader({
      errorHandler: this.errorHandler
    });

    this.apiClient =
      options.apiClient ||
      new ApiClient({
        baseUrl: this.env.API_BASE_URL,
        mode: this.env.API_MODE,
        timeoutMs: this.env.REQUEST_TIMEOUT_MS,
        mockDelayMs: this.env.MOCK_DELAY_MS,
        mockCatalog: this.config,
        errorHandler: this.errorHandler
      });

    this.components = {
      navbar: new Navbar({
        store: this.store,
        i18n: this.i18n,
        config: this.config,
        errorHandler: this.errorHandler
      }),
      packageCards: new PackageCards({
        store: this.store,
        i18n: this.i18n,
        config: this.config,
        errorHandler: this.errorHandler
      }),
      costEstimator: new CostEstimator({
        store: this.store,
        i18n: this.i18n,
        config: this.config,
        errorHandler: this.errorHandler
      }),
      tutorial: new Tutorial({
        errorHandler: this.errorHandler
      }),
      faq: new FAQ({
        store: this.store,
        i18n: this.i18n,
        config: this.config,
        errorHandler: this.errorHandler
      }),
      callbackForm: new CallbackForm({
        store: this.store,
        i18n: this.i18n,
        apiClient: this.apiClient,
        eventBus: this.eventBus,
        config: this.config,
        errorHandler: this.errorHandler
      }),
      splashIntro: new SplashIntro({
        store: this.store,
        errorHandler: this.errorHandler
      })
    };

    this._initialized = false;
  }

  /**
   * Attaches legacy global references for backward compatibility.
   */
  exposeCompatGlobals() {
    this.errorHandler.safeExecute(() => {
      if (typeof window === "undefined") return;
      const { UMMAT_TRANSLATIONS, UMMAT_PACKAGES_I18N } =
        this.i18n.getCompatibilityGlobals();
      window.UMMAT_CONFIG = this.config;
      window.UMMAT_TRANSLATIONS = UMMAT_TRANSLATIONS;
      window.UMMAT_PACKAGES_I18N = UMMAT_PACKAGES_I18N;
      window.UMMAT_APP = this;
    }, undefined, "ExposeCompatGlobals");
  }

  /**
   * Fetches packages via `ApiClient` with graceful fallback to static config.
   * @returns {Promise<Array<Object>>}
   */
  async loadPackages() {
    this.store.setPackagesStatus({ loading: true, error: null });
    try {
      const response = await this.apiClient.getPackages();
      const packages = Array.isArray(response?.data)
        ? response.data
        : this.config.umrahPackages;
      this.store.setPackages(packages);
      return packages;
    } catch (error) {
      this.errorHandler.captureError("LoadPackages", error);
      this.store.setPackagesStatus({
        loading: false,
        error: error?.message || "Failed to load packages"
      });
      return this.store.getState().packages;
    }
  }

  /**
   * Boots all modular components, schedules the 0.9s splash FLIP intro,
   * and synchronizes the package catalog from `ApiClient`.
   * @returns {Promise<void>}
   */
  async init() {
    if (this._initialized) return;
    this._initialized = true;

    this.errorHandler.initGlobalHandlers();
    this.exposeCompatGlobals();

    // Initialize interactive UI modules synchronously so layout & RTL settle cleanly
    this.components.navbar.init();
    this.components.packageCards.init();
    this.components.costEstimator.init();
    this.components.tutorial.init();
    this.components.faq.init();
    this.components.callbackForm.init();

    // Run Opening Logo Intro FLIP transition after layout/RTL direction settles
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => this.components.splashIntro.init());
    } else {
      this.components.splashIntro.init();
    }

    await this.loadPackages();
  }

  /**
   * Gracefully shuts down all UI components and clears event listeners.
   */
  destroy() {
    Object.values(this.components).forEach((component) => {
      if (component && typeof component.destroy === "function") {
        component.destroy();
      }
    });
    this.errorHandler.destroyGlobalHandlers();
    this.eventBus.clear();
    this._initialized = false;
  }
}

/**
 * Auto-bootstraps the application in browser environments.
 */
function bootstrapBrowserApp() {
  if (typeof document === "undefined") return;

  const app = new UmmatApp();
  const start = () => {
    void app.init();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}

bootstrapBrowserApp();
