Development utilities

- `i18n.ts`: find, recover and push missing translations to Transifex (see `.github/skills/i18n-translate`)
- `screenshots.ts`: screenshots at exact window sizes, before/after comparison (see `.github/skills/ui-screenshots`)
- `vite-plugin-translations.ts`: the translations in the build, per language a core JSON dictionary requested by
  `index.html` and one per view requested with its page (see `src/js/translations.ts`)
- `vite-plugin-precompress.ts`: the Brotli copies of the build, served by nginx (`brotli_static`, `docker/nginx.conf`)
