# MOBIQUENZA Testing Guide

## Unit Tests
```bash
npm test --workspace @mobiquenza/catalog
npm test --workspace @mobiquenza/news
npm test --workspace @mobiquenza/offers
```

## Integration Tests (against live Docker stack + PostgreSQL)
```bash
npm run test:integration
```

## End-to-End Browser Tests (Playwright)
```bash
npx playwright install --with-deps chromium
npm run test:e2e
```
