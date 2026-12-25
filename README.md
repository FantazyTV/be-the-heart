# Be the Heart

**Someone's heart has stopped. You are the only pump they have.**

Be the Heart teaches the rhythm of CPR, and why it must not stop. Each press sends blood through a real 3D body, and you watch it reach the brain. Stop for five seconds, and you see what a short pause does.

There are three ways to use it, in English and French, with no account:

- **Alone.** A two-minute lesson with one key. It also works without internet.
- **With a class.** The teacher opens a room on the big screen and up to 40 phones join with a code. In a *relay*, one phone at a time is the heart and must hand over without a gap. *Together*, everyone presses, and blood only moves if the class finds one beat. At the end, the class sees its round as a line, with every handover timed.
- **On a pillow.** Lay a phone on a firm pillow and push with both hands. The motion sensor finds each push and measures speed and pauses.

## Run it

You need Node 22.18 or newer. Everything runs on your computer, without a Cloudflare account.

```sh
npm install --ignore-scripts
npm run dev          # builds, then opens on http://localhost:8787
npm run dev:lan      # the same, but phones on your Wi-Fi can join
```

With `dev:lan`, open `http://<address of this computer>:8787/class` on the big screen, so that the code and QR point to an address phones can reach. Pillow mode needs HTTPS, because browsers only give motion data to secure pages. On plain Wi-Fi, phones fall back to tapping. Deploy it to use pillows.

`--ignore-scripts` is safe here: esbuild and Cloudflare's local server come as ready-made packages for your system.

| Page | What it is |
| --- | --- |
| `/` | front page |
| `/learn` | the lesson |
| `/class` | the big screen for a class |
| `/j/CODE` | a phone in that class |
| `/pillow` | pillow mode |
| `/evidence` | answers people chose to share, before and after the lesson |

**The lesson as one file.** `npm run build` also writes `dist/index.html`. You can email it, put it on a USB stick, or host it anywhere.

| Key in the lesson | What it does |
| --- | --- |
| `Space`, click or tap | press the chest |
| `1` `2` `3` | answer the question |
| `M` | sound on or off |
| `R` | start again |
| `H` | hide all text |

Add these to the lesson's address: `?lang=fr` for French, `?demo` to watch it play itself, `?study` for the test questions, `?seconds=20` for a shorter last part.

## Test it

```sh
npm test             # builds, checks types, then the model, the class rules, the detector, texts and built files
npm run smoke        # plays the whole lesson in Chrome
npm run e2e          # a real server with a teacher and phones in Chrome: relay, together, pillow, results, offline
npm run e2e relay    # only one part
```

The Chrome tests expect Chrome at `/usr/bin/google-chrome-stable`. Set `CHROME=/path/to/chrome` if yours is elsewhere, and `OUT=/some/folder` to choose where screenshots go.

## Put it online

