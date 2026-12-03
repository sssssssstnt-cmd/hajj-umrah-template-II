import test from "node:test";
import assert from "node:assert/strict";

import { ENV } from "../js/config/env.js";
import { APP_CONFIG, BUSINESS_RULES } from "../js/config/app.config.js";
import { ErrorHandler, escapeHTML, setSafeInlineMarkup } from "../js/core/ErrorHandler.js";
import { EventBus, EVENTS } from "../js/core/EventBus.js";
import { AppStore } from "../js/core/AppStore.js";
import {
  EstimatorService,
  calculatePackageSharingRate,
  calculateUmrahEstimate,
  formatINR
} from "../js/services/estimator.service.js";
import {
  WhatsAppService,
  buildCallbackWhatsAppURL,
  buildEstimatorQuoteURL,
  buildGeneralInquiryURL,
  buildPackageWhatsAppURL,
  buildWhatsAppURL,
  cleanPhoneNumber
} from "../js/services/whatsapp.service.js";
import {
  ValidationService,
  clampInteger,
  validateCallbackForm,
  validatePhoneNumber
} from "../js/services/validation.service.js";
import { ApiClient, ApiError } from "../js/api/ApiClient.js";
import { I18nLoader, SUPPORTED_LANGUAGES } from "../js/i18n/I18nLoader.js";

test("Environment and Business Config invariants", () => {
  assert.equal(Object.isFrozen(ENV), true);
  assert.equal(Object.isFrozen(APP_CONFIG), true);
  assert.equal(Object.isFrozen(APP_CONFIG.agency), true);
  assert.equal(ENV.API_MODE, "mock");
  assert.equal(APP_CONFIG.umrahPackages.length, 4);
  assert.equal(BUSINESS_RULES.GROUP_DISCOUNT_THRESHOLD, 4);
});

test("EstimatorService: formatINR handles edge cases", () => {
  assert.equal(formatINR(78000), "₹78,000");
  assert.equal(formatINR(138000), "₹1,38,000");
  assert.equal(formatINR(750000), "₹7,50,000");
  assert.equal(formatINR(0), "₹0");
  assert.equal(formatINR(-1500), "-₹1,500");
  assert.equal(formatINR(NaN), "₹0");
  assert.equal(formatINR(Infinity), "₹0");
  assert.equal(formatINR(null), "₹0");
  assert.equal(formatINR("95000.6"), "₹95,001");
});

test("EstimatorService: room sharing deltas and family calculations", () => {
  const deluxe = APP_CONFIG.umrahPackages.find((p) => p.id === "deluxe-umrah");
  assert.ok(deluxe);

  const quadRate = calculatePackageSharingRate(deluxe, "quad");
  assert.equal(quadRate.effectivePrice, 95000);

  const tripleRate = calculatePackageSharingRate(deluxe, "triple");
  assert.equal(tripleRate.effectivePrice, 104000);

  const doubleRate = calculatePackageSharingRate(deluxe, "double");
  assert.equal(doubleRate.effectivePrice, 113500);

  const fallbackRate = calculatePackageSharingRate(deluxe, "nonexistent");
  assert.equal(fallbackRate.effectivePrice, 95000);

  // 2 adults, 1 child, 1 infant, deluxe triple from hyderabad (+2000)
  // perAdult = 95000 + 9000 + 2000 = 106000
  // perChild = Math.round(106000 * 0.85) = 90100
  // perInfant = 19500
  // grandTotal = 212000 + 90100 + 19500 = 321600
  // advance = (2 + 1) * 20000 = 60000
  // groupDiscountEligible: 2 + 1 = 3 < 4 => false
  const est = calculateUmrahEstimate({
    packageId: "deluxe-umrah",
    sharingId: "triple",
    cityId: "hyderabad",
    adults: 2,
    children: 1,
    infants: 1
  });

  assert.equal(est.rates.perAdultRate, 106000);
  assert.equal(est.rates.perChildRate, 90100);
  assert.equal(est.rates.perInfantRate, 19500);
  assert.equal(est.totals.grandTotal, 321600);
  assert.equal(est.totals.advanceAmount, 60000);
  assert.equal(est.counts.totalPilgrims, 4);
  assert.equal(est.groupDiscountEligible, false);

  // Group discount triggers at 4+ (adults + children)
  const groupEst = EstimatorService.calculateUmrahEstimate({
    packageId: "economy-umrah",
    sharingId: "quad",
    cityId: "mumbai",
    adults: 3,
    children: 1,
    infants: 0
  });
  assert.equal(groupEst.groupDiscountEligible, true);

  // Boundary clamping & unknown IDs fallback cleanly
  const clamped = calculateUmrahEstimate({
    packageId: "missing",
    sharingId: "missing",
    cityId: "missing",
    adults: 0,
    children: -5,
    infants: 999
  });
  assert.equal(clamped.pkg.id, "economy-umrah");
  assert.equal(clamped.sharing.id, "quad");
  assert.equal(clamped.city.id, "mumbai");
  assert.equal(clamped.counts.adults, 1);
  assert.equal(clamped.counts.children, 0);
  assert.equal(clamped.counts.infants, BUSINESS_RULES.MAX_INFANTS);
});

