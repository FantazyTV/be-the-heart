<div align="center">

# Be the Heart

**Someone's heart has stopped. You are the only pump they have.**

[![Tests](https://github.com/FantazyTV/be-the-heart/actions/workflows/ci.yml/badge.svg)](https://github.com/FantazyTV/be-the-heart/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/FantazyTV/be-the-heart?color=ff963c)](https://github.com/FantazyTV/be-the-heart/releases/latest)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-ff963c)](LICENSE)
![English and French](https://img.shields.io/badge/languages-English%20%7C%20Français-ff963c)
![No accounts, no trackers](https://img.shields.io/badge/accounts%20and%20trackers-none-ff963c)

**[Try it online](https://fantazytv.github.io/be-the-heart/)** · [How it works](docs/architecture.md) · [The model](docs/model.md) · [For teachers](docs/teachers.md) · [Development](docs/development.md)

<img src="docs/images/lesson.webp" width="900" alt="A see-through 3D body lying down. Each press of the SPACE key sends light from the heart along the arteries, and the brain slowly lights up.">

</div>

In Canada, a heart stops outside a hospital about [every nine minutes](https://www.heartandstroke.ca/what-we-do/media-centre/news-releases/more-cardiac-arrests-are-occurring-and-few-survive). One person in ten survives. [CPR and a defibrillator can double that chance](https://www.heartandstroke.ca/how-you-can-help/advocate/restart-a-heart).

Everyone has heard "push hard, push fast, don't stop". Almost nobody has seen **why**, because the reason is inside the body. Be the Heart shows it. You press, and blood reaches the brain. You stop for five seconds, and you watch the light go out.

## Three ways to use it

### With a class: up to 40 phones, one heart

<img src="docs/images/class.webp" width="900" alt="The class screen next to two phones. Amina passes the heart to Noah, who presses four seconds late. The seconds count up in red and the brain on the big screen goes dark.">

Open a room on the big screen, and everyone joins with a code. In a **relay**, one phone at a time is the heart. Hand over late, and the whole class sees the brain go dim. In **together**, blood flows well only if everyone finds the same beat.

<img src="docs/images/round.webp" width="900" alt="The end of a round: the blood flow as a line with one deep dip, and a list of handovers. Amina to Noah took 2.6 seconds.">

At the end, the class sees its round as a line. Every dip is a pause, and every handover is timed.

### Alone: two minutes, one key

Someone collapses. You call 911, find the beat, guess what a five-second stop will do, and then see it. The whole lesson is also [one 2.3 MB file](https://github.com/FantazyTV/be-the-heart/releases/latest) that works without internet.

### With your hands: a phone on a pillow

<img src="docs/images/pillow-1.webp" width="260" alt="Pillow mode explains how to place the phone and hands."> <img src="docs/images/pillow-2.webp" width="260" alt="While you push, the phone shows 110 presses a minute."> <img src="docs/images/pillow-3.webp" width="260" alt="At the end, your minute appears as a line.">

Lay a phone on a firm pillow and push with both hands. The motion sensor finds each push and measures your speed and pauses.

## Try it

**Online: <https://fantazytv.github.io/be-the-heart/>.** Class rooms and pillow mode work there too.

**With Docker**

```sh
docker run --rm -p 8787:8787 ghcr.io/fantazytv/be-the-heart
```

**From the source, with Docker**

```sh
git clone https://github.com/FantazyTV/be-the-heart.git
cd be-the-heart
docker compose up
```

**With Node 22.18 or newer**

```sh
npm ci --ignore-scripts
npm run dev
```

Then open <http://localhost:8787>. You do not need an account or a key.

**With nothing at all:** download `be-the-heart.html` from the [latest release](https://github.com/FantazyTV/be-the-heart/releases/latest) and open it.

To join with real phones, use Docker or `npm run dev:lan`, and open `http://<address of this computer>:8787/class` on the big screen. Pillow mode needs HTTPS, because browsers only give motion data to secure pages. On plain Wi-Fi, phones fall back to tapping.

## How it works

[![Up to 40 phones join with a code and send their presses to a live room on a Cloudflare Worker, which runs one blood-flow model and shows it on the class screen. Alone, the lesson works offline.](docs/diagrams/class-room.png)](docs/architecture.md)

- **One small model of blood flow** runs the lesson, the class server and the tests. It is [one short file](shared/heart.ts).
- **Phones send only the times of their presses.** The server, or the teacher's browser on GitHub Pages, runs the one heart. A slow connection does not change your speed or how late you took over.
- **The light follows real vessels.** Every point of the arteries knows its distance from the heart, measured along the vessels.
- **It also runs without a server.** On GitHub Pages, the teacher's browser runs the room and phones connect straight to it.

Built with TypeScript and Three.js. The server is a Cloudflare Worker with Durable Objects and WebSockets. Without it, phones connect through PeerJS (WebRTC). No framework.

## What it cannot do

This is a simplified lesson, **not medical training**. In an emergency, call your local emergency number and follow the operator.

- Its percentages come from a model that behaves like CPR. They are not medical data.
- It teaches rhythm and pauses. It cannot teach depth, hand position or breaths.
- Pillow mode has been tested on made-up signals, not yet on many real phones and pillows. Class rooms have been tested with up to 40 simulated phones, not yet with a real class.

[Read the numbers and every limit](docs/model.md).

## Does it teach anything?

**First test, December 25, 2026: five friends of the author.** They answered three questions, played the lesson, and answered the same three again.

| 5 people | Before | After |
| --- | --- | --- |
| Knew the right speed (100 to 120 a minute) | 1 | 4 |
| Knew that blood almost stops within five seconds | 1 | 3 |
| How sure they would try CPR, 1 to 10 | 5.0 | 6.4 |

Five friends, asked right after playing, is a first look and not proof. One of them learned nothing, and one is a trained first-aider who already knew every answer. They also found real problems, which [version 1.0.4](https://github.com/FantazyTV/be-the-heart/releases/tag/v1.0.4) fixed.

**Run the same test yourself:** add `?study` to the lesson's address, and it asks the same three questions before and after. At the end you get one line to copy. If you run it with the server, people can also choose to add their answers to a public page, `/evidence`, which anyone can download. It starts empty and is never filled with examples.

## Tested

| | |
| --- | --- |
| `npm test` | 84 checks of the model, the class rules, the push detector, the texts and the built files |
| `npm run smoke` | plays the whole lesson in Chrome, in both languages, on a phone and a big screen |
| `npm run e2e` | a real server with a teacher and phones: late handovers, lost connections, 40 phones, a server restart, offline use, and the same class without a server |

## Privacy

- No accounts, no cookies, no trackers, nothing loaded from other websites.
- **On GitHub Pages,** a class room uses two outside services to connect: PeerJS introduces each phone to the big screen, and Cloudflare's STUN server tells each browser its own internet address. They see network addresses, and PeerJS sees the room code. Neither sees names or presses. The room lives in the teacher's tab and is gone when it closes.
- **With the server, class rooms** keep first names or nicknames and press times. A room is deleted after two hours without use, and after 12 hours at most. Only the phone itself gets the key to its seat.
- **With the server, study answers** are sent only if you click to share them. The server stores the two sets of answers, the language and the day. No name, no address, no time of day.
- The server uses network addresses to limit how often someone can open rooms or send answers. The app does not store them. Cloudflare, like any host, sees them.

## Sources

1. Heart & Stroke Foundation of Canada, [More cardiac arrests are occurring and few survive](https://www.heartandstroke.ca/what-we-do/media-centre/news-releases/more-cardiac-arrests-are-occurring-and-few-survive): about 60,000 cardiac arrests outside hospital a year in Canada, one every nine minutes, and one in 10 people survive.
2. Heart & Stroke Foundation of Canada, [Restart a heart](https://www.heartandstroke.ca/how-you-can-help/advocate/restart-a-heart): doing CPR and using a defibrillator (AED) can double the chance of survival.
3. Resuscitation Council UK, [Adult basic life support guidelines, 2025](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/adult-basic-life-support-guidelines): 100 to 120 compressions a minute, 5 to 6 cm deep, with as few interruptions as possible.
4. Yu and others, [Even minimal interruptions in chest compression for ventilation significantly decreases coronary perfusion pressure](https://www.ahajournals.org/doi/10.1161/circ.118.suppl_18.S_661-a), Circulation, 2008 (conference abstract, 33 pigs).
5. Yannopoulos and others, [Controlled pauses at the initiation of sodium nitroprusside enhanced CPR](https://pmc.ncbi.nlm.nih.gov/articles/PMC3330189/), Critical Care Medicine, 2012 (32 pigs): during pauses, blood flow in the neck artery was essentially zero.
6. Rajab and others, [Technique for chest compressions in adult CPR](https://pmc.ncbi.nlm.nih.gov/articles/PMC3261806/), World Journal of Emergency Surgery, 2011: change the person who presses every two minutes, and make the switch in less than five seconds.

## Credits and licences

The code is under the [MIT licence](LICENSE). These parts keep their own:

- Anatomy: [open-anatomy-3d](https://github.com/MervinR07/open-anatomy-3d), from BodyParts3D, © The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: parts chosen, simplified and compressed, with distance from the heart added.
- [Three.js](https://threejs.org), MIT. It includes the meshoptimizer decoder, MIT.
- [Instrument Sans](https://github.com/Instrument/instrument-sans), SIL Open Font License 1.1 ([text](assets/InstrumentSans-OFL.txt)).
- [uqr](https://github.com/unjs/uqr), MIT, draws the QR codes.
- [PeerJS](https://peerjs.com), MIT, connects phones on the GitHub Pages site.
- Sounds are made in code. There are no recordings.

## How it was made

Built with Claude, an AI assistant by Anthropic, which wrote code and text under human direction.

The project started on December 24, 2026. That first version survived only as its finished, minified build file. The readable source here was rebuilt from that file: same body, shaders, timing and blood-flow numbers, with new names, comments and tests. The Canadian setting, French, the comparison line, the study mode and the capture mode were added after that, and then the class rooms, pillow mode, the results page and the server.
