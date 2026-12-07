# Application screenshots

Generate screenshots of the current production UI:

```bash
npm ci
npx playwright install chromium
npm run build
node scripts/capture-readme.mjs
```

The script starts a temporary instance on loopback, seeds a disposable SQLite database, captures the actual application, and shuts down the server. It does not read the shop's database or publish anything. Review images for sensitive information before adding them to public documentation.
