import assert from "node:assert/strict";
import test from "node:test";
import { calculateMatch, parseNaturalLanguageQuery, profileWeights } from "./recommendations.js";

test("calculateMatch requires >= 65% factor confidence", () => {
  const lowConfidence = calculateMatch({ performance: 90 }, profileWeights.gaming);
  assert.equal(lowConfidence.match, null);
  assert.ok(lowConfidence.confidence < 65);

  const highConfidence = calculateMatch(
    { performance: 90, battery: 80, display: 85, value: 75, software: 70 },
    profileWeights.gaming,
  );
  assert.ok(highConfidence.match !== null && highConfidence.match >= 80);
  assert.equal(highConfidence.confidence, 95);
});

test("parseNaturalLanguageQuery extracts structured filters from natural queries", () => {
  const brands = ["Samsung", "Apple", "OnePlus", "Xiaomi"];
  const q1 = parseNaturalLanguageQuery("Samsung phones under 20000", brands);
  assert.equal(q1.brand, "Samsung");
  assert.equal(q1.priceMax, 20000);

  const q2 = parseNaturalLanguageQuery("Phones with 6000mAh battery", brands);
  assert.equal(q2.batteryMin, 6000);

  const q3 = parseNaturalLanguageQuery("5G phones with AMOLED display", brands);
  assert.equal(q3.network5g, true);
  assert.equal(q3.displayTech, "amoled");

  const q4 = parseNaturalLanguageQuery("iPhones with USB-C", brands);
  assert.equal(q4.os, "ios");
  assert.equal(q4.brand, "Apple");
});
