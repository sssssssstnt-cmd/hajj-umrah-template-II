/**
 * @fileoverview Lightweight reactive centralized state store (`AppStore`).
 * Manages `currentLang`, `journeyMode`, `sharingState`, `estimatorInput`,
 * `splashCompleted`, and loaded package catalog state.
 */

import { APP_CONFIG, BUSINESS_RULES, STORAGE_KEYS } from "../config/app.config.js";
import { defaultErrorHandler } from "./ErrorHandler.js";
import { EVENTS } from "./EventBus.js";

const VALID_LANGUAGES = Object.freeze(["en", "hi", "ur"]);
const VALID_JOURNEYS = Object.freeze(["umrah", "hajj"]);
const VALID_SHARING_KEYS = Object.freeze(Object.keys(APP_CONFIG.sharingTypes));

/**
 * Safely compares two structured state values without throwing on non-serializable inputs.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
function hasStructuredDifference(a, b) {
  if (a === b) return false;
  try {
    return JSON.stringify(a) !== JSON.stringify(b);
  } catch {
    return true;
  }
}

/**
 * Builds the default sharing state map from package definitions.
 * @param {Array<{ id: string }>} packages
 * @returns {Record<string, "quad" | "triple" | "double">}
 */
function buildDefaultSharingState(packages = APP_CONFIG.umrahPackages) {
  const map = {};
  (packages || []).forEach((pkg) => {
    if (pkg && pkg.id) {
      map[pkg.id] = BUSINESS_RULES.DEFAULT_SHARING_TYPE;
    }
  });
  return map;
}

/**
 * Resolves initial journey mode from storage, query params, and location hash.
 * @param {import("./ErrorHandler.js").ErrorHandler} errorHandler
 * @returns {"umrah" | "hajj"}
 */
function resolveInitialJourneyMode(errorHandler) {
  const saved = errorHandler.safeStorageGet(STORAGE_KEYS.JOURNEY_MODE, "umrah");
  let mode = VALID_JOURNEYS.includes(saved) ? saved : "umrah";

  try {
    if (typeof window !== "undefined" && window.location) {
      const urlParams = new URLSearchParams(window.location.search || "");
      const paramJourney = urlParams.get("journey");
      const hash = String(window.location.hash || "").toLowerCase();
      if (paramJourney === "hajj" || hash.includes("hajj")) {
        mode = "hajj";
      } else if (
        paramJourney === "umrah" ||
        hash.includes("umrah") ||
        hash.includes("cost-estimator")
      ) {
        mode = "umrah";
      }
    }
  } catch (error) {
    errorHandler.captureError("AppStoreInitJourney", error);
  }

  return mode;
}

/**
 * Reactive centralized state container.
 */
export class AppStore {
  /**
   * @param {{
   *   initialState?: Partial<Object>,
   *   eventBus?: import("./EventBus.js").EventBus | null,
   *   errorHandler?: import("./ErrorHandler.js").ErrorHandler
   * }} [options]
   */
  constructor(options = {}) {
    this.eventBus = options.eventBus || null;
    this.errorHandler = options.errorHandler || defaultErrorHandler;

    const savedLang = this.errorHandler.safeStorageGet(STORAGE_KEYS.LANGUAGE, "en");
    const initialLang = VALID_LANGUAGES.includes(savedLang) ? savedLang : "en";
    const initialJourney = resolveInitialJourneyMode(this.errorHandler);
    const defaultPackageId = APP_CONFIG.umrahPackages[0]?.id || "economy-umrah";

    const baseState = {
      currentLang: initialLang,
      journeyMode: initialJourney,
      sharingState: buildDefaultSharingState(APP_CONFIG.umrahPackages),
      estimatorInput: {
        packageId: defaultPackageId,
        sharingId: BUSINESS_RULES.DEFAULT_SHARING_TYPE,
        cityId: BUSINESS_RULES.DEFAULT_DEPARTURE_CITY,
        month: APP_CONFIG.departureMonths[0] || "",
        adults: BUSINESS_RULES.DEFAULT_ADULTS,
        children: BUSINESS_RULES.DEFAULT_CHILDREN,
        infants: BUSINESS_RULES.DEFAULT_INFANTS
      },
      splashCompleted: false,
      packages: [...APP_CONFIG.umrahPackages],
      packagesLoading: false,
      packagesError: null
    };

    const override = options.initialState || {};
    this._state = {
      ...baseState,
      ...override,
      sharingState: {
        ...baseState.sharingState,
        ...(override.sharingState || {})
      },
      estimatorInput: {
        ...baseState.estimatorInput,
        ...(override.estimatorInput || {})
      }
    };

    /** @type {Set<{ listener: Function, keys: string[] | null }>} */
    this._subscribers = new Set();
  }

  /**
   * Returns a shallow-cloned snapshot of the current application state.
   * @returns {Object}
   */
  getState() {
    return {
      ...this._state,
      sharingState: { ...this._state.sharingState },
      estimatorInput: { ...this._state.estimatorInput },
      packages: Array.isArray(this._state.packages) ? [...this._state.packages] : []
    };
  }

