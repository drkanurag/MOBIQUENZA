# News Integration & Publisher Rights Policy

MOBIQUENZA Pulse (`services/news`) seeds 15 candidate technology publishers with `rights_approved = FALSE` and `enabled = FALSE` by default.

## Legal & Technical Safeguards
- No candidate feed is fetched until an administrator verifies publisher terms and sets `rights_approved = TRUE` and `enabled = TRUE` via `/admin` (`PATCH /api/news/admin/sources/:id`).
- Public queries (`GET /api/news/articles`, `/articles/:slug`, `/categories`) strictly require `a.publication_status = 'published' AND s.enabled = TRUE AND s.rights_approved = TRUE`.
- Excerpts and thumbnails are returned only when `s.allow_excerpt = TRUE` / `s.allow_thumbnail = TRUE`.
- Outbound RSS/Atom fetches enforce HTTPS, block private/loopback DNS resolutions, disable redirects (`redirect: "error"`), cap body reads at 2 MB (`readLimitedBody`), and parse XML with `fast-xml-parser` (`processEntities: false`).
- `news` runs on `backend` + `external-egress` networks; `news-db` remains exclusively on `backend` (`internal: true`).