It is made for Cloudflare Workers and is set up for the free plan (check Cloudflare's current limits before a big event). You need your own account:

```sh
npm run build
npx wrangler login
npx wrangler deploy
```

`wrangler.jsonc` holds all settings. There are no secrets or keys to set.

## The lesson

1. The heart stops.
2. Call 911. Then press.
3. Find the beat: 100 to 120 presses a minute.
4. Guess what happens to the blood if you stop for five seconds.
5. Stop, and see.
6. Keep going for one minute, until help arrives.
7. See your minute as a line, next to the same minute if nobody had pressed.

## How it works

![One class, one heart: up to 40 phones join with a code and send their presses to a live room on a Cloudflare Worker, which runs one blood-flow model and shows it on the class screen. Alone, the lesson works offline.](docs/diagrams/class-room.png)

```
shared/   used by the browser, the server and the tests
web/      the website (TypeScript, no framework)
worker/   the server: a Cloudflare Worker with two Durable Objects
src/      the lesson, also built as one file
tools/    building, local server, filming
test/     unit tests, and test/e2e with real browsers
```

| File | Job |
| --- | --- |
| `shared/heart.ts` | the blood-flow model: no graphics, easy to test |
| `shared/room.ts` | the rules of a class: turns, handovers, shared beat, results |
| `shared/detector.ts` | finds pushes in a phone's motion sensor |
| `shared/protocol.ts` | every message between phones and server, and how it is checked |
| `worker/index.ts` | routes, limits, who may call |
| `worker/room.ts` | one class room: connections, clock, saving, closing |
| `worker/study.ts` | anonymous answers |
| `web/class.ts`, `web/phone.ts` | the big screen, and a phone |
| `web/text.ts`, `src/text.js` | every word, in English and French |
| `src/main.js` | the steps of the lesson |
| `src/body.js`, `src/shaders.js` | the 3D body, light and camera |
| `src/sound.js` | all sound, made in the browser with Web Audio |

**The class.** Each room is one Durable Object, so everyone in a room talks to the same small program. Phones send only the times of their presses. The server runs the one heart, 20 times a second, and tells every screen what it does. It compares each phone's clock with its own, so a slow network does not look like a bad rhythm. A phone that reloads or loses its connection gets its seat back. If the server restarts, the room comes back paused.

**The light.** Each vertex of the arteries and the brain stores its distance from the heart, measured along the vessels. A press starts a wave of light at the heart, and each point lights up when the wave has travelled that far. So the light really does follow the vessels.

## The model, and its limits

The model is one short file, `shared/heart.ts`. Each press adds pressure, and pressure drains away between presses. If presses come too fast, the heart has no time to refill, so each one moves less blood. The brain gains or loses blood depending on the flow.

It is tuned to behave like CPR. It does not measure anyone, and its percentages are not medical data. What it gives:

| Presses a minute | Flow in the model |
| --- | --- |
| 60 | 53% |
| 100 | 91% |
| 110 | 96% |
| 120 | 99% |
| 160 | 64% |

After a five-second stop, flow falls from about 96% to 5%, and it takes nine or ten presses to bring it back to 80%.

What to know before you rely on it:

- **Flow is not pressure.** The game shows *flow*, which needs compressions to continue. In a study on pigs, a five-second pause cut the *pressure* that feeds the heart muscle by about half, and it took about 12 compressions to recover [4].
- **100% means "as good as CPR gets in this model"**, not a healthy heartbeat. Real CPR moves much less blood than a beating heart.
- **It cannot feel your hands.** Depth, hand position and letting the chest rise again matter as much as rhythm, and a key cannot teach them. The game says so and links to a real course.
- **Pillow mode does not measure depth.** A soft pillow and a hard one move differently for the same push. It gives speed and pauses only. We tested the detector on made-up signals, not yet on a range of real phones and pillows.
- **Together mode is a game rule.** How much blood a shared beat moves is our choice, to reward one rhythm. Real CPR has one person pressing at a time.
- **It leaves out** rescue breaths, defibrillator steps, and CPR for children.

This is a simplified lesson, not medical training. In an emergency, call your local emergency number and follow the operator.

## Testing with people

Open `?study`. It asks three things before and after the lesson: how many presses a minute, what a five-second stop does, and how sure you are, from 1 to 10, that you would try CPR on a stranger. At the end you get one line of text to copy.

In the single file, nothing is stored or sent. On the website you can also choose to add your answers to `/evidence`, which shows all of them and offers them as a CSV file. It starts empty and stays empty until real people answer.

<!-- TODO: add results of real user tests here: number of people, answers before and after. Only real numbers. -->
_No results yet._

## Privacy

- No accounts, no cookies, no trackers, nothing loaded from other websites.
- **Class rooms** keep first names or nicknames and press times. A room is deleted after two hours without use, and after 12 hours at most. Only the phone itself gets the key to its seat.
- **Study answers** are sent only if you click to share them. We store the two sets of answers, the language and the day. No name, no address, no time of day.
- Network addresses are used to limit how often someone can open rooms or send answers. The app does not store them. Cloudflare, like any host, sees them.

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

## Sources

1. Heart & Stroke Foundation of Canada, [More cardiac arrests are occurring and few survive](https://www.heartandstroke.ca/what-we-do/media-centre/news-releases/more-cardiac-arrests-are-occurring-and-few-survive): about 60,000 cardiac arrests outside hospital a year in Canada, one every nine minutes, and one in 10 people survive.
2. Heart & Stroke Foundation of Canada, [Restart a heart](https://www.heartandstroke.ca/how-you-can-help/advocate/restart-a-heart): doing CPR and using a defibrillator (AED) can double the chance of survival.
3. Resuscitation Council UK, [Adult basic life support guidelines, 2025](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/adult-basic-life-support-guidelines): 100 to 120 compressions a minute, 5 to 6 cm deep, with as few interruptions as possible.
4. Yu and others, [Even minimal interruptions in chest compression for ventilation significantly decreases coronary perfusion pressure](https://www.ahajournals.org/doi/10.1161/circ.118.suppl_18.S_661-a), Circulation, 2008 (conference abstract, 33 pigs).
5. Rajab and others, [Technique for chest compressions in adult CPR](https://pmc.ncbi.nlm.nih.gov/articles/PMC3261806/), World Journal of Emergency Surgery, 2011: change the person who presses every two minutes, and make the switch in less than five seconds.

## Credits and licences

The code is under the [MIT licence](LICENSE). These parts keep their own:

- Anatomy: [open-anatomy-3d](https://github.com/MervinR07/open-anatomy-3d), from BodyParts3D, © The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: parts chosen, simplified and compressed, with distance from the heart added.
- [Three.js](https://threejs.org), MIT. It includes the meshoptimizer decoder, MIT.
- [Instrument Sans](https://github.com/Instrument/instrument-sans), SIL Open Font License 1.1 ([text](assets/InstrumentSans-OFL.txt)).
- [uqr](https://github.com/unjs/uqr), MIT, draws the QR codes.
- Sounds are made in code. There are no recordings.

## How it was made

Built with Claude, an AI assistant by Anthropic, which wrote code and text under human direction.

The first version survived only as its finished, minified build file. The readable source here was rebuilt from that file: same body, shaders, timing and blood-flow numbers, with new names, comments and tests. The Canadian setting, French, the comparison line, the study mode and the capture mode were added after that, and then the class rooms, pillow mode, the results page and the server.
