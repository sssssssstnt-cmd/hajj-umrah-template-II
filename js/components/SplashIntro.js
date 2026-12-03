/**
 * @fileoverview SplashIntro UI component managing the 0.9s Sacred Opening Logo
 * FLIP transition from center screen into `#header-logo-mark`.
 */

import { SPLASH_TIMINGS } from "../config/app.config.js";
import { defaultErrorHandler } from "../core/ErrorHandler.js";

/**
 * Controls the sacred welcome splash overlay lifecycle.
 */
export class SplashIntro {
  /**
   * @param {{
   *   store: import("../core/AppStore.js").AppStore,
   *   errorHandler?: import("../core/ErrorHandler.js").ErrorHandler
   * }} options
   */
  constructor({ store, errorHandler = defaultErrorHandler }) {
    this.store = store;
    this.errorHandler = errorHandler;
    this.isDone = false;
    this._destroyed = false;
    this._headerLogo = null;
    this.revealTimer = null;
    this.failsafeTimer = null;
    this.fadeTimer = null;
    this.flightAnim = null;
    this._cleanups = [];
  }

  /**
   * Initializes the splash FLIP animation and skip interactions.
   */
  init() {
    this.errorHandler.safeExecute(() => {
      this._destroyed = false;
      const overlay = this.errorHandler.safeGetById("sacred-splash-overlay");
      const veil = this.errorHandler.safeGetById("splash-veil");
      const splashLogo = this.errorHandler.safeGetById("splash-logo-mark");
      const calligraphy = this.errorHandler.safeGetById("splash-calligraphy");
      const headerLogo = this.errorHandler.safeGetById("header-logo-mark");
      const skipBtn = this.errorHandler.safeGetById("splash-skip-btn");
      this._headerLogo = headerLogo;

      if (!overlay || !splashLogo) {
        this.store?.setSplashCompleted(true);
        return;
      }

      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      let removeKeyListener = () => {};

      const finalizeHide = () => {
        if (this._destroyed) return;
        removeKeyListener();
        if (headerLogo) {
          headerLogo.classList.remove("splash-target-hidden");
        }
        overlay.classList.add("splash-fading-out");

        const markHidden = () => {
          if (this._destroyed) return;
          overlay.classList.add("splash-hidden");
          overlay.setAttribute("aria-hidden", "true");
          this.store?.setSplashCompleted(true);
        };

        try {
          if (typeof overlay.getAnimations === "function") {
            const anims = overlay.getAnimations();
            if (anims.length > 0) {
              Promise.race([
                Promise.allSettled(anims.map((a) => a.finished)),
                new Promise((resolve) => {
                  this.fadeTimer = setTimeout(resolve, SPLASH_TIMINGS.FADE_TIMEOUT_MS);
                })
              ]).then(markHidden);
              return;
            }
          }
        } catch (err) {
          this.errorHandler.captureError("SplashFinalizeAnimations", err);
        }

        this.fadeTimer = setTimeout(
          markHidden,
          prefersReducedMotion
            ? SPLASH_TIMINGS.REDUCED_FADE_MS
            : SPLASH_TIMINGS.DEFAULT_FADE_MS
        );
      };

      const dismissImmediately = () => {
        if (this.isDone || this._destroyed) return;
        this.isDone = true;
        this._clearTimers();
        if (this.flightAnim && typeof this.flightAnim.cancel === "function") {
          try {
            this.flightAnim.cancel();
          } catch {
            // Ignore cancellation errors on already-finished animations
          }
        }
        if (veil) veil.classList.add("veil-fade");
        if (calligraphy) calligraphy.classList.add("calligraphy-fade");
        finalizeHide();
      };

      const onSplashKey = (event) => {
        if (this.isDone || this._destroyed) {
          removeKeyListener();
          return;
        }
        if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          dismissImmediately();
        }
      };

      removeKeyListener = () => {
        document.removeEventListener("keydown", onSplashKey);
      };

      const onOverlayClick = () => dismissImmediately();
      overlay.addEventListener("click", onOverlayClick);
      this._cleanups.push(() => overlay.removeEventListener("click", onOverlayClick));

      if (skipBtn) {
        const onSkipClick = (event) => {
          event.stopPropagation();
          dismissImmediately();
        };
        skipBtn.addEventListener("click", onSkipClick);
        this._cleanups.push(() => skipBtn.removeEventListener("click", onSkipClick));
      }

      document.addEventListener("keydown", onSplashKey);
      this._cleanups.push(removeKeyListener);

      if (prefersReducedMotion) {
        this.revealTimer = setTimeout(
          dismissImmediately,
          SPLASH_TIMINGS.REDUCED_MOTION_DELAY_MS
        );
        return;
      }

      this.failsafeTimer = setTimeout(dismissImmediately, SPLASH_TIMINGS.FAILSAFE_MS);

      this.revealTimer = setTimeout(() => {
        if (this.isDone) return;

        try {
          const firstRect = splashLogo.getBoundingClientRect();
          const lastRect = headerLogo ? headerLogo.getBoundingClientRect() : null;

          if (veil) veil.classList.add("veil-fade");
          if (calligraphy) calligraphy.classList.add("calligraphy-fade");

          if (!lastRect || lastRect.width === 0 || lastRect.height === 0 || !firstRect.width) {
            dismissImmediately();
            return;
          }

          headerLogo.classList.add("splash-target-hidden");

          const headerStyle = window.getComputedStyle(headerLogo);
          splashLogo.style.animation = "none";
          splashLogo.style.position = "fixed";
          splashLogo.style.left = `${lastRect.left}px`;
          splashLogo.style.top = `${lastRect.top}px`;
          splashLogo.style.width = `${lastRect.width}px`;
          splashLogo.style.height = `${lastRect.height}px`;
          splashLogo.style.padding = headerStyle.padding;
          splashLogo.style.borderRadius = headerStyle.borderRadius;
          splashLogo.style.borderWidth = headerStyle.borderWidth;
          splashLogo.style.margin = "0";
          splashLogo.style.zIndex = "30";
          splashLogo.style.transformOrigin = "center center";

          const firstCenterX = firstRect.left + firstRect.width / 2;
          const firstCenterY = firstRect.top + firstRect.height / 2;
          const lastCenterX = lastRect.left + lastRect.width / 2;
          const lastCenterY = lastRect.top + lastRect.height / 2;
          const dx = firstCenterX - lastCenterX;
          const dy = firstCenterY - lastCenterY;
          const scaleX = firstRect.width / lastRect.width;
          const scaleY = firstRect.height / lastRect.height;

          const easing = SPLASH_TIMINGS.EASING;
          const flightDuration = SPLASH_TIMINGS.FLIGHT_DURATION_MS;

          if (typeof splashLogo.animate === "function") {
            this.flightAnim = splashLogo.animate(
              [
                { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scaleX}, ${scaleY})` },
                { transform: "translate3d(0px, 0px, 0) scale(1, 1)" }
              ],
              {
                duration: flightDuration,
                easing,
                fill: "forwards"
              }
            );

            this.flightAnim.finished
              .then(() => {
                if (this.isDone || this._destroyed) return;
                this.isDone = true;
                if (this.failsafeTimer) {
                  clearTimeout(this.failsafeTimer);
                  this.failsafeTimer = null;
                }
                finalizeHide();
              })
              .catch(() => {
                // Cancelled via user skip; handled by dismissImmediately
              });
          } else {
            splashLogo.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scaleX}, ${scaleY})`;
            void splashLogo.offsetWidth;
            splashLogo.style.transition = `transform ${flightDuration}ms ${easing}`;
            splashLogo.style.transform = "translate3d(0px, 0px, 0) scale(1, 1)";
            this.fadeTimer = setTimeout(() => {
              if (!this.isDone) dismissImmediately();
            }, flightDuration);
          }
        } catch (err) {
          this.errorHandler.captureError("SplashFLIP", err);
          dismissImmediately();
        }
      }, SPLASH_TIMINGS.REVEAL_DELAY_MS);
    }, undefined, "SplashIntroInit");
  }

  /**
   * Clears active splash timers.
   * @private
   */
  _clearTimers() {
    if (this.revealTimer) {
      clearTimeout(this.revealTimer);
      this.revealTimer = null;
    }
    if (this.failsafeTimer) {
      clearTimeout(this.failsafeTimer);
      this.failsafeTimer = null;
    }
    if (this.fadeTimer) {
      clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  /**
   * Cleans up timers, animations, and event listeners.
   */
  destroy() {
    this._destroyed = true;
    this._clearTimers();
    if (this.flightAnim && typeof this.flightAnim.cancel === "function") {
      try {
        this.flightAnim.cancel();
      } catch {
        // Ignore
      }
    }
    if (this._headerLogo) {
      this._headerLogo.classList.remove("splash-target-hidden");
      this._headerLogo = null;
    }
    this._cleanups.forEach((cleanup) => cleanup());
    this._cleanups = [];
  }
}
