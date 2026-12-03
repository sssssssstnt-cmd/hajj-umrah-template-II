/**
 * @fileoverview Runtime environment flags and API transport configuration.
 * Separates environment-specific settings (ENV, DEBUG, API_BASE_URL, API_MODE)
 * from business catalog configuration and UI code.
 */

const LOCAL_HOSTNAMES = Object.freeze(["localhost", "127.0.0.1", "0.0.0.0", ""]);

/**
 * Resolves the current runtime environment safely in both browser and Node.js contexts.
 * @returns {{ envName: "development" | "production", isDebug: boolean, origin: string }}
 */
export function detectEnvironment() {
  try {
    if (typeof window !== "undefined" && window.location) {
      const hostname = String(window.location.hostname || "").toLowerCase();
      const isLocal =
        LOCAL_HOSTNAMES.includes(hostname) || hostname.endsWith(".local");
      return {
        envName: isLocal ? "development" : "production",
        isDebug: isLocal,
        origin: String(window.location.origin || "")
      };
    }
  } catch {
    // Fallback cleanly when window.location is inaccessible
  }

  return {
    envName: "development",
    isDebug: true,
    origin: ""
  };
}

const DETECTED = detectEnvironment();

/**
 * Immutable environment configuration object.
 * Switch `API_MODE` to `"rest"` or `"firebase"` and update `API_BASE_URL`
 * when connecting to a live backend.
 * @type {Readonly<{
 *   ENV: "development" | "production",
 *   DEBUG: boolean,
 *   API_MODE: "mock" | "rest" | "firebase",
 *   API_BASE_URL: string,
 *   REQUEST_TIMEOUT_MS: number,
 *   MOCK_DELAY_MS: number,
 *   APP_VERSION: string,
 *   ORIGIN: string
 * }>}
 */
export const ENV = Object.freeze({
  ENV: DETECTED.envName,
  DEBUG: DETECTED.isDebug,
  API_MODE: "mock",
  API_BASE_URL: "/api/v1",
  REQUEST_TIMEOUT_MS: 10000,
  MOCK_DELAY_MS: 0,
  APP_VERSION: "3.0.0",
  ORIGIN: DETECTED.origin
});

export const API_MODE = ENV.API_MODE;
export const API_BASE_URL = ENV.API_BASE_URL;
export const DEBUG = ENV.DEBUG;
export const APP_VERSION = ENV.APP_VERSION;
