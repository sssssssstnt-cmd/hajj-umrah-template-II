/**
 * @fileoverview Centralized error handling, logging, safe storage, safe DOM queries,
 * safe external URL navigation, and HTML escaping utilities.
 */

import { ENV } from "../config/env.js";

const MAX_ERROR_HISTORY = 25;

/**
 * Escapes untrusted text for safe insertion into HTML templates to prevent XSS.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHTML(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Safely renders text containing optional `<strong>` and `<em>` inline markup
 * into a DOM element without assigning `innerHTML` (prevents DOM XSS and preserves
 * literal `<` / `>` characters such as `<2 yrs`).
 * @param {Element | null | undefined} element
 * @param {unknown} rawText
 */
export function setSafeInlineMarkup(element, rawText) {
  if (!element) return;
  const text = rawText === null || rawText === undefined ? "" : String(rawText);

  if (typeof document === "undefined") {
    element.textContent = text;
    return;
  }

  if (!/<(?:strong|em)>/i.test(text)) {
    element.textContent = text;
    return;
  }

  const tokenRegex = /(<\/?(?:strong|em)>)/gi;
  const parts = text.split(tokenRegex);
  const fragment = document.createDocumentFragment();
  /** @type {Array<{ tag: string, node: Node }>} */
  const stack = [{ tag: "root", node: fragment }];

  parts.forEach((part) => {
    if (!part) return;
    const lower = part.toLowerCase();
    if (lower === "<strong>" || lower === "<em>") {
      const tagName = lower === "<strong>" ? "strong" : "em";
      const el = document.createElement(tagName);
      stack[stack.length - 1].node.appendChild(el);
      stack.push({ tag: tagName, node: el });
    } else if (lower === "</strong>" || lower === "</em>") {
      const closingTag = lower === "</strong>" ? "strong" : "em";
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tag === closingTag) {
          stack.length = i;
          break;
        }
      }
    } else {
      stack[stack.length - 1].node.appendChild(document.createTextNode(part));
    }
  });

  element.textContent = "";
  element.appendChild(fragment);
}

/**
 * Centralized ErrorHandler and Logger class.
 */
export class ErrorHandler {
  /**
   * @param {{ debug?: boolean, onError?: ((entry: Object) => void) | null }} [options]
   */
  constructor(options = {}) {
    this.debug = Boolean(options.debug ?? ENV.DEBUG);
    this.onError = typeof options.onError === "function" ? options.onError : null;
    /** @type {Array<{ timestamp: string, scope: string, message: string, context?: unknown }>} */
    this.history = [];
    this._globalHandlersBound = false;
    this._onWindowError = null;
    this._onUnhandledRejection = null;
  }

  /**
   * Emits a debug log in development mode.
   * @param {string} scope
   * @param {string} message
   * @param {unknown} [meta]
   */
  logDebug(scope, message, meta) {
    if (!this.debug) return;
    if (meta !== undefined) {
      console.debug(`[Ummat:${scope}] ${message}`, meta);
    } else {
      console.debug(`[Ummat:${scope}] ${message}`);
    }
  }

  /**
   * Emits a warning log safely.
   * @param {string} scope
   * @param {string} message
   * @param {unknown} [meta]
   */
  logWarn(scope, message, meta) {
    if (meta !== undefined) {
      console.warn(`[Ummat:${scope}] ${message}`, meta);
    } else {
      console.warn(`[Ummat:${scope}] ${message}`);
    }
  }

  /**
   * Records and reports a caught error without crashing the application.
   * @param {string} scope
   * @param {unknown} error
   * @param {unknown} [context]
   * @returns {{ timestamp: string, scope: string, message: string, context?: unknown }}
   */
  captureError(scope, error, context) {
    const normalizedMessage =
      error instanceof Error ? error.message : String(error ?? "Unknown error");

    const entry = {
      timestamp: new Date().toISOString(),
      scope: scope || "App",
      message: normalizedMessage,
      context
    };

    this.history.push(entry);
    if (this.history.length > MAX_ERROR_HISTORY) {
      this.history.shift();
    }

    if (this.debug) {
      console.error(`[Ummat:${entry.scope}] ${entry.message}`, error, context ?? "");
    } else {
      console.error(`[Ummat:${entry.scope}] ${entry.message}`);
    }

    if (this.onError) {
      try {
        this.onError(entry);
      } catch {
        // Prevent recursive errors in error listeners
      }
    }

    return entry;
  }

  /**
   * Executes a synchronous callback inside a try/catch boundary.
   * @template T
   * @param {() => T} fn
   * @param {T} fallbackValue
   * @param {string} [scope="safeExecute"]
   * @returns {T}
   */
  safeExecute(fn, fallbackValue, scope = "safeExecute") {
    try {
      return fn();
    } catch (error) {
      this.captureError(scope, error);
      return fallbackValue;
    }
  }