test("WhatsAppService: builds encoded multilingual wa.me URLs", () => {
  assert.equal(cleanPhoneNumber("+91 94050 70008"), "919405070008");
  assert.equal(cleanPhoneNumber("", "919405070008"), "919405070008");

  const rawUrl = buildWhatsAppURL("Salam & Test", "+91 94050-70008");
  assert.equal(rawUrl, "https://wa.me/919405070008?text=Salam%20%26%20Test");

  for (const lang of SUPPORTED_LANGUAGES) {
    const genUrl = buildGeneralInquiryURL(lang);
    assert.ok(genUrl.startsWith("https://wa.me/919405070008?text="));

    const pkgUrl = buildPackageWhatsAppURL(
      APP_CONFIG.umrahPackages[0],
      APP_CONFIG.sharingTypes.double,
      96500,
      lang
    );
    assert.ok(pkgUrl.startsWith("https://wa.me/919405070008?text="));
    const decoded = decodeURIComponent(pkgUrl.split("?text=")[1]);
    assert.ok(decoded.includes("96,500"));

    const quote = calculateUmrahEstimate({
      packageId: "economy-umrah",
      adults: 2,
      children: 1,
      infants: 1
    });
    const estUrl = buildEstimatorQuoteURL(quote, lang);
    assert.ok(estUrl.startsWith("https://wa.me/919405070008?text="));
  }

  const cbUrl = WhatsAppService.buildCallbackWhatsAppURL({
    fullName: "Irfan",
    phone: "9876543210",
    city: "Pune",
    service: "Economy Umrah",
    pilgrims: "2 Persons",
    notes: "Wheelchair needed"
  });
  const cbDecoded = decodeURIComponent(cbUrl.split("?text=")[1]);
  assert.ok(cbDecoded.includes("Irfan"));
  assert.ok(cbDecoded.includes("Wheelchair needed"));
});

test("ValidationService: validates phone, callback form, and steppers", () => {
  assert.equal(validatePhoneNumber("").valid, false);
  assert.equal(validatePhoneNumber("12345").valid, false);
  assert.equal(validatePhoneNumber("123456789012345").valid, false);
  assert.equal(validatePhoneNumber("98765 43210").valid, true);
  assert.equal(validatePhoneNumber("+91-9876543210").digits, "919876543210");

  const invalidForm = validateCallbackForm({ fullName: "   ", phone: "123", city: "" });
  assert.equal(invalidForm.valid, false);
  assert.equal(invalidForm.firstInvalidField, "fullName");
  assert.ok(invalidForm.errors.phone);
  assert.ok(invalidForm.errors.city);

  const validForm = ValidationService.validateCallbackForm({
    fullName: "  Amina Begum  ",
    phone: "+91 98765 43210",
    city: "  Jamkhed ",
    notes: ""
  });
  assert.equal(validForm.valid, true);
  assert.equal(validForm.sanitized.fullName, "Amina Begum");
  assert.equal(validForm.sanitized.cleanPhone, "919876543210");
  assert.equal(validForm.sanitized.city, "Jamkhed");

  assert.equal(clampInteger("abc", 1, 30, 2), 2);
  assert.equal(clampInteger("999", 1, 30, 2), 30);
  assert.equal(clampInteger("-5", 0, 15, 0), 0);
});

