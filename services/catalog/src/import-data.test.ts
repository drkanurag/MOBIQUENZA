import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { importCatalogDataset, loadCatalogDataset, makePhoneSlug, normalize5G } from "./import-data.js";
import type { Pool } from "pg";

const dataDirectory = fileURLToPath(new URL("../data/", import.meta.url));

test("loads the supplied catalog and keeps all specification references intact", () => {
  const dataset = loadCatalogDataset(dataDirectory);
  const phoneIds = new Set(dataset.phones.map((phone) => phone.phone_id));

  assert.ok(dataset.phones.length >= 1330);
  assert.ok(dataset.specifications.length >= 63807);
  assert.ok(dataset.reviewCandidates.length >= 275);
  assert.ok(dataset.coverage.length >= 22);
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

test("catalog refresh preserves customer reviews, slugs, and never deletes phones", async () => {
  const executedSql: string[] = [];
  const existingSlug = "samsung-galaxy-custom-legacy-slug";
  const mockClient = {
    async query(sql: string) {
      executedSql.push(sql);
      if (sql.includes("pg_try_advisory_lock")) {
        return { rows: [{ locked: true }], rowCount: 1 };
      }
      if (sql.includes("SELECT source_phone_id, slug FROM phones")) {
        return {
          rows: [{ source_phone_id: "samsung_galaxy_s24_ultra_5g_2024", slug: existingSlug }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const mockPool = {
    async query(sql: string) {
      if (sql.includes("SELECT checksum FROM catalog_import_state")) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    },
    async connect() {
      return mockClient;
    },
  } as unknown as Pool;

  const result = await importCatalogDataset(mockPool, dataDirectory);
  assert.equal(result.imported, true);
  assert.ok(!executedSql.some((sql) => /DELETE\s+FROM\s+phones/i.test(sql)));
  assert.ok(executedSql.some((sql) => /ON CONFLICT \(source_phone_id\)/i.test(sql)));
  assert.ok(executedSql.some((sql) => /SET catalog_active = FALSE/i.test(sql)));
});
