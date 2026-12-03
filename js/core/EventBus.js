/**
 * @fileoverview Lightweight publish/subscribe EventBus for decoupled module communication.
 */

import { defaultErrorHandler } from "./ErrorHandler.js";

/**
 * Canonical application event names.
 */
export const EVENTS = Object.freeze({
  STATE_CHANGED: "state:changed",
  LANG_CHANGED: "lang:changed",
  JOURNEY_CHANGED: "journey:changed",
  SHARING_CHANGED: "sharing:changed",
  ESTIMATOR_UPDATED: "estimator:updated",
  PACKAGES_LOADED: "packages:loaded",
  INQUIRY_SUBMITTED: "inquiry:submitted",
  SPLASH_COMPLETED: "splash:completed",
  APP_ERROR: "app:error"
});

/**
 * Decoupled publish/subscribe event bus with per-listener error isolation.
 */
export class EventBus {
  /**
   * @param {import("./ErrorHandler.js").ErrorHandler} [errorHandler]
   */
  constructor(errorHandler = defaultErrorHandler) {
    this.errorHandler = errorHandler;
    /** @type {Map<string, Set<(payload: any) => void>>} */
    this.listeners = new Map();
  }

  /**
   * Registers an event listener and returns an unsubscribe function.
   * @param {string} eventName
   * @param {(payload: any) => void} handler
   * @returns {() => void}
   */
  on(eventName, handler) {
    if (!eventName || typeof handler !== "function") {
      return () => {};
    }
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, new Set());
    }
    this.listeners.get(eventName).add(handler);
    return () => this.off(eventName, handler);
  }

  /**
   * Registers a one-time event listener.
   * @param {string} eventName
   * @param {(payload: any) => void} handler
   * @returns {() => void}
   */
  once(eventName, handler) {
    if (typeof handler !== "function") return () => {};
    const unsubscribe = this.on(eventName, (payload) => {
      unsubscribe();
      handler(payload);
    });
    return unsubscribe;
  }

  /**
   * Removes an event listener.
   * @param {string} eventName
   * @param {(payload: any) => void} handler
   */
  off(eventName, handler) {
    const handlers = this.listeners.get(eventName);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) {
      this.listeners.delete(eventName);
    }
  }

  /**
   * Emits an event synchronously to all registered listeners.
   * Listener exceptions are captured individually so remaining listeners execute.
   * @param {string} eventName
   * @param {unknown} [payload]
   */
  emit(eventName, payload) {
    const handlers = this.listeners.get(eventName);
    if (!handlers || handlers.size === 0) return;

    Array.from(handlers).forEach((handler) => {
      try {
        handler(payload);
      } catch (error) {
        this.errorHandler.captureError("EventBus", error, { eventName });
      }
    });
  }

  /**
   * Clears listeners for a specific event or all events.
   * @param {string} [eventName]
   */
  clear(eventName) {
    if (eventName) {
      this.listeners.delete(eventName);
    } else {
      this.listeners.clear();
    }
  }

  /**
   * Returns current listener count for an event.
   * @param {string} eventName
   * @returns {number}
   */
  listenerCount(eventName) {
    return this.listeners.get(eventName)?.size || 0;
  }
}
