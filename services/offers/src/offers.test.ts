import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePricePosition } from "./pricing.js";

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
