/**
 * @fileoverview Pure input sanitization and validation service for phone numbers,
 * callback forms, and integer steppers. Zero DOM dependencies.
 */

const MIN_PHONE_DIGITS = 10;
const MAX_PHONE_DIGITS = 14;
const MAX_NAME_LENGTH = 80;
const MAX_CITY_LENGTH = 60;
const MAX_NOTES_LENGTH = 400;

/**
 * Trims and safely truncates string input.
 * @param {unknown} value
 * @param {number} [maxLength=500]
 * @returns {string}
 */
export function sanitizeText(value, maxLength = 500) {
  if (value === null || value === undefined) return "";
  const trimmed = String(value).trim();
  return maxLength > 0 ? trimmed.slice(0, maxLength) : trimmed;
}

/**
 * Parses and clamps an integer within `[min, max]`.
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
export function clampInteger(value, min, max, fallback) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (Number.isNaN(parsed)) {
    return Math.min(max, Math.max(min, fallback));
  }
  return Math.min(max, Math.max(min, parsed));
}

/**
 * Validates a mobile / WhatsApp phone number.
 * Accepts 10 to 14 digits after stripping spaces, hyphens, parentheses, and `+`.
 * @param {unknown} rawPhone
 * @returns {{
 *   valid: boolean,
 *   digits: string,
 *   errorCode: string | null,
 *   message: string | null
 * }}
 */
export function validatePhoneNumber(rawPhone) {
  const raw = sanitizeText(rawPhone, 24);
  if (raw && /[^\d+\-\s().]/.test(raw)) {
    return {
      valid: false,
      digits: raw.replace(/\D/g, ""),
      errorCode: "PHONE_INVALID_CHARS",
      message: "Please enter a valid 10-digit mobile number so we can reach you on WhatsApp."
    };
  }
  const digits = raw.replace(/\D/g, "");

  if (!digits) {
    return {
      valid: false,
      digits: "",
      errorCode: "PHONE_REQUIRED",
      message: "Please enter a valid 10-digit mobile number so we can reach you on WhatsApp."
    };
  }

  if (digits.length < MIN_PHONE_DIGITS || digits.length > MAX_PHONE_DIGITS) {
    return {
      valid: false,
      digits,
      errorCode: "PHONE_INVALID_LENGTH",
      message: "Please enter a valid 10-digit mobile number so we can reach you on WhatsApp."
    };
  }

  return {
    valid: true,
    digits,
    errorCode: null,
    message: null
  };
}

/**
 * Validates and normalizes the callback request form payload.
 * @param {{
 *   fullName?: unknown,
 *   phone?: unknown,
 *   city?: unknown,
 *   service?: unknown,
 *   pilgrims?: unknown,
 *   notes?: unknown
 * }} [rawInput={}]
 * @param {{ requireCity?: boolean }} [options={}]
 * @returns {{
 *   valid: boolean,
 *   errors: Record<string, string>,
 *   firstInvalidField: string | null,
 *   firstErrorMessage: string | null,
 *   sanitized: {
 *     fullName: string,
 *     phone: string,
 *     cleanPhone: string,
 *     city: string,
 *     service: string,
 *     pilgrims: string,
 *     notes: string
 *   }
 * }}
 */
export function validateCallbackForm(rawInput = {}, options = {}) {
  const requireCity = options.requireCity !== undefined ? Boolean(options.requireCity) : true;

  const fullName = sanitizeText(rawInput?.fullName, MAX_NAME_LENGTH);
  const rawPhone = sanitizeText(rawInput?.phone, 24);
  const city = sanitizeText(rawInput?.city, MAX_CITY_LENGTH);
  const service = sanitizeText(rawInput?.service, 140) || "Deluxe Umrah Package";
  const pilgrims = sanitizeText(rawInput?.pilgrims, 80) || "2";
  const notes = sanitizeText(rawInput?.notes, MAX_NOTES_LENGTH);

  const errors = {};
  let firstInvalidField = null;

  if (!fullName) {
    errors.fullName = "Please enter your full name.";
    firstInvalidField = "fullName";
  }

  const phoneCheck = validatePhoneNumber(rawPhone);
  if (!phoneCheck.valid) {
    errors.phone = phoneCheck.message;
    if (!firstInvalidField) firstInvalidField = "phone";
  }

  if (requireCity && !city) {
    errors.city = "Please enter your city.";
    if (!firstInvalidField) firstInvalidField = "city";
  }

  const valid = Object.keys(errors).length === 0;
  const firstErrorMessage = firstInvalidField ? errors[firstInvalidField] : null;

  return {
    valid,
    errors,
    firstInvalidField,
    firstErrorMessage,
    sanitized: {
      fullName,
      phone: rawPhone,
      cleanPhone: phoneCheck.digits,
      city: city || "India",
      service,
      pilgrims,
      notes
    }
  };
}

export const ValidationService = Object.freeze({
  sanitizeText,
  clampInteger,
  validatePhoneNumber,
  validateCallbackForm
});
