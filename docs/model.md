# The model, and its limits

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

- **Flow is not pressure.** The game shows *flow*, which needs compressions to continue. In a study on pigs, a five-second pause cut the *pressure* that feeds the heart muscle by about half, and it took about 12 compressions to recover [(Yu and others, 2008)](https://www.ahajournals.org/doi/10.1161/circ.118.suppl_18.S_661-a).
- **"Almost stops" fits what was measured.** In a study on pigs, flow in the neck artery was essentially zero during pauses of 20 seconds [(Yannopoulos and others, 2012)](https://pmc.ncbi.nlm.nih.gov/articles/PMC3330189/).
- **How fast flow comes back is still debated.** Here it takes about ten presses. An older review speaks of [a minute or so](https://pubmed.ncbi.nlm.nih.gov/16672776/) for the neck artery. A 2026 study of 33 people found that it was back at [the second press](https://www.ahajournals.org/doi/10.1161/circ.154.suppl_1.P2062).
- **100% means "as good as CPR gets in this model"**, not a healthy heartbeat. Real CPR moves much less blood than a beating heart.
- **It cannot feel your hands.** Depth, hand position and letting the chest rise again matter as much as rhythm, and a key cannot teach them. The game says so and links to a real course.
- **Pillow mode does not measure depth.** A soft pillow and a hard one move differently for the same push. It gives speed and pauses only. The detector has been tested on made-up signals, not yet on a range of real phones and pillows.
- **Together mode is a game rule.** How much blood a shared beat moves is a choice, to reward one rhythm. Real CPR has one person pressing at a time.
- **It leaves out** rescue breaths, defibrillator steps, and CPR for children.

This is a simplified lesson, not medical training. In an emergency, call your local emergency number and follow the operator.

## How it is tested

`test/sim.test.mjs` checks the shape of the model: flow is best between 100 and 120 presses a minute, falls when presses are too slow or too fast, and almost stops within five seconds of a pause. The same file runs in the lesson, on the class server and in the tests, so they cannot disagree.