test("ErrorHandler: escaping, safe storage, safe URL, and boundary wrappers", () => {
  const errHandler = new ErrorHandler({ debug: false });

  assert.equal(
    escapeHTML(`<script>alert("xss")</script>&'`),
    "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&amp;&#039;"
  );

  // Storage fallback when window is undefined in Node
  assert.equal(errHandler.safeStorageGet("missing", "en"), "en");
  assert.equal(errHandler.safeStorageSet("missing", "hi"), false);

  // Safe execution catches thrown errors
  const syncVal = errHandler.safeExecute(() => {
    throw new Error("boom");
  }, "fallback", "TestSync");
  assert.equal(syncVal, "fallback");
  assert.equal(errHandler.history.length > 0, true);

  // Safe URL blocks javascript: protocol
  const blockedProto = errHandler.safeOpenExternalURL("javascript:alert(1)");
  assert.equal(blockedProto.validUrl, false);
  assert.equal(blockedProto.opened, false);

  const safeWa = errHandler.safeOpenExternalURL("https://wa.me/919405070008?text=Salam");
  assert.equal(safeWa.validUrl, true);
});

test("EventBus and AppStore reactive behavior & error isolation", () => {
  const errHandler = new ErrorHandler({ debug: false });
  const bus = new EventBus(errHandler);

  let secondCalled = false;
  bus.on("test:evt", () => {
    throw new Error("listener error");
  });
  bus.on("test:evt", (payload) => {
    secondCalled = payload === 42;
  });
  bus.emit("test:evt", 42);
  assert.equal(secondCalled, true);

  const store = new AppStore({ eventBus: bus, errorHandler: errHandler });
  assert.equal(store.getState().currentLang, "en");
  assert.equal(store.getState().journeyMode, "umrah");
  assert.equal(store.getState().splashCompleted, false);

  let langEvents = 0;
  let sharingEvents = 0;
  store.subscribe(() => {
    langEvents += 1;
  }, ["currentLang"]);
  store.subscribe(() => {
    sharingEvents += 1;
  }, ["sharingState"]);

  store.setLanguage("ur");
  assert.equal(store.getState().currentLang, "ur");
  assert.equal(langEvents, 1);
  assert.equal(sharingEvents, 0);

  // Invalid language falls back to "en"
  store.setLanguage("fr");
  assert.equal(store.getState().currentLang, "en");

  store.setPackageSharing("deluxe-umrah", "double");
  assert.equal(store.getState().sharingState["deluxe-umrah"], "double");
  assert.equal(sharingEvents, 1);

  store.updateEstimatorInput({ adults: 5, cityId: "delhi" });
  assert.equal(store.getState().estimatorInput.adults, 5);
  assert.equal(store.getState().estimatorInput.cityId, "delhi");

  store.setSplashCompleted(true);
  assert.equal(store.getState().splashCompleted, true);
});

test("ApiClient: mock endpoints and REST transport error handling", async () => {
  const errHandler = new ErrorHandler({ debug: false });
  const client = new ApiClient({ mode: "mock", errorHandler: errHandler });

  const allPkgs = await client.getPackages();
  assert.equal(allPkgs.ok, true);
  assert.equal(allPkgs.meta.source, "mock");
  assert.equal(allPkgs.data.length, 4);

  // Returned clone does not mutate APP_CONFIG
  allPkgs.data[0].basePriceQuad = 1;
  assert.equal(APP_CONFIG.umrahPackages[0].basePriceQuad, 78000);

  const featured = await client.getPackages({ featured: true });
  assert.equal(featured.data.length, 1);
  assert.equal(featured.data[0].id, "deluxe-umrah");

  const inq = await client.submitInquiry({
    fullName: "Test User",
    phone: "9876543210",
    city: "Mumbai"
  });
  assert.equal(inq.ok, true);
  assert.ok(inq.data.inquiryId.startsWith("INQ-"));

  const booking = await client.submitBooking({ packageId: "deluxe-umrah", adults: 2 });
  assert.equal(booking.ok, true);
  assert.ok(booking.data.bookingRef.startsWith("UMM-"));

  await assert.rejects(() => client.submitInquiry(null), ApiError);

  // REST mode with simulated HTTP 500
  const failingRest = new ApiClient({
    mode: "rest",
    baseUrl: "https://api.example.com/v1",
    errorHandler: errHandler,
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      headers: { get: () => "application/json" },
      json: async () => ({ code: "SERVER_ERR", message: "Backend unavailable" })
    })
  });
  await assert.rejects(() => failingRest.getPackages(), (err) => {
    return err instanceof ApiError && err.status === 500 && err.code === "SERVER_ERR";
  });
});

