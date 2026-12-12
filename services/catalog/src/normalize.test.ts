import assert from "node:assert/strict";
import test from "node:test";
import {
  normalize5G,
  normalizeLifecycle,
  normalizePriceType,
  normalizeRetailAvailability,
  parseBatteryMah,
  parseChargingWatts,
  parseDisplayInches,
  parseRamGb,
  parseRefreshRateHz,
  parseStorageGb,
  parseWeightGrams,
} from "./normalize.js";

test("does not classify a 4G-only phone as 5G", () => {
  assert.equal(normalize5G("5G: Not Supported in India, 4G: Available Supported in India, 3G: Available"), "not_supported");
  assert.equal(normalize5G("No"), "not_supported");
  assert.equal(normalize5G("No 5G, 4G LTE"), "not_supported");
  assert.notEqual(normalize5G(undefined, undefined, "GSM / HSPA / LTE"), "supported");
});

test("recognizes explicit 5G support and valid 5G bands", () => {
  assert.equal(normalize5G("5G: Supported in India, 4G: Available"), "supported");
  assert.equal(normalize5G("Yes"), "supported");
  assert.equal(normalize5G("5G, LTE, HSPA"), "supported");
  assert.equal(normalize5G(undefined, "FDD N1 / N3 / N78"), "supported");
  assert.equal(normalize5G(undefined, undefined, "GSM / HSPA / LTE / 5G"), "supported");
});

test("preserves unknown network information", () => {
  assert.equal(normalize5G(undefined), "unknown");
  assert.equal(normalize5G(""), "unknown");
});

test("flags conflicting source information as unknown", () => {
  assert.equal(normalize5G("5G: Not Supported in India", "n78"), "unknown");
});

test("normalizes numerical hardware attributes safely", () => {
  assert.equal(parseRamGb("8 GB / 12 GB"), 12);
  assert.equal(parseRamGb("256 MB"), null);
  assert.equal(parseStorageGb("256 GB / 1 TB"), 1024);
  assert.equal(parseBatteryMah("5000 mAh"), 5000);
  assert.equal(parseRefreshRateHz("120"), 120);
  assert.equal(parseDisplayInches("6.78"), 6.78);
  assert.equal(parseChargingWatts("80W wired, PD"), 80);
  assert.equal(parseWeightGrams("204.5"), 204.5);
});

test("normalizes price types, lifecycle, and retail availability", () => {
  assert.equal(normalizePriceType(37999, "Catalogued India price; launch-price status unknown"), "historical_catalogue");
  assert.equal(normalizePriceType(29999, "India launch price, as labelled by source"), "official_launch");
  assert.equal(normalizePriceType(null, "Source price unavailable"), "unknown");
  assert.equal(normalizeLifecycle(2024, "2024-08-03", "GSMArena", "Not established"), "launched");
  assert.equal(normalizeRetailAvailability("Not established; historical models retained"), "unknown");
});
