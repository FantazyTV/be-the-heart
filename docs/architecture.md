# Architecture

![Up to 40 phones join with a code and send their presses to a live room on a Cloudflare Worker, which runs one blood-flow model and shows it on the class screen. Alone, the lesson works offline.](diagrams/class-room.png)

The picture is an Excalidraw drawing: open [`diagrams/class-room.excalidraw`](diagrams/class-room.excalidraw) to edit it.

## One class, one heart

Each room is one Durable Object, so everyone in a room talks to the same small program.

1. A phone joins with a five-letter code and gets a key to its seat. If it reloads or loses its connection, the key gives the seat back.
2. Phones send only the **times** of their presses. They never send blood flow or scores.
3. The server runs the one heart, 20 times a second, and tells every screen what it does.
4. It compares each phone's clock with its own, so a slow network does not look like a bad rhythm.
5. If the server restarts, the room comes back paused, with everyone still in their seat.

A room is deleted after two hours without use, and after 12 hours at most.

## Without a server

The site on GitHub Pages has no server. `npm run build:pages` swaps `web/server.ts` for `web/direct.ts`: the room then runs in the teacher's browser (`web/desk.ts`) with the same rules, `shared/room.ts`. Each phone gets a direct WebRTC connection to it. PeerJS introduces them and then has nothing more to do.

There is no relay, so a phone must be able to reach the big screen directly. If it cannot, it says so after 15 seconds and suggests the same Wi-Fi or mobile data.

## The light

Each vertex of the arteries and the brain stores its distance from the heart, measured along the vessels. A press starts a wave of light at the heart, and each point lights up when the wave has travelled that far. So the light really does follow the vessels.

## Where things are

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

## Limits the server sets

| What | Limit |
| --- | --- |
| Phones in a room | 40 |
| Messages from one phone | 12 a second, short bursts of 30 |
| New rooms from one internet address | 10 a minute |
| Joins from one internet address | 200 a minute, because a whole class often shares one |
| Shared study answers from one address | 45 a minute |
