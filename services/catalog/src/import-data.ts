import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import type { Pool, PoolClient } from "pg";
import {
  normalize5G,
  normalizeEsim,
  normalizeExpandableStorage,
  normalizeHeadphoneJack,
  normalizeLifecycle,
  normalizeNfc,
  normalizeOis,
  normalizePriceType,
  normalizeRetailAvailability,
  normalizeReverseCharging,
  normalizeWaterResistance,
  normalizeWirelessCharging,
  parseBatteryMah,
  parseChargingWatts,
  parseDisplayInches,
  parseRamGb,
  parseRefreshRateHz,
  parseStorageGb,
  parseWeightGrams,
} from "./normalize.js";

const SCHEMA_IMPORT_VERSION = "v5";

export function hashSpecificationValue(value: string): string {
  return createHash("sha256")
    .update(value.trim().replace(/\s+/g, " "))
    .digest("hex");
}

type CsvRow = Record<string, string>;

type PhoneRow = CsvRow & {
  phone_id: string;
  brand: string;
  model: string;
  india_launch_date: string;
  launch_year: string;
  launch_date_evidence: string;
  model_scope: string;
  price_inr: string;
  price_basis: string;
  price_information: string;
  market_availability_status: string;
  source: string;
  source_url: string;
  manufacturer_reference_urls: string;
  checked_as_of: string;
};

type SpecificationRow = CsvRow & {
  phone_id: string;
  specification: string;
  value: string;
  source_url: string;
};

type ReviewCandidateRow = CsvRow & {
  model: string;
  catalogue_year: string;
  launch_date_text: string;
  reason: string;
  source_url: string;
};

type CoverageRow = CsvRow & {
  record_type: string;
  subject: string;
  detail: string;
  year: string;
  included_models: string;
  catalogue_source: string;
  source_models: string;
};

export type CatalogDataset = {
  phones: PhoneRow[];
  specifications: SpecificationRow[];
  reviewCandidates: ReviewCandidateRow[];
  coverage: CoverageRow[];
  checksum: string;
};

export { normalize5G, type SupportStatus as Network5GStatus } from "./normalize.js";

const requiredColumns = {
  "phones.csv": [
    "phone_id", "brand", "model", "india_launch_date", "launch_year",
    "launch_date_evidence", "model_scope", "price_inr", "price_basis",
    "price_information", "market_availability_status", "source", "source_url",
    "manufacturer_reference_urls", "checked_as_of",
  ],
  "specifications.csv": ["phone_id", "specification", "value", "source_url"],
  "review_candidates.csv": ["model", "catalogue_year", "launch_date_text", "reason", "source_url"],
  "coverage.csv": ["record_type", "subject", "detail", "year", "included_models", "catalogue_source", "source_models"],
} as const;