  /**
   * Executes an asynchronous function inside a try/catch boundary.
   * @template T
   * @param {() => Promise<T>} asyncFn
   * @param {T} fallbackValue
   * @param {string} [scope="safeExecuteAsync"]
   * @returns {Promise<T>}
   */
  async safeExecuteAsync(asyncFn, fallbackValue, scope = "safeExecuteAsync") {
    try {
      return await asyncFn();
    } catch (error) {
      this.captureError(scope, error);
      return fallbackValue;
    }
  }

  /**
   * Safely reads a string value from localStorage.
   * @param {string} key
   * @param {string | null} [fallbackValue=null]
   * @returns {string | null}
   */
  safeStorageGet(key, fallbackValue = null) {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return fallbackValue;
      }
      const value = window.localStorage.getItem(key);
      return value !== null ? value : fallbackValue;
    } catch (error) {
      this.captureError("StorageGet", error, { key });
      return fallbackValue;
    }
  }

  /**
   * Safely writes a string value to localStorage.
   * @param {string} key
   * @param {string} value
   * @returns {boolean}
   */
  safeStorageSet(key, value) {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return false;
      }
      window.localStorage.setItem(key, String(value));
      return true;
    } catch (error) {
      this.captureError("StorageSet", error, { key });
      return false;
    }
  }

  /**
   * Safely retrieves a DOM element by ID.
   * @param {string} id
   * @returns {HTMLElement | null}
   */
  safeGetById(id) {
    try {
      if (typeof document === "undefined" || !id) return null;
      return document.getElementById(id);
    } catch (error) {
      this.captureError("DOMGetById", error, { id });
      return null;
    }
  }

  /**
   * Safely runs `querySelector` on document or a provided root node.
   * @param {string} selector
   * @param {ParentNode | null} [root]
   * @returns {Element | null}
   */
  safeQuerySelector(selector, root) {
    try {
      const target = root ?? (typeof document !== "undefined" ? document : null);
      if (!target || typeof target.querySelector !== "function") return null;
      return target.querySelector(selector);
    } catch (error) {
      this.captureError("DOMQuerySelector", error, { selector });
      return null;
    }
  }

  /**
   * Safely runs `querySelectorAll` and returns an Array of Elements.
   * @param {string} selector
   * @param {ParentNode | null} [root]
   * @returns {Element[]}
   */
  safeQuerySelectorAll(selector, root) {
    try {
      const target = root ?? (typeof document !== "undefined" ? document : null);
      if (!target || typeof target.querySelectorAll !== "function") return [];
      return Array.from(target.querySelectorAll(selector));
    } catch (error) {
      this.captureError("DOMQuerySelectorAll", error, { selector });
      return [];
    }
  }

  /**
   * Validates external HTTP/HTTPS URLs and opens them safely in a new tab/window.
   * Rejects unsafe protocols (such as `javascript:`) and catches popup blockers or runtime exceptions.
   * @param {string} url
   * @param {string} [target="_blank"]
   * @returns {{ opened: boolean, blocked: boolean, validUrl: boolean, url: string, error?: unknown }}
   */
  safeOpenExternalURL(url, target = "_blank") {
    try {
      if (typeof url !== "string" || !url.trim()) {
        return { opened: false, blocked: false, validUrl: false, url: "" };
      }

      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error(`Blocked unsafe URL protocol: ${parsed.protocol}`);
      }

      if (typeof window === "undefined" || typeof window.open !== "function") {
        return { opened: false, blocked: false, validUrl: true, url: parsed.toString() };
      }

      const win = window.open(parsed.toString(), target, "noopener,noreferrer");
      return {
        opened: Boolean(win),
        blocked: !win,
        validUrl: true,
        url: parsed.toString()
      };
    } catch (error) {
      this.captureError("OpenExternalURL", error, { url });
      return { opened: false, blocked: false, validUrl: false, url: "", error };
    }
  }

  /**
   * Attaches global uncaught error & rejection listeners once in browser environments.
   */
  initGlobalHandlers() {
    if (this._globalHandlersBound || typeof window === "undefined") return;
    this._globalHandlersBound = true;

    this._onWindowError = (event) => {
      this.captureError("GlobalError", event.error || event.message, {
        filename: event.filename,
        lineno: event.lineno
      });
    };

    this._onUnhandledRejection = (event) => {
      this.captureError("UnhandledRejection", event.reason);
    };

    window.addEventListener("error", this._onWindowError);
    window.addEventListener("unhandledrejection", this._onUnhandledRejection);
  }

  /**
   * Detaches global uncaught error & rejection listeners cleanly.
   */
  destroyGlobalHandlers() {
    if (!this._globalHandlersBound || typeof window === "undefined") return;
    if (this._onWindowError) {
      window.removeEventListener("error", this._onWindowError);
    }
    if (this._onUnhandledRejection) {
      window.removeEventListener("unhandledrejection", this._onUnhandledRejection);
    }
    this._onWindowError = null;
    this._onUnhandledRejection = null;
    this._globalHandlersBound = false;
  }
}

export const defaultErrorHandler = new ErrorHandler();
