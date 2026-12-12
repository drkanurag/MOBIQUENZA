# MOBIQUENZA Database Architecture

Each microservice owns an isolated PostgreSQL 16 database on the internal `backend` Docker network (`internal: true`):

1. **`catalog` DB**: `phones` (with `catalog_active`, `last_imported_at`, `archived_at`, normalized `*_status` columns, `ram_max_gb`, `storage_max_gb`, `battery_mah`, `refresh_rate_hz`, `display_inches`, `wired_charging_w`, `weight_g`, `search_document`, `gin_trgm_ops` indexes), `phone_specifications`, `phone_variants` (`configuration_verified`, `price_variant_verified`, `verification_status`), `specification_verifications` (`value_hash`, `requires_review`), `specification_verification_history`, `phone_software_support`, `accessories`, `accessory_products`, `accessory_product_compatibility`, `phone_reviews`, `correction_reports`, `admin_audit_log`, `launch_review_candidates`, `catalog_coverage`, `catalog_import_state`.
2. **`identity` DB**: `users` (`role`, `email_verified`), `user_sessions` (`token_hash`, `expires_at`, `revoked_at`), `password_reset_tokens`, `email_verification_tokens`, `favorites`, `saved_comparisons`, `price_alerts`, `user_preferences`, `saved_news_articles`, `user_news_preferences`.
3. **`offers` DB**: `outbound_clicks`, `retailer_offers`, `price_history`, `notification_outbox`.
4. **`news` DB**: `news_sources` (`rights_approved`, `enabled`, `allow_excerpt`, `allow_thumbnail`, `etag`, `last_modified`, `consecutive_failures`), `news_articles` (`canonical_url`, SHA-256 `slug`, `publication_date_verified`, `event_date`), `news_tags`, `news_article_tags`, `news_phone_references`, `news_import_jobs`.