function parseCsv<T extends CsvRow>(contents: Buffer, fileName: keyof typeof requiredColumns): T[] {
  const rows = parse(contents, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as T[];
  const missingColumns = requiredColumns[fileName].filter((column) => !Object.hasOwn(rows[0] ?? {}, column));
  if (missingColumns.length) {
    throw new Error(`${fileName} is missing required columns: ${missingColumns.join(", ")}`);
  }
  if (rows.length === 0) throw new Error(`${fileName} contains no data rows`);
  return rows;
}

function requireText(value: string | undefined, field: string, rowNumber: number): string {
  if (!value?.trim()) throw new Error(`Row ${rowNumber} is missing ${field}`);
  return value.trim();
}

function validateHttpUrl(value: string, context: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${context} must be a valid HTTP(S) URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${context} must be a valid HTTP(S) URL`);
  }
}

function validateDataset(
  phones: PhoneRow[],
  specifications: SpecificationRow[],
  reviewCandidates: ReviewCandidateRow[],
  coverage: CoverageRow[],
): void {
  const phoneIds = new Set<string>();
  for (const [index, phone] of phones.entries()) {
    const rowNumber = index + 2;
    for (const field of ["phone_id", "brand", "model", "launch_year", "source", "source_url"] as const) {
      requireText(phone[field], field, rowNumber);
    }
    if (phoneIds.has(phone.phone_id)) throw new Error(`Duplicate phone_id ${phone.phone_id} in phones.csv`);
    phoneIds.add(phone.phone_id);

    const year = Number(phone.launch_year);
    if (!Number.isInteger(year) || year < 2022 || year > 9999) {
      throw new Error(`Invalid launch_year for ${phone.phone_id}: ${phone.launch_year}`);
    }
    if (phone.india_launch_date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(phone.india_launch_date)) {
        throw new Error(`Invalid india_launch_date for ${phone.phone_id}: ${phone.india_launch_date}`);
      }
      const date = new Date(`${phone.india_launch_date}T00:00:00Z`);
      if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== phone.india_launch_date) {
        throw new Error(`Invalid india_launch_date for ${phone.phone_id}: ${phone.india_launch_date}`);
      }
      if (date.getUTCFullYear() !== year) {
        throw new Error(`india_launch_date year does not match launch_year for ${phone.phone_id}`);
      }
    }
    if (phone.checked_as_of) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(phone.checked_as_of)) {
        throw new Error(`Invalid checked_as_of for ${phone.phone_id}: ${phone.checked_as_of}`);
      }
      const checkedDate = new Date(`${phone.checked_as_of}T00:00:00Z`);
      if (Number.isNaN(checkedDate.valueOf()) || checkedDate.toISOString().slice(0, 10) !== phone.checked_as_of) {
        throw new Error(`Invalid checked_as_of for ${phone.phone_id}: ${phone.checked_as_of}`);
      }
    }
    if (phone.price_inr && (!/^\d+$/.test(phone.price_inr) || Number(phone.price_inr) < 1)) {
      throw new Error(`Invalid price_inr for ${phone.phone_id}: ${phone.price_inr}`);
    }
    validateHttpUrl(phone.source_url, `source_url for ${phone.phone_id}`);
    for (const field of ["photo_url", "photo_source_url"] as const) {
      if (phone[field]) validateHttpUrl(phone[field], `${field} for ${phone.phone_id}`);
    }
    for (const reference of phone.manufacturer_reference_urls.split(";").map((value) => value.trim()).filter(Boolean)) {
      validateHttpUrl(reference, `manufacturer reference for ${phone.phone_id}`);
    }
  }

  const specKeys = new Set<string>();
  for (const [index, spec] of specifications.entries()) {
    const rowNumber = index + 2;
    requireText(spec.phone_id, "phone_id", rowNumber);
    requireText(spec.specification, "specification", rowNumber);
    requireText(spec.value, "value", rowNumber);
    requireText(spec.source_url, "source_url", rowNumber);
    if (!phoneIds.has(spec.phone_id)) {
      throw new Error(`Specification row ${rowNumber} refers to unknown phone_id ${spec.phone_id}`);
    }
    const key = `${spec.phone_id}\u0000${spec.specification.toLocaleLowerCase()}`;
    if (specKeys.has(key)) {
      throw new Error(`Duplicate specification "${spec.specification}" for ${spec.phone_id}`);
    }
    specKeys.add(key);
    validateHttpUrl(spec.source_url, `source_url for specification row ${rowNumber}`);
  }

  for (const [index, candidate] of reviewCandidates.entries()) {
    const rowNumber = index + 2;
    requireText(candidate.model, "model", rowNumber);
    requireText(candidate.launch_date_text, "launch_date_text", rowNumber);
    const year = Number(candidate.catalogue_year);
    if (!Number.isInteger(year) || year < 2022 || year > 9999) {
      throw new Error(`Invalid catalogue_year for review candidate "${candidate.model}"`);
    }
    requireText(candidate.reason, "reason", rowNumber);
    validateHttpUrl(candidate.source_url, `source_url for review candidate "${candidate.model}"`);
  }

  for (const [index, record] of coverage.entries()) {
    const rowNumber = index + 2;
    if (!["summary", "year", "note", "source"].includes(record.record_type)) {
      throw new Error(`Unknown record_type in coverage.csv row ${rowNumber}`);
    }
    requireText(record.subject, "subject", rowNumber);
    if (record.record_type === "summary" || record.record_type === "note" || record.record_type === "source") {
      requireText(record.detail, "detail", rowNumber);
    }
    if (record.record_type === "year") {
      const year = Number(record.year);
      if (!Number.isInteger(year) || year < 2022 || year > 9999) {
        throw new Error(`Invalid coverage year in row ${rowNumber}`);
      }
      if (record.included_models && !/^\d+$/.test(record.included_models)) {
        throw new Error(`Invalid included_models in coverage.csv row ${rowNumber}`);
      }
      if (record.source_models && !/^\d+$/.test(record.source_models)) {
        throw new Error(`Invalid source_models in coverage.csv row ${rowNumber}`);
      }
    }
    if (record.record_type === "source") validateHttpUrl(record.detail, `source URL for ${record.subject}`);
  }
}

export function loadCatalogDataset(directory: string): CatalogDataset {
  const fileNames = ["phones.csv", "specifications.csv", "review_candidates.csv", "coverage.csv"] as const;
  const contents = fileNames.map((fileName) => readFileSync(join(directory, fileName)));
  const hash = createHash("sha256");
  hash.update(SCHEMA_IMPORT_VERSION).update("\u0000");
  fileNames.forEach((fileName, index) => {
    hash.update(fileName).update("\u0000").update(contents[index]!).update("\u0000");
  });
  const checksum = hash.digest("hex");
  const phones = parseCsv<PhoneRow>(contents[0]!, "phones.csv");
  const specifications = parseCsv<SpecificationRow>(contents[1]!, "specifications.csv");
  const reviewCandidates = parseCsv<ReviewCandidateRow>(contents[2]!, "review_candidates.csv");
  const coverage = parseCsv<CoverageRow>(contents[3]!, "coverage.csv");
  validateDataset(phones, specifications, reviewCandidates, coverage);
  return { phones, specifications, reviewCandidates, coverage, checksum };
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function makePhoneSlug(phone: Pick<PhoneRow, "phone_id" | "brand" | "model">): string {
  const name = slugify(`${phone.brand}-${phone.model}`) || "phone";
  const id = slugify(phone.phone_id);
  return `${name}-${id}`;
}

function attributesFor(phone: PhoneRow): Record<string, string> {
  const excluded = new Set([
    "phone_id",
    "brand",
    "model",
    "india_launch_date",
    "launch_year",
    "price_inr",
    "source",
    "source_url",
    "checked_as_of",
  ]);
  return Object.fromEntries(
    Object.entries(phone).filter(([key, value]) => !excluded.has(key) && value !== ""),
  );
}

function summaryFor(attributes: Record<string, string>): string {
  return [
    attributes.display_size_inches && `${attributes.display_size_inches}-inch`,
    attributes.display_type,
    attributes.chipset,
  ].filter(Boolean).join(" · ") || "India-market smartphone";
}

function specsFor(attributes: Record<string, string>): Record<string, string> {
  const format = (...parts: Array<string | undefined>): string => parts.filter(Boolean).join(" · ");
  const specs: Record<string, string> = {};
  const display = format(
    attributes.display_size_inches && `${attributes.display_size_inches}-inch`,
    attributes.display_type,
    attributes.display_resolution,
  );
  const battery = format(
    attributes.battery_capacity_mah && `${attributes.battery_capacity_mah} mAh`,
    attributes.wired_charging,
  );
  const camera = attributes.rear_cameras;
  const software = format(attributes.operating_system, attributes.os_updates && `${attributes.os_updates} OS updates`);
  if (display) specs.display = display;
  if (attributes.chipset) specs.chipset = attributes.chipset;
  if (camera) specs.rearCamera = camera;
  if (battery) specs.battery = battery;
  if (software) specs.software = software;
  return specs;
}

function manufacturerUrl(value: string): string | null {
  const firstUrl = value.split(";").map((part) => part.trim()).find((part) => part.length > 0);
  if (!firstUrl) return null;
  validateHttpUrl(firstUrl, "manufacturer_reference_urls");
  return firstUrl;
}

function colorFor(value: string): string {
  const colors = ["#a78383", "#8290a9", "#738c73", "#9bb6a7", "#b8b2a7", "#93a9c1"];
  let hash = 0;
  for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length]!;
}

function valuesSql(rows: unknown[][], columns: number, startAt = 1): string {
  return rows.map((_, rowIndex) => {
    const placeholders = Array.from({ length: columns }, (_value, columnIndex) =>
      `$${startAt + rowIndex * columns + columnIndex}`,
    );
    return `(${placeholders.join(", ")})`;
  }).join(", ");
}

async function insertRows(
  client: PoolClient,
  table: string,
  columns: string[],
  rows: unknown[][],
  batchSize: number,
  suffix = "",
): Promise<void> {
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const values = batch.flat();
    await client.query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${valuesSql(batch, columns.length)} ${suffix}`,
      values,
    );
  }
}