  /**
   * Updates state reactively and notifies matching subscribers and EventBus listeners.
   * @param {Object | ((prevState: Object) => Object)} partialOrUpdater
   * @returns {Object}
   */
  setState(partialOrUpdater) {
    const prevState = this.getState();
    const patch =
      typeof partialOrUpdater === "function"
        ? partialOrUpdater(prevState)
        : partialOrUpdater;

    if (!patch || typeof patch !== "object") {
      return prevState;
    }

    const nextState = {
      ...this._state,
      ...patch
    };

    const changedKeys = Object.keys(patch).filter((key) => {
      if (key === "sharingState" || key === "estimatorInput" || key === "packages") {
        return hasStructuredDifference(prevState[key], nextState[key]);
      }
      return prevState[key] !== nextState[key];
    });

    if (changedKeys.length === 0) {
      return prevState;
    }

    this._state = nextState;
    const snapshot = this.getState();

    Array.from(this._subscribers).forEach((entry) => {
      if (entry.keys && !entry.keys.some((k) => changedKeys.includes(k))) {
        return;
      }
      try {
        entry.listener(snapshot, prevState, changedKeys);
      } catch (error) {
        this.errorHandler.captureError("AppStoreSubscriber", error, { changedKeys });
      }
    });

    if (this.eventBus) {
      this.eventBus.emit(EVENTS.STATE_CHANGED, {
        state: snapshot,
        prevState,
        changedKeys
      });

      if (changedKeys.includes("currentLang")) {
        this.eventBus.emit(EVENTS.LANG_CHANGED, snapshot.currentLang);
      }
      if (changedKeys.includes("journeyMode")) {
        this.eventBus.emit(EVENTS.JOURNEY_CHANGED, snapshot.journeyMode);
      }
      if (changedKeys.includes("sharingState")) {
        this.eventBus.emit(EVENTS.SHARING_CHANGED, snapshot.sharingState);
      }
      if (changedKeys.includes("estimatorInput")) {
        this.eventBus.emit(EVENTS.ESTIMATOR_UPDATED, snapshot.estimatorInput);
      }
      if (changedKeys.includes("packages")) {
        this.eventBus.emit(EVENTS.PACKAGES_LOADED, snapshot.packages);
      }
      if (changedKeys.includes("splashCompleted") && snapshot.splashCompleted) {
        this.eventBus.emit(EVENTS.SPLASH_COMPLETED, true);
      }
    }

    return snapshot;
  }

  /**
   * Subscribes to store changes, optionally filtered by state keys.
   * @param {(nextState: Object, prevState: Object, changedKeys: string[]) => void} listener
   * @param {string[] | null} [keys=null]
   * @returns {() => void}
   */
  subscribe(listener, keys = null) {
    if (typeof listener !== "function") return () => {};
    const entry = {
      listener,
      keys: Array.isArray(keys) && keys.length > 0 ? [...keys] : null
    };
    this._subscribers.add(entry);
    return () => {
      this._subscribers.delete(entry);
    };
  }

  /**
   * Sets active language and persists preference safely.
   * @param {string} lang
   * @returns {"en" | "hi" | "ur"}
   */
  setLanguage(lang) {
    const normalized = VALID_LANGUAGES.includes(lang) ? lang : "en";
    this.errorHandler.safeStorageSet(STORAGE_KEYS.LANGUAGE, normalized);
    this.setState({ currentLang: normalized });
    return normalized;
  }

  /**
   * Sets active sacred journey mode and persists preference safely.
   * @param {string} mode
   * @returns {"umrah" | "hajj"}
   */
  setJourneyMode(mode) {
    const normalized = VALID_JOURNEYS.includes(mode) ? mode : "umrah";
    this.errorHandler.safeStorageSet(STORAGE_KEYS.JOURNEY_MODE, normalized);
    this.setState({ journeyMode: normalized });
    return normalized;
  }

  /**
   * Updates active room sharing selection for a given package card.
   * @param {string} packageId
   * @param {string} sharingKey
   */
  setPackageSharing(packageId, sharingKey) {
    if (!packageId || !VALID_SHARING_KEYS.includes(sharingKey)) return;
    const current = this._state.sharingState || {};
    if (current[packageId] === sharingKey) return;
    this.setState({
      sharingState: {
        ...current,
        [packageId]: sharingKey
      }
    });
  }

  /**
   * Updates estimator inputs partially.
   * @param {Partial<{
   *   packageId: string,
   *   sharingId: string,
   *   cityId: string,
   *   month: string,
   *   adults: number,
   *   children: number,
   *   infants: number
   * }>} partialInput
   */
  updateEstimatorInput(partialInput) {
    if (!partialInput || typeof partialInput !== "object") return;
    this.setState({
      estimatorInput: {
        ...this._state.estimatorInput,
        ...partialInput
      }
    });
  }

  /**
   * Marks the opening splash transition as completed.
   * @param {boolean} [completed=true]
   */
  setSplashCompleted(completed = true) {
    this.setState({ splashCompleted: Boolean(completed) });
  }

  /**
   * Stores fetched Umrah packages and ensures sharingState entries exist.
   * @param {Array<Object>} packages
   */
  setPackages(packages) {
    const validPackages = Array.isArray(packages) && packages.length > 0
      ? packages
      : [...APP_CONFIG.umrahPackages];

    const nextSharing = { ...this._state.sharingState };
    validPackages.forEach((pkg) => {
      if (pkg?.id && !nextSharing[pkg.id]) {
        nextSharing[pkg.id] = BUSINESS_RULES.DEFAULT_SHARING_TYPE;
      }
    });

    this.setState({
      packages: validPackages,
      sharingState: nextSharing,
      packagesLoading: false,
      packagesError: null
    });
  }

  /**
   * Updates package loading/error status.
   * @param {{ loading?: boolean, error?: string | null }} status
   */
  setPackagesStatus({ loading = false, error = null }) {
    this.setState({
      packagesLoading: Boolean(loading),
      packagesError: error
    });
  }
}
