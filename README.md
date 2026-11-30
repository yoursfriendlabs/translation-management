# Translation desk

Compare language files (`.json`, `.ts` or `.js`, such as a Nuxt i18n `en.ts`), edit the words, and download files you can paste back into a project. Keys stay as they were. Only the text you change is updated.

The page runs in the browser. It does not upload your files.

## Run it

```bash
npm install
npm run dev
```

## Put it on Cloudflare Workers

```bash
npm run deploy
```

That builds the page and publishes the worker in `wrangler.jsonc`. Log in to Cloudflare first with `npx wrangler login` if you have not already.
