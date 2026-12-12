# Data Verification & Integrity Methodology

- **Non-Destructive Imports**: `services/catalog/src/import-data.ts` uses `pg_try_advisory_lock(810041)` and `ON CONFLICT (source_phone_id) DO UPDATE` while preserving existing `slug`s, `phone_reviews`, and `correction_reports`. Absent models are marked `catalog_active = FALSE` rather than deleted.
- **Verification Invalidation**: `specification_verifications` stores `value_hash` (`SHA-256` of normalized value). When an import changes a previously verified specification, `specification_verification_history` logs the prior state and `requires_review` is set to `TRUE`.
- **Variant Honesty**: Inferred model-level variants carry `configuration_verified = FALSE` and `price_variant_verified = FALSE` until explicitly verified against source evidence.
- **5G & Feature Normalization**: `normalize5G` and `normalizeBooleanFeature` distinguish `supported`, `not_supported`, and `unknown` so negative descriptions (e.g., `"5G: Not Supported in India"`) never match positive filters.
