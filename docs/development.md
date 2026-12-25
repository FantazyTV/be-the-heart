# Development

## Set up

You need Node 22.18 or newer. You do not need a Cloudflare account.

```sh
npm ci --ignore-scripts
npm run dev          # builds, then opens on http://localhost:8787
npm run dev:lan      # the same, but phones on your Wi-Fi can join
```

With `dev:lan`, open `http://<address of this computer>:8787/class` on the big screen, so that the code and QR point to an address phones can reach.

`--ignore-scripts` is safe here: esbuild and Cloudflare's local server come as ready-made packages for your system.

## Test

```sh
npm test             # builds, checks types, then the model, the class rules, the detector, texts and built files
npm run smoke        # plays the whole lesson in Chrome
npm run e2e          # a real server with a teacher and phones in Chrome: relay, together, pillow, results, offline
npm run e2e relay    # only one part
```

The Chrome tests expect Chrome at `/usr/bin/google-chrome-stable`. Set `CHROME=/path/to/chrome` if yours is elsewhere, and `OUT=/some/folder` to choose where screenshots go.

No Node on your computer? `docker build --target test .` runs the unit tests in a container.

## Docker

```sh
docker compose up --build             # http://localhost:8787
PORT=9000 docker compose up           # another port
docker compose down                   # stops it and keeps the shared answers
docker compose down --volumes         # deletes them too
```

The container runs Cloudflare's local runtime, `workerd`, as a normal user without extra rights. That is right for a computer in a classroom or for trying it out. For a public website, deploy it to Cloudflare.

## Deploy

It is made for Cloudflare Workers and is set up for the free plan. Check Cloudflare's current limits before a big event. You need your own account:

```sh
npm run build
npx wrangler login
npx wrangler deploy
```

`wrangler.jsonc` holds all settings. There are no secrets or keys to set.

### GitHub Pages

`npm run build:pages` writes `dist/pages`. Set `BASE=/name` if your repository has another name. Every push to `main` builds and publishes it (`.github/workflows/pages.yml`). In a fork, choose *GitHub Actions* as the source under Settings > Pages first.

## Options for the lesson

| Key | What it does |
| --- | --- |
| `Space`, click or tap | press the chest |
| `1` `2` `3` | answer the question |
| `M` | sound on or off |
| `R` | start again |
| `H` | hide all text |

| In the address | What it does |
| --- | --- |
| `?lang=fr` | French |
| `?demo` | it plays itself |
| `?study` | asks three questions before and after |
| `?seconds=20` | a shorter last part |

## Recording it

`?manual` stops the clock and gives a script full control, so every run gives the same pictures. Add `?clean` to hide all text, and `?demo` to let it play itself.

```js
bth.frame(1 / 60)    // move everything on by this many seconds, CSS animations included
bth.render()         // draw the 3D body
bth.push()           // press, or start the lesson
bth.answer(2)        // answer the question: 0, 1 or 2
bth.restart()        // back to the title
bth.phase            // 'title' 'stop' 'call' 'rhythm' 'ask' 'hold' 'keep' 'end'
bth.clock            // seconds since the page was ready
bth.events           // [{ t, type: 'press' | 'phase' | 'answer', value }]
bth.sim()            // the model: flow, brain, rate()
```

To film a class of five, with one handover that comes too late:

```sh
npm run film -- --plan                                       # what happens in which frame
npm run film -- --out ~/frames                               # the big screen, one PNG file for each frame
npm run film -- --out ~/frames --screens class,noah --from 14 --to 24
```

It uses the same rules as the server but a clock made of frames, so it does not depend on the speed of your computer. All options are at the top of `tools/film-class.mjs`.
