/**
 * @fileoverview Pure WhatsApp message builder and wa.me URL generation service.
 * Supports English (en), Hindi (hi), and Urdu (ur).
 */

import { APP_CONFIG } from "../config/app.config.js";
import { formatINR } from "./estimator.service.js";

const DEFAULT_WHATSAPP_PHONE = "919405070008";

/**
 * Strips all non-digit characters from a phone number string.
 * @param {string | null | undefined} phone
 * @param {string} [fallback=DEFAULT_WHATSAPP_PHONE]
 * @returns {string}
 */
export function cleanPhoneNumber(phone, fallback = DEFAULT_WHATSAPP_PHONE) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits || fallback;
}

/**
 * Builds an encoded `https://wa.me/...` deep link URL.
 * @param {string} messageText
 * @param {string} [phoneNumber=APP_CONFIG.agency.whatsappNumber]
 * @returns {string}
 */
export function buildWhatsAppURL(
  messageText,
  phoneNumber = APP_CONFIG.agency.whatsappNumber
) {
  const cleanPhone = cleanPhoneNumber(phoneNumber);
  const safeMessage = typeof messageText === "string" ? messageText : String(messageText ?? "");
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(safeMessage)}`;
}

/**
 * Builds the localized general website WhatsApp inquiry message.
 * @param {string} [lang="en"]
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildGeneralInquiryMessage(lang = "en", agency = APP_CONFIG.agency) {
  const fullName = agency?.fullName || APP_CONFIG.agency.fullName;
  const messages = {
    en: `Assalamu Alaikum Haji Aslam Jamkhed (${fullName}), I visited your website and would like to enquire about your upcoming Hajj 2027 & Umrah packages.`,
    hi: `अस्सलामु अलैकुम हाजी असलम जामखेड (${fullName}), मैं आपकी वेबसाइट से हज 2027 और उमरा पैकेज के संबंध में जानकारी चाहता हूं।`,
    ur: `السلام علیکم حاجی اسلم جامکھیڈ (${fullName})، میں آپ کی ویب سائٹ دیکھ رہا ہوں اور حج ۲۰۲۷ اور عمرہ پیکیج کے متعلق معلومات چاہتا ہوں۔`
  };
  return messages[lang] || messages.en;
}

/**
 * Builds a general WhatsApp inquiry URL in the requested language.
 * @param {string} [lang="en"]
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildGeneralInquiryURL(lang = "en", agency = APP_CONFIG.agency) {
  return buildWhatsAppURL(
    buildGeneralInquiryMessage(lang, agency),
    agency?.whatsappNumber
  );
}

/**
 * Builds the localized WhatsApp message for a specific Umrah package card.
 * @param {Object} pkg
 * @param {Object} sharingObj
 * @param {number} calculatedPrice
 * @param {string} [lang="en"]
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildPackageMessage(
  pkg,
  sharingObj,
  calculatedPrice,
  lang = "en",
  agency = APP_CONFIG.agency
) {
  const contactName = agency?.contactPerson || agency?.fullName || APP_CONFIG.agency.contactPerson;
  const sharingLabel = sharingObj?.label || "Quad (4 Sharing)";
  const makkahDistance = pkg?.makkahHotel?.distance || "";
  const madinahDistance = pkg?.madinahHotel?.distance || "";
  const formattedPrice = formatINR(calculatedPrice);

  if (lang === "ur") {
    return (
      `السلام علیکم ${contactName}،\n\n` +
      `میں آپ کی ویب سائٹ پر عمرہ پیکیج دیکھ رہا ہوں اور درج ذیل پیکیج کے متعلق معلومات چاہتا ہوں:\n` +
      `• *پیکیج:* ${pkg?.title || ""} (${pkg?.duration || ""})\n` +
      `• *کمرے کی شیئرنگ:* ${sharingLabel}\n` +
      `• *ویب سائٹ ریٹ:* ${formattedPrice} فی کس\n` +
      `• *مکہ ہوٹل فاصلہ:* ${makkahDistance}\n` +
      `• *مدینہ ہوٹل فاصلہ:* ${madinahDistance}\n\n` +
      `براہِ کرم روانگی کی تاریخیں اور بکنگ کا طریقہ بتائیں۔`
    );
  }

  if (lang === "hi") {
    return (
      `अस्सलामु अलैकुम ${contactName},\n\n` +
      `मैं आपकी वेबसाइट से इस पैकेज के संबंध में जानकारी चाहता हूं:\n` +
      `• *पैकेज:* ${pkg?.title || ""} (${pkg?.duration || ""})\n` +
      `• *रूम शेयरिंग:* ${sharingLabel}\n` +
      `• *दिखाई गई दर:* ${formattedPrice} प्रति व्यक्ति\n` +
      `• *मक्का दूरी:* ${makkahDistance}\n` +
      `• *मदीना दूरी:* ${madinahDistance}\n\n` +
      `कृपया आगामी रवानगी की तारीखें और बुकिंग विवरण साझा करें।`
    );
  }

  return (
    `Assalamu Alaikum ${contactName},\n\n` +
    `I would like to enquire about:\n` +
    `• *Package:* ${pkg?.title || ""} (${pkg?.duration || ""})\n` +
    `• *Room Sharing:* ${sharingLabel}\n` +
    `• *Displayed Rate:* ${formattedPrice} per person\n` +
    `• *Makkah Distance:* ${makkahDistance}\n` +
    `• *Madinah Distance:* ${madinahDistance}\n\n` +
    `Please share upcoming batch departure dates and booking details.`
  );
}

/**
 * Builds the WhatsApp URL for a specific Umrah package card.
 * @param {Object} pkg
 * @param {Object} sharingObj
 * @param {number} calculatedPrice
 * @param {string} [lang="en"]
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildPackageWhatsAppURL(
  pkg,
  sharingObj,
  calculatedPrice,
  lang = "en",
  agency = APP_CONFIG.agency
) {
  return buildWhatsAppURL(
    buildPackageMessage(pkg, sharingObj, calculatedPrice, lang, agency),
    agency?.whatsappNumber
  );
}

/**
 * Builds the localized WhatsApp message for an itemized Cost Estimator quote.
 * @param {{
 *   pkg: Object,
 *   sharing: Object,
 *   city: Object,
 *   month: string,
 *   counts: { adults: number, children: number, infants: number },
 *   totals: { grandTotal: number }
 * }} quoteData
 * @param {string} [lang="en"]
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildEstimatorQuoteMessage(
  quoteData,
  lang = "en",
  agency = APP_CONFIG.agency
) {
  const contactName = agency?.contactPerson || agency?.fullName || APP_CONFIG.agency.contactPerson;
  const primaryDomain = agency?.primaryDomain || APP_CONFIG.agency.primaryDomain;
  const pkg = quoteData?.pkg || {};
  const sharing = quoteData?.sharing || {};
  const city = quoteData?.city || {};
  const monthVal = quoteData?.month || "";
  const adults = quoteData?.counts?.adults || 1;
  const children = quoteData?.counts?.children || 0;
  const infants = quoteData?.counts?.infants || 0;
  const grandTotalFormatted = formatINR(quoteData?.totals?.grandTotal || 0);

  if (lang === "ur") {
    return (
      `السلام علیکم ${contactName}،\n\n` +
      `میں نے آپ کی ویب سائٹ (${primaryDomain}) پر عمرہ کوٹیشن تیار کی ہے اور باضابطہ فائنل ریٹ چاہتا ہوں:\n\n` +
      `• *منتخب پیکیج:* ${pkg.title || ""} (${pkg.duration || ""})\n` +
      `• *کمرے کی شیئرنگ:* ${sharing.label || ""}\n` +
      `• *روانگی ہوائی اڈہ:* ${city.name || ""}\n` +
      `• *پسندیدہ بیچ:* ${monthVal}\n` +
      `• *زائرین:* ${adults} بڑے${children > 0 ? `، ${children} بچے` : ""}${infants > 0 ? `، ${infants} شیر خوار` : ""}\n` +
      `• *کل متوقع رقم:* ${grandTotalFormatted}\n\n` +
      `براہِ کرم سیٹوں کی دستیابی اور فیملی ڈسکاؤنٹ بتائیں۔`
    );
  }

  if (lang === "hi") {
    return (
      `अस्सलामु अलैकुम ${contactName},\n\n` +
      `मैंने आपकी वेबसाइट (${primaryDomain}) पर उमरा कोटेशन तैयार किया है:\n\n` +
      `• *पैकेज:* ${pkg.title || ""} (${pkg.duration || ""})\n` +
      `• *रूम शेयरिंग:* ${sharing.label || ""}\n` +
      `• *रवानगी हवाई अड्डा:* ${city.name || ""}\n` +
      `• *पसंदीदा महीना:* ${monthVal}\n` +
      `• *यात्री:* ${adults} वयस्क${children > 0 ? `, ${children} बच्चे` : ""}${infants > 0 ? `, ${infants} शिशु` : ""}\n` +
      `• *कुल अनुमानित खर्च:* ${grandTotalFormatted}\n\n` +
      `कृपया सीट उपलब्धता और परिवार छूट की पुष्टि करें।`
    );
  }

  return (
    `Assalamu Alaikum ${contactName},\n\n` +
    `I calculated an Umrah estimate on your website (${primaryDomain}) and would like your best official quote:\n\n` +
    `• *Selected Package:* ${pkg.title || ""} (${pkg.duration || ""})\n` +
    `• *Room Sharing:* ${sharing.label || ""}\n` +
    `• *Departure Airport:* ${city.name || ""}\n` +
    `• *Preferred Batch:* ${monthVal}\n` +
    `• *Travelers:* ${adults} Adult(s)${children > 0 ? `, ${children} Child(ren)` : ""}${
      infants > 0 ? `, ${infants} Infant(s)` : ""
    }\n` +
    `• *Website Estimated Total:* ${grandTotalFormatted}\n\n` +
    `Please confirm seat availability and any family/group discount.`
  );
}

/**
 * Builds the WhatsApp URL for an itemized Cost Estimator quote.
 * @param {Object} quoteData
 * @param {string} [lang="en"]
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildEstimatorQuoteURL(
  quoteData,
  lang = "en",
  agency = APP_CONFIG.agency
) {
  return buildWhatsAppURL(
    buildEstimatorQuoteMessage(quoteData, lang, agency),
    agency?.whatsappNumber
  );
}

/**
 * Builds the structured callback request WhatsApp message.
 * @param {{
 *   fullName: string,
 *   phone: string,
 *   city?: string,
 *   service?: string,
 *   pilgrims?: string,
 *   notes?: string
 * }} formData
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildCallbackMessage(formData, agency = APP_CONFIG.agency) {
  const agencyName = agency?.fullName || APP_CONFIG.agency.fullName;
  const fullName = formData?.fullName || "";
  const phone = formData?.phone || "";
  const city = formData?.city || "India";
  const service = formData?.service || "Deluxe Umrah Package";
  const pilgrims = formData?.pilgrims || "2";
  const notes = formData?.notes || "";

  return (
    `Assalamu Alaikum ${agencyName},\n\n` +
    `Please call me back regarding an Umrah/Hajj booking:\n` +
    `• *Name:* ${fullName}\n` +
    `• *Mobile:* ${phone}\n` +
    `• *City:* ${city}\n` +
    `• *Interested In:* ${service}\n` +
    `• *No. of Pilgrims:* ${pilgrims}\n` +
    (notes ? `• *Special Note:* ${notes}\n` : "") +
    `\nJazakAllah Khair.`
  );
}

/**
 * Builds the WhatsApp URL for a callback form submission.
 * @param {Object} formData
 * @param {Object} [agency=APP_CONFIG.agency]
 * @returns {string}
 */
export function buildCallbackWhatsAppURL(formData, agency = APP_CONFIG.agency) {
  return buildWhatsAppURL(
    buildCallbackMessage(formData, agency),
    agency?.whatsappNumber
  );
}

export const WhatsAppService = Object.freeze({
  cleanPhoneNumber,
  buildWhatsAppURL,
  buildGeneralInquiryMessage,
  buildGeneralInquiryURL,
  buildPackageMessage,
  buildPackageWhatsAppURL,
  buildEstimatorQuoteMessage,
  buildEstimatorQuoteURL,
  buildCallbackMessage,
  buildCallbackWhatsAppURL
});
