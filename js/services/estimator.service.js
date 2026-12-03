/**
 * @fileoverview Pure Umrah cost estimation, room sharing delta, group discount,
 * and Indian Rupee (INR) formatting business logic. Zero DOM dependencies.
 */

import { APP_CONFIG, BUSINESS_RULES } from "../config/app.config.js";
import { clampInteger } from "./validation.service.js";

/**
 * Formats a numeric value in Indian Rupee (INR) notation (e.g., `₹1,38,000`).
 * @param {number | string | null | undefined} amount
 * @returns {string}
 */
export function formatINR(amount) {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return "₹0";
  }
  const rounded = Math.round(numeric);
  if (rounded < 0) {
    return "-₹" + Math.abs(rounded).toLocaleString("en-IN");
  }
  return "₹" + rounded.toLocaleString("en-IN");
}

/**
 * Re-exported integer clamping helper for backward compatibility on `EstimatorService`.
 * @type {(value: unknown, min: number, max: number, fallback: number) => number}
 */
export const clampCount = clampInteger;

/**
 * Computes effective per-person rate and original strikethrough rate
 * for a given package and room sharing tier.
 * @param {Object | null | undefined} pkg
 * @param {string} [sharingKey="quad"]
 * @param {Record<string, Object>} [sharingTypes=APP_CONFIG.sharingTypes]
 * @returns {{
 *   sharing: Object,
 *   basePrice: number,
 *   originalPrice: number,
 *   sharingAddon: number,
 *   effectivePrice: number,
 *   effectiveOriginalPrice: number
 * }}
 */
export function calculatePackageSharingRate(
  pkg,
  sharingKey = BUSINESS_RULES.DEFAULT_SHARING_TYPE,
  sharingTypes = APP_CONFIG.sharingTypes
) {
  const sharing = sharingTypes?.[sharingKey] || sharingTypes?.quad || {
    id: "quad",
    label: "Quad (4 Sharing)",
    shortLabel: "Quad",
    priceAddon: 0
  };

  const basePrice = Math.max(0, Number(pkg?.basePriceQuad) || 0);
  const originalPrice = Math.max(0, Number(pkg?.originalPrice) || basePrice);
  const sharingAddon = Number(sharing.priceAddon) || 0;

  return {
    sharing,
    basePrice,
    originalPrice,
    sharingAddon,
    effectivePrice: basePrice + sharingAddon,
    effectiveOriginalPrice: originalPrice + sharingAddon
  };
}

/**
 * Calculates the itemized Umrah tour estimate for a family or group.
 * @param {{
 *   packageId?: string,
 *   sharingId?: string,
 *   cityId?: string,
 *   month?: string,
 *   adults?: number | string,
 *   children?: number | string,
 *   infants?: number | string
 * }} [input={}]
 * @param {Object} [config=APP_CONFIG]
 * @returns {{
 *   pkg: Object,
 *   sharing: Object,
 *   city: Object,
 *   month: string,
 *   counts: { adults: number, children: number, infants: number, totalPilgrims: number },
 *   rates: { perAdultRate: number, perChildRate: number, perInfantRate: number },
 *   totals: { adultsTotal: number, childrenTotal: number, infantsTotal: number, grandTotal: number, advanceAmount: number },
 *   groupDiscountEligible: boolean
 * }}
 */
export function calculateUmrahEstimate(input = {}, config = APP_CONFIG) {
  const packages = Array.isArray(config?.umrahPackages) && config.umrahPackages.length > 0
    ? config.umrahPackages
    : APP_CONFIG.umrahPackages;
  const sharingTypes = config?.sharingTypes || APP_CONFIG.sharingTypes;
  const departureCities = Array.isArray(config?.departureCities) && config.departureCities.length > 0
    ? config.departureCities
    : APP_CONFIG.departureCities;
  const departureMonths = Array.isArray(config?.departureMonths) && config.departureMonths.length > 0
    ? config.departureMonths
    : APP_CONFIG.departureMonths;
  const passengerPricing = config?.passengerPricing || APP_CONFIG.passengerPricing;

  const pkg = packages.find((p) => p.id === input?.packageId) || packages[0];
  const sharing =
    sharingTypes[input?.sharingId] ||
    sharingTypes.quad ||
    Object.values(sharingTypes)[0] ||
    APP_CONFIG.sharingTypes.quad;
  const city = departureCities.find((c) => c.id === input?.cityId) || departureCities[0];
  const month = input?.month || departureMonths[0] || "";

  const adults = clampCount(
    input?.adults,
    BUSINESS_RULES.MIN_ADULTS,
    BUSINESS_RULES.MAX_ADULTS,
    BUSINESS_RULES.DEFAULT_ADULTS
  );
  const children = clampCount(
    input?.children,
    BUSINESS_RULES.MIN_CHILDREN,
    BUSINESS_RULES.MAX_CHILDREN,
    BUSINESS_RULES.DEFAULT_CHILDREN
  );
  const infants = clampCount(
    input?.infants,
    BUSINESS_RULES.MIN_INFANTS,
    BUSINESS_RULES.MAX_INFANTS,
    BUSINESS_RULES.DEFAULT_INFANTS
  );

  const rawChildRatio = Number(passengerPricing?.childWithBedRatio);
  const childRatio = Number.isFinite(rawChildRatio) ? rawChildRatio : 0.85;
  const rawInfantFee = Number(passengerPricing?.infantFlatFee);
  const perInfantRate = Number.isFinite(rawInfantFee) ? rawInfantFee : 0;

  const perAdultRate =
    (Number(pkg?.basePriceQuad) || 0) +
    (Number(sharing?.priceAddon) || 0) +
    (Number(city?.addon) || 0);
  const perChildRate = Math.round(perAdultRate * childRatio);

  const adultsTotal = adults * perAdultRate;
  const childrenTotal = children * perChildRate;
  const infantsTotal = infants * perInfantRate;
  const grandTotal = adultsTotal + childrenTotal + infantsTotal;
  const totalPilgrims = adults + children + infants;
  const advanceAmount =
    (adults + children) * BUSINESS_RULES.BOOKING_ADVANCE_PER_PILGRIM;
  const groupDiscountEligible =
    adults + children >= BUSINESS_RULES.GROUP_DISCOUNT_THRESHOLD;

  return {
    pkg,
    sharing,
    city,
    month,
    counts: {
      adults,
      children,
      infants,
      totalPilgrims
    },
    rates: {
      perAdultRate,
      perChildRate,
      perInfantRate
    },
    totals: {
      adultsTotal,
      childrenTotal,
      infantsTotal,
      grandTotal,
      advanceAmount
    },
    groupDiscountEligible
  };
}

/**
 * Namespace wrapper matching PascalCase service naming convention.
 */
export const EstimatorService = Object.freeze({
  formatINR,
  clampCount,
  calculatePackageSharingRate,
  calculateUmrahEstimate
});
