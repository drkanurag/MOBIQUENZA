# Retailer Integration Guide

`services/offers` separates:
1. **Verified Retailer Offers (`retailer_offers`)**: Populated only by approved `RetailerOfferProvider` implementations (Amazon India PA-API, Flipkart Affiliate, or authorized feeds) when credentials such as `AMAZON_AFFILIATE_TAG` and API keys are configured.
2. **Retailer Search Links (`/api/offers?q=...`)**: Fallback outbound search links clearly labelled as search links, never presented as live prices.
3. **Price History & Purchase Timing**: `evaluatePurchaseTiming` requires a fresh verified offer (<= 48h), at least 10 comparable variant observations, and >= 30 days of observation before issuing a `near_historical_low`, `within_historical_range`, or `above_historical_median` verdict.