test("I18nLoader: full key coverage across EN, HI, UR and RTL checks", () => {
  const i18n = new I18nLoader();
  assert.equal(i18n.isRTL("ur"), true);
  assert.equal(i18n.isRTL("en"), false);
  assert.equal(i18n.isRTL("hi"), false);
  assert.equal(i18n.normalizeLanguage("invalid"), "en");

  // Verify every English translation key exists in hi, ur
  const enDict = i18n.dictionaries.en;
  const collectKeys = (obj, prefix = "") => {
    const keys = [];
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        keys.push(...collectKeys(v, path));
      } else {
        keys.push(path);
      }
    }
    return keys;
  };

  const enKeys = collectKeys(enDict);
  for (const lang of ["hi", "ur"]) {
    for (const keyPath of enKeys) {
      const val = i18n.getTranslation(keyPath, lang);
      assert.ok(
        val !== "" && val !== undefined && val !== null,
        `Missing translation for ${lang}.${keyPath}`
      );
    }
  }

  // Localized package merge
  const locPkgUr = i18n.getLocalizedPackage(APP_CONFIG.umrahPackages[1], "ur");
  assert.notEqual(locPkgUr.title, APP_CONFIG.umrahPackages[1].title);
  assert.equal(locPkgUr.basePriceQuad, 95000);
});

test("Regression checks: Validation phone chars, Estimator zero ratio, ErrorHandler markup & numbers", () => {
  // Reject non-phone letters mixed with 10 digits
  const letterPhone = validatePhoneNumber("abc9876543210xyz");
  assert.equal(letterPhone.valid, false);
  assert.equal(letterPhone.errorCode, "PHONE_INVALID_CHARS");

  // Accept parentheses formatting matching HTML5 pattern
  const parenPhone = validatePhoneNumber("(987) 654-3210");
  assert.equal(parenPhone.valid, true);
  assert.equal(parenPhone.digits, "9876543210");

  // Consolidated clampCount === clampInteger
  assert.equal(EstimatorService.clampCount, clampInteger);

  // Explicit childWithBedRatio: 0 is respected (not replaced by 0.85 fallback)
  const zeroChildEst = calculateUmrahEstimate(
    { packageId: "economy-umrah", adults: 1, children: 2, infants: 0 },
    { ...APP_CONFIG, passengerPricing: { childWithBedRatio: 0, infantFlatFee: 19500 } }
  );
  assert.equal(zeroChildEst.rates.perChildRate, 0);
  assert.equal(zeroChildEst.totals.childrenTotal, 0);

  // escapeHTML handles numbers and nullish inputs
  assert.equal(escapeHTML(95000), "95000");
  assert.equal(escapeHTML(0), "0");
  assert.equal(escapeHTML(null), "");
  assert.equal(escapeHTML(undefined), "");

  // setSafeInlineMarkup renders <strong>/<em> safely without innerHTML and neutralizes XSS
  const fakeElements = [];
  const prevDoc = globalThis.document;
  const makeFakeNode = (tagName) => ({
    tagName,
    children: [],
    _text: "",
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    set textContent(v) {
      this._text = String(v);
      this.children = [];
    },
    get textContent() {
      return this._text + this.children.map((c) => c.textContent ?? c.nodeValue ?? "").join("");
    }
  });
  globalThis.document = {
    createDocumentFragment: () => makeFakeNode("#fragment"),
    createElement: (tag) => {
      const el = makeFakeNode(tag);
      fakeElements.push(el);
      return el;
    },
    createTextNode: (txt) => ({ nodeValue: String(txt) })
  };

  try {
    const target = makeFakeNode("div");
    setSafeInlineMarkup(target, "<strong>4+</strong> & <em>Family</em> <img src=x onerror=alert(1)>");
    assert.equal(fakeElements.map((e) => e.tagName).join(","), "strong,em");
    assert.equal(target.textContent, "4+ & Family <img src=x onerror=alert(1)>");

    // Preserves literal '<' and '>' when no <strong>/<em> tags exist
    const literalTarget = makeFakeNode("span");
    setSafeInlineMarkup(literalTarget, "Ages <2 yrs > 0");
    assert.equal(literalTarget.textContent, "Ages <2 yrs > 0");
  } finally {
    globalThis.document = prevDoc;
  }
});