export async function importCatalogDataset(
  pool: Pool,
  directory: string,
): Promise<{
  imported: boolean;
  phoneCount: number;
  specificationCount: number;
  reviewCandidateCount: number;
  coverageRecordCount: number;
}> {
  const dataset = loadCatalogDataset(directory);
  const existing = await pool.query<{ checksum: string }>(
    "SELECT checksum FROM catalog_import_state WHERE dataset_key = 'india-smartphones'",
  );
  if (existing.rows[0]?.checksum === dataset.checksum) {
    return {
      imported: false,
      phoneCount: dataset.phones.length,
      specificationCount: dataset.specifications.length,
      reviewCandidateCount: dataset.reviewCandidates.length,
      coverageRecordCount: dataset.coverage.length,
    };
  }

  const client = await pool.connect();
  let advisoryLocked = false;
  try {
    const lockRes = await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [810041]);
    advisoryLocked = lockRes.rows[0]?.locked === true;
    if (!advisoryLocked) {
      throw new Error("Catalog import is already running");
    }
    await client.query("BEGIN");
    await client.query("DELETE FROM catalog_coverage");

    // Preserve existing stable slugs by source_phone_id so model renames never break URLs, reviews, or reports.
    const existingSlugsRes = await client.query<{ source_phone_id: string; slug: string }>(
      "SELECT source_phone_id, slug FROM phones WHERE source_phone_id IS NOT NULL",
    );
    const existingSlugBySourceId = new Map<string, string>();
    for (const row of existingSlugsRes.rows) {
      existingSlugBySourceId.set(row.source_phone_id, row.slug);
    }

    const techByPhoneId = new Map<string, string>();
    for (const spec of dataset.specifications) {
      if (spec.specification.trim().toLowerCase() === "technology" && !techByPhoneId.has(spec.phone_id)) {
        techByPhoneId.set(spec.phone_id, spec.value);
      }
    }

    const slugByPhoneId = new Map<string, string>();
    const importedSourceIds: string[] = [];
    const importedSlugs: string[] = [];
    const phoneRows = dataset.phones.map((phone) => {
      const slug = existingSlugBySourceId.get(phone.phone_id) ?? makePhoneSlug(phone);
      slugByPhoneId.set(phone.phone_id, slug);
      importedSourceIds.push(phone.phone_id);
      importedSlugs.push(slug);
      const attributes = attributesFor(phone);
      const network5GStatus = normalize5G(
        phone.network_support,
        phone.india_5g_bands,
        techByPhoneId.get(phone.phone_id),
      );
      const nfcStatus = normalizeNfc(phone.nfc);
      const esimStatus = normalizeEsim(phone.sim || phone.network_support);
      const wirelessChargingStatus = normalizeWirelessCharging(phone.wireless_charging);
      const reverseChargingStatus = normalizeReverseCharging(phone.reverse_charging);
      const headphoneJackStatus = normalizeHeadphoneJack(phone.audio_jack_3_5mm);
      const expandableStorageStatus = normalizeExpandableStorage(phone.card_slot || phone.storage);
      const oisStatus = normalizeOis(phone.rear_cameras);
      const waterResistanceStatus = normalizeWaterResistance(phone.ingress_protection);
      const price = phone.price_inr ? Number(phone.price_inr) : null;
      if (price !== null && !Number.isSafeInteger(price)) {
        throw new Error(`price_inr is outside the safe integer range for ${phone.phone_id}`);
      }
      const launchYear = Number(phone.launch_year);
      const launchDate = phone.india_launch_date || null;
      const priceType = normalizePriceType(price, phone.price_basis, phone.price_information);
      const lifecycleStatus = normalizeLifecycle(
        launchYear,
        launchDate,
        phone.launch_date_evidence,
        phone.market_availability_status,
      );
      const retailAvailability = normalizeRetailAvailability(phone.market_availability_status);
      return [
        slug,
        phone.phone_id,
        phone.brand,
        phone.model,
        launchYear,
        "Smartphone",
        summaryFor(attributes),
        JSON.stringify(specsFor(attributes)),
        colorFor(phone.brand),
        manufacturerUrl(phone.manufacturer_reference_urls),
        launchDate,
        phone.launch_date_evidence || null,
        phone.model_scope || null,
        price,
        priceType,
        phone.price_basis || "",
        phone.price_information || "",
        phone.market_availability_status || "Not established",
        lifecycleStatus,
        retailAvailability,
        phone.source,
        phone.source_url,
        phone.manufacturer_reference_urls || null,
        phone.checked_as_of || null,
        JSON.stringify(attributes),
        network5GStatus,
        nfcStatus,
        esimStatus,
        wirelessChargingStatus,
        reverseChargingStatus,
        headphoneJackStatus,
        expandableStorageStatus,
        oisStatus,
        waterResistanceStatus,
        parseRamGb(phone.ram),
        parseStorageGb(phone.storage),
        parseBatteryMah(phone.battery_capacity_mah),
        parseRefreshRateHz(phone.refresh_rate_hz),
        parseDisplayInches(phone.display_size_inches),
        parseChargingWatts(phone.wired_charging),
        parseWeightGrams(phone.weight_g),
      ];
    });
    await insertRows(
      client,
      "phones",
      [
        "slug", "source_phone_id", "brand", "model", "release_year", "category", "summary", "specs",
        "color", "manufacturer_url", "india_launch_date", "launch_date_evidence", "model_scope",
        "price_inr", "price_type", "price_basis", "price_information", "market_availability_status",
        "lifecycle_status", "retail_availability", "source_name",
        "source_url", "manufacturer_reference_urls", "checked_as_of", "attributes", "network_5g_status",
        "nfc_status", "esim_status", "wireless_charging_status", "reverse_charging_status",
        "headphone_jack_status", "expandable_storage_status", "ois_status", "water_resistance_status",
        "ram_max_gb", "storage_max_gb", "battery_mah", "refresh_rate_hz", "display_inches", "wired_charging_w", "weight_g",
      ],
      phoneRows,
      200,
      `ON CONFLICT (source_phone_id) WHERE source_phone_id IS NOT NULL DO UPDATE SET
        brand = EXCLUDED.brand, model = EXCLUDED.model, release_year = EXCLUDED.release_year,
        category = EXCLUDED.category, summary = EXCLUDED.summary, specs = EXCLUDED.specs,
        color = EXCLUDED.color, manufacturer_url = EXCLUDED.manufacturer_url,
        india_launch_date = EXCLUDED.india_launch_date, launch_date_evidence = EXCLUDED.launch_date_evidence,
        model_scope = EXCLUDED.model_scope, price_inr = EXCLUDED.price_inr, price_type = EXCLUDED.price_type,
        price_basis = EXCLUDED.price_basis, price_information = EXCLUDED.price_information,
        market_availability_status = EXCLUDED.market_availability_status,
        lifecycle_status = EXCLUDED.lifecycle_status, retail_availability = EXCLUDED.retail_availability,
        source_name = EXCLUDED.source_name, source_url = EXCLUDED.source_url,
        manufacturer_reference_urls = EXCLUDED.manufacturer_reference_urls,
        checked_as_of = EXCLUDED.checked_as_of, attributes = EXCLUDED.attributes,
        network_5g_status = EXCLUDED.network_5g_status,
        nfc_status = EXCLUDED.nfc_status, esim_status = EXCLUDED.esim_status,
        wireless_charging_status = EXCLUDED.wireless_charging_status,
        reverse_charging_status = EXCLUDED.reverse_charging_status,
        headphone_jack_status = EXCLUDED.headphone_jack_status,
        expandable_storage_status = EXCLUDED.expandable_storage_status,
        ois_status = EXCLUDED.ois_status, water_resistance_status = EXCLUDED.water_resistance_status,
        ram_max_gb = EXCLUDED.ram_max_gb, storage_max_gb = EXCLUDED.storage_max_gb,
        battery_mah = EXCLUDED.battery_mah, refresh_rate_hz = EXCLUDED.refresh_rate_hz,
        display_inches = EXCLUDED.display_inches, wired_charging_w = EXCLUDED.wired_charging_w,
        weight_g = EXCLUDED.weight_g, catalog_active = TRUE, last_imported_at = now(), archived_at = NULL, updated_at = now()`,
    );

    // Mark phones absent from the new snapshot inactive rather than deleting them (preserves customer reviews & reports).
    await client.query(
      `UPDATE phones
       SET catalog_active = FALSE,
           archived_at = COALESCE(archived_at, now())
       WHERE source_phone_id IS NOT NULL
         AND NOT (source_phone_id = ANY($1::text[]))`,
      [importedSourceIds],
    );

    // Replace specifications only for imported slugs without touching phones rows.
    await client.query(
      "DELETE FROM phone_specifications WHERE phone_slug = ANY($1::text[])",
      [importedSlugs],
    );

    const specificationRows = dataset.specifications.map((specification, index) => {
      const slug = slugByPhoneId.get(specification.phone_id);
      if (!slug) throw new Error(`Missing imported phone mapping for ${specification.phone_id}`);
      return [slug, index, specification.specification, specification.value, specification.source_url];
    });
    await insertRows(
      client,
      "phone_specifications",
      ["phone_slug", "ordinal", "specification", "value", "source_url"],
      specificationRows,
      1000,
    );

    // Seed baseline source_reported / unverified specification_verifications and flag verified rows for review if values changed.
    const existingVerifications = await client.query<{
      phone_slug: string;
      field_name: string;
      verification_status: string;
      value_hash: string | null;
      verified_value: string | null;
      evidence_url: string | null;
    }>(
      `SELECT phone_slug, field_name, verification_status, value_hash, verified_value, evidence_url
       FROM specification_verifications WHERE field_name = 'general_catalogue'`,
    );
    const existingVerifBySlug = new Map(existingVerifications.rows.map((r) => [r.phone_slug, r]));

    const verificationRows = dataset.phones.map((phone) => {
      const slug = slugByPhoneId.get(phone.phone_id)!;
      const status = phone.source_url ? "source_reported" : "unverified";
      const valHash = hashSpecificationValue(summaryFor(attributesFor(phone)));
      return [slug, "general_catalogue", status, phone.source_url || null, phone.checked_as_of || null, valHash];
    });
    await insertRows(
      client,
      "specification_verifications",
      ["phone_slug", "field_name", "verification_status", "evidence_url", "verified_at", "value_hash"],
      verificationRows,
      500,
      "ON CONFLICT (phone_slug, field_name) DO NOTHING",
    );

    for (const phone of dataset.phones) {
      const slug = slugByPhoneId.get(phone.phone_id)!;
      const prev = existingVerifBySlug.get(slug);
      if (prev && prev.value_hash && ["officially_verified", "independently_verified", "multiple_sources"].includes(prev.verification_status)) {
        const nextHash = hashSpecificationValue(summaryFor(attributesFor(phone)));
        if (nextHash !== prev.value_hash) {
          await client.query(
            `INSERT INTO specification_verification_history (phone_slug, field_name, previous_status, previous_value, evidence_url)
             VALUES ($1, 'general_catalogue', $2, $3, $4)`,
            [slug, prev.verification_status, prev.verified_value, prev.evidence_url],
          );
          await client.query(
            `UPDATE specification_verifications
             SET requires_review = TRUE, value_hash = $2
             WHERE phone_slug = $1 AND field_name = 'general_catalogue'`,
            [slug, nextHash],
          );
        }
      }
    }

    const variantRows: unknown[][] = [];
    for (const phone of dataset.phones) {
      const slug = slugByPhoneId.get(phone.phone_id)!;
      const ramGb = parseRamGb(phone.ram);
      const storageGb = parseStorageGb(phone.storage);
      const price = phone.price_inr ? Number(phone.price_inr) : null;
      const priceType = normalizePriceType(price, phone.price_basis, phone.price_information);
      const availability = normalizeRetailAvailability(phone.market_availability_status);
      const region = /global/i.test(phone.model_scope) && !/india/i.test(phone.model_scope) ? "GLOBAL" : "IN";
      const variantKey = `${ramGb ?? "unk"}gb-${storageGb ?? "unk"}gb-${region.toLowerCase()}`;
      variantRows.push([
        slug,
        variantKey,
        region,
        ramGb,
        storageGb,
        null,
        colorFor(phone.brand),
        phone.model_numbers || null,
        price,
        priceType,
        availability,
        phone.source_url || null,
        "unverified",
        false,
        false,
      ]);
    }
    await insertRows(
      client,
      "phone_variants",
      [
        "phone_slug",
        "variant_key",
        "region",
        "ram_gb",
        "storage_gb",
        "color_name",
        "color_hex",
        "model_number",
        "price_inr",
        "price_type",
        "availability",
        "evidence_url",
        "verification_status",
        "configuration_verified",
        "price_variant_verified",
      ],
      variantRows,
      500,
      `ON CONFLICT (phone_slug, variant_key) DO UPDATE SET
        ram_gb = EXCLUDED.ram_gb,
        storage_gb = EXCLUDED.storage_gb,
        model_number = COALESCE(EXCLUDED.model_number, phone_variants.model_number),
        price_inr = COALESCE(EXCLUDED.price_inr, phone_variants.price_inr),
        price_type = EXCLUDED.price_type,
        availability = EXCLUDED.availability,
        evidence_url = COALESCE(phone_variants.evidence_url, EXCLUDED.evidence_url)`,
    );

    await client.query("DELETE FROM launch_review_candidates");
    const reviewRows = dataset.reviewCandidates.map((candidate) => [
      candidate.model,
      Number(candidate.catalogue_year),
      candidate.launch_date_text,
      candidate.reason,
      candidate.source_url,
    ]);
    await insertRows(
      client,
      "launch_review_candidates",
      ["model", "catalogue_year", "launch_date_text", "reason", "source_url"],
      reviewRows,
      500,
    );

    const coverageRows = dataset.coverage.map((record, ordinal) => [
      ordinal,
      record.record_type,
      record.subject,
      record.detail || null,
      record.year ? Number(record.year) : null,
      record.included_models ? Number(record.included_models) : null,
      record.catalogue_source || null,
      record.source_models ? Number(record.source_models) : null,
    ]);
    await insertRows(
      client,
      "catalog_coverage",
      ["ordinal", "record_type", "subject", "detail", "year", "included_models", "catalogue_source", "source_models"],
      coverageRows,
      500,
    );

    await client.query(
      `INSERT INTO catalog_import_state
        (dataset_key, checksum, phone_count, specification_count, review_candidate_count, coverage_record_count, imported_at)
       VALUES ('india-smartphones', $1, $2, $3, $4, $5, now())
       ON CONFLICT (dataset_key) DO UPDATE SET
         checksum = EXCLUDED.checksum, phone_count = EXCLUDED.phone_count,
         specification_count = EXCLUDED.specification_count,
         review_candidate_count = EXCLUDED.review_candidate_count,
         coverage_record_count = EXCLUDED.coverage_record_count, imported_at = now()`,
      [dataset.checksum, phoneRows.length, specificationRows.length, reviewRows.length, coverageRows.length],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    if (advisoryLocked) {
      await client.query("SELECT pg_advisory_unlock($1)", [810041]).catch(() => undefined);
    }
    client.release();
  }

  return {
    imported: true,
    phoneCount: dataset.phones.length,
    specificationCount: dataset.specifications.length,
    reviewCandidateCount: dataset.reviewCandidates.length,
    coverageRecordCount: dataset.coverage.length,
  };
}
