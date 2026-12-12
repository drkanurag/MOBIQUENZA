# MOBIQUENZA API Overview

All browser requests enter via `/api/*` on `api-gateway`:

- **Catalog (`/api/catalog/*`)**: `/health`, `/statistics`, `/brands`, `/phones` (supports `network5g`, `nfc`, `esim`, `headphoneJack`, `wirelessCharging`, `reverseCharging`, `expandableStorage`, `ois`, `withoutNfc`, `withoutEsim`, `withoutHeadphoneJack`, `withoutWirelessCharging`, `withoutCurvedDisplay`, `includeArchived`, `sort=relevance`), `/phones/:slug`, `/phones/:slug/software`, `/phones/:slug/similar`, `/phones/:slug/reviews`, `/phones/:slug/reports`, `/compare`, `/recommendations`, `/upgrade-advisor`, `/accessories`, `/accessories/compatibility`, `/accessories/products`, `/software-support`, `/search/suggest`, `/ai/ask`, `/sitemap.xml`, and protected `/admin/*` endpoints.
- **Identity (`/api/auth/*`)**: `/register`, `/login`, `/me`, `/logout`, `/logout-all`, `/export`, `/account` (DELETE), `/favorites*`, `/comparisons*`, `/alerts*`, `/preferences`, `/news/saved*`, `/password/forgot`, `/password/reset`, `/email/verification/request`, `/email/verification/confirm`.
- **Offers (`/api/offers/*`)**: `/health`, `/?q=...`, `/outbound`, `/phone/:slug`, `/price-history/:slug`, `/price-position/:slug`, and admin-protected `/analytics`.
- **News (`/api/news/*`)**: `/health`, `/categories`, `/sources`, `/articles` (supports `category`, `q`, `phoneSlug`, `cursorPublishedAt`, `cursorId`, `page`, `pageSize`), `/articles/:slug`, and admin-protected `/admin/sources*`, `/admin/refresh` (HTTP 202), `/admin/jobs`, `/admin/articles`.
