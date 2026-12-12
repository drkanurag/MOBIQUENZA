# MOBIQUENZA — Precision Technology Design System

Centralized CSS tokens and modules live in `apps/web/src/styles/`:
- `tokens.css`: Light theme (`--bg: #f6f7f9`, `--brand: #4f46e5`, `--accent: #0f766e`) and spacing/radii/shadow tokens.
- `themes.css`: Dark theme (`--bg: #080b12`, `--brand: #a5b4fc`, `--accent: #5eead4`) + `::view-transition-old/new(root)`.
- `typography.css`: `.display-heading`, `.section-heading`, `.body-copy`, `.price-number`.
- `layout.css`: `.home-bento` 12-column responsive bento grid and `.editorial-grid` / `.editorial-feature` magazine layout.
- `components.css` & `motion.css`: `.phone-card`, `.animated-tabs`, `.interactive-button`, `.skeleton` shimmer.
- `accessibility.css` & `responsive.css`: `prefers-reduced-motion: reduce`, `:focus-visible`, `.skip-link`, and single `.mobile-bottom-nav` (`<= 768px`) with safe-area padding.
