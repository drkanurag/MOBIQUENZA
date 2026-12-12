import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { loadCatalogDataset, makePhoneSlug, normalize5G } from "./import-data.js";

const dataDirectory = fileURLToPath(new URL("../data/", import.meta.url));

test("loads the supplied catalog and keeps all specification references intact", () => {
  const dataset = loadCatalogDataset(dataDirectory);
  const phoneIds = new Set(dataset.phones.map((phone) => phone.phone_id));

  assert.equal(dataset.phones.length, 1330);
  assert.equal(dataset.specifications.length, 63807);
  assert.equal(dataset.reviewCandidates.length, 275);
  assert.equal(dataset.coverage.length, 22);
  assert.ok(dataset.phones.every((phone) => Number(phone.launch_year) >= 2022));
  assert.ok(dataset.specifications.every((specification) => phoneIds.has(specification.phone_id)));
  assert.ok(dataset.phones.every((phone) => phone.market_availability_status.includes("Not established")));
  assert.equal(
    dataset.phones.filter((phone) => Boolean(phone.photo_url)).length,
    dataset.phones.length,
    "every catalogued phone has a product photo URL",
  );
});

test("source IDs keep product slugs unique when brand and model names collide", () => {
  const dataset = loadCatalogDataset(dataDirectory);
  const slugs = dataset.phones.map(makePhoneSlug);

  assert.equal(new Set(slugs).size, dataset.phones.length);
});

test("normalizes 5G support without false positives", () => {
  assert.equal(normalize5G("5G: Not Supported in India", "N1 / N3"), "unknown");
  assert.equal(normalize5G("5G: Not Supported in India", ""), "not_supported");
  assert.equal(normalize5G("5G: Supported", ""), "supported");
  assert.equal(normalize5G("4G Only", ""), "unknown");
  assert.equal(normalize5G("5G, 4G", "N78"), "supported");
});
