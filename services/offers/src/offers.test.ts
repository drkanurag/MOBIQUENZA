import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePricePosition, evaluatePurchaseTiming } from "./pricing.js";

test("evaluatePricePosition returns insufficient_history when fewer than 3 observations exist", () => {
  const res = evaluatePricePosition(29999, [29999, 31999]);
  assert.equal(res.verdict, "insufficient_history");
});

test("evaluatePricePosition identifies good_time_to_buy, near_average, and historically_high", () => {
  const history = [25000, 27000, 28000, 30000];
  assert.equal(evaluatePricePosition(25500, history).verdict, "good_time_to_buy");
  assert.equal(evaluatePricePosition(27500, history).verdict, "near_average");
  assert.equal(evaluatePricePosition(31000, history).verdict, "historically_high");
});

test("evaluatePurchaseTiming requires fresh offer, >= 10 observations, and >= 30 days", () => {
  const prices = [25000, 26000, 27000, 27500, 28000, 28500, 29000, 29500, 30000, 31000];
  assert.equal(
    evaluatePurchaseTiming({ currentPrice: 25200, historicalPrices: prices, observedDays: 45, currentOfferFresh: false }).verdict,
    "insufficient_data",
  );
  assert.equal(
    evaluatePurchaseTiming({ currentPrice: 25200, historicalPrices: prices, observedDays: 45, currentOfferFresh: true }).verdict,
    "near_historical_low",
  );
  assert.equal(
    evaluatePurchaseTiming({ currentPrice: 33000, historicalPrices: prices, observedDays: 45, currentOfferFresh: true }).verdict,
    "above_historical_median",
  );
});
