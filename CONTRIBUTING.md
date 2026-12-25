# Contributing

Thank you for helping. These three things help most:

1. **Try it with real people** and [tell us what confused them](https://github.com/FantazyTV/be-the-heart/issues/new?template=classroom.yml).
2. **Check the medicine.** If you teach CPR and something is wrong or unclear, [tell us](https://github.com/FantazyTV/be-the-heart/issues/new?template=medical.yml), with a source if you have one.
3. **Check the French**, or add a language. Every word is in `web/text.ts` and `src/text.js`.

## Changing the code

[Development](docs/development.md) explains how to run and test it. Before you open a pull request:

```sh
npm test
npm run smoke
npm run e2e
```

Rules we keep:

- **No claim without a source.** Numbers about health need a link. CPR alone does not "double survival", and it does not restart the heart.
- **No invented results.** The results page shows real answers or nothing.
- **No accounts, no trackers, nothing loaded from other websites.**
- **The lesson stays one file** that works offline.
- **Both languages change together.** A test fails if a text is missing in one of them.