test("ApiClient: Firebase adapter endpoints, null filters, case-insensitive headers & invalid JSON", async () => {
  const errHandler = new ErrorHandler({ debug: false });

  // Null filters should not throw
  const mockClient = new ApiClient({ mode: "mock", errorHandler: errHandler });
  const nullFilterRes = await mockClient.getPackages(null);
  assert.equal(nullFilterRes.ok, true);
  assert.equal(nullFilterRes.data.length, 4);

  // Firebase adapter across all 6 endpoints
  const fbClient = new ApiClient({
    mode: "firebase",
    errorHandler: errHandler,
    firebaseAdapter: {
      getPackages: async () => [{ id: "fb-pkg" }],
      getHajjPackage: async () => ({ id: "fb-hajj" }),
      getSpecialServices: async () => [{ id: "fb-srv" }],
      getDocumentsAndFaqs: async () => ({ documentsRequired: [], faqs: [] }),
      submitInquiry: async (p) => ({ id: "FB-INQ", city: p.city }),
      submitBooking: async (p) => ({ id: "FB-BKG", packageId: p.packageId })
    }
  });

  assert.equal((await fbClient.getPackages()).meta.source, "firebase");
  assert.equal((await fbClient.getHajjPackage()).data.id, "fb-hajj");
  assert.equal((await fbClient.getSpecialServices()).data[0].id, "fb-srv");
  assert.equal((await fbClient.getDocumentsAndFaqs()).meta.source, "firebase");
  assert.equal((await fbClient.submitInquiry({ fullName: "A", phone: "9876543210" })).data.id, "FB-INQ");
  assert.equal((await fbClient.submitBooking({ packageId: "x" })).data.id, "FB-BKG");

  // Unimplemented Firebase adapter throws 501 ApiError instead of falling back silently
  const brokenFb = new ApiClient({ mode: "firebase", errorHandler: errHandler });
  await assert.rejects(() => brokenFb.getSpecialServices(), (err) => {
    return err instanceof ApiError && err.status === 501 && err.code === "FIREBASE_ADAPTER_UNAVAILABLE";
  });

  // REST case-insensitive Content-Type + invalid JSON error normalization
  const badJsonRest = new ApiClient({
    mode: "rest",
    baseUrl: "https://api.example.com/v1",
    errorHandler: errHandler,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => "Application/JSON; charset=utf-8" },
      text: async () => "{bad-json"
    })
  });
  await assert.rejects(() => badJsonRest.getPackages(), (err) => {
    return err instanceof ApiError && err.code === "INVALID_JSON";
  });

  // REST 204 No Content succeeds cleanly
  const noContentRest = new ApiClient({
    mode: "rest",
    baseUrl: "https://api.example.com/v1",
    errorHandler: errHandler,
    fetchImpl: async () => ({
      ok: true,
      status: 204,
      headers: { get: () => "Application/JSON" },
      text: async () => ""
    })
  });
  const res204 = await noContentRest.getPackages();
  assert.equal(res204.ok, true);
  assert.equal(res204.data, null);
});
