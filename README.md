# Stretch Sense: detecting and scoring stretches from phone motion only

## How to use the lab

1. Open **https://atharva-729.github.io/stretch-sense/** on your phone. It needs HTTPS for the motion sensors.
2. Tap **Enable sensors** and allow motion access. iPhone asks for this on a tap.
3. Pick a **move** and a **How**: Good, Half range, Too fast, Shake or Still.
4. To record a reference, tick **Save as a reference** and do the move carefully. Record 3–5 references per move.
5. Tap **Record**. You get a 3-2-1 countdown with beeps, then a 10 s recording, then a double beep at the end. The beeps mean you don't have to watch the screen.
6. You then see the **score with its breakdown** (pattern, range, rhythm, smoothness), what it **looks most like**, and plots of the main signal (detected reps marked), gravity and rotation rate.
7. **Export all as JSON** saves everything to a file. **Import JSON** loads a file back in. **Export references only** produces a file you can commit to `references/`; then add its name to `references/index.json`.
8. The **test matrix** card fills itself in as you record attempts and fakes. **Copy as Markdown** puts it straight into `FINDINGS.md`.

On a laptop, `lab.html?sim` runs the whole page on synthetic motion with synthetic references. That's for trying out the UI only: it's not real data.

---

The bigger idea, for later, is a short group stretch break where everyone's movement drives something shared. Before building that, this repo answers a smaller question: **what can a phone held in the hand actually tell us about a stretch?**

The lab records each stretch from the phone's motion sensors, shows what the signal looks like, and scores it with a simple, explainable scorer. The scorer answers two questions: did they do the move, and how well? **There is no camera, ever.** Phone-only sensing is private, doesn't fight a video call for the camera, and works anywhere.

## Moves

The default grip is the phone in the **right hand, screen facing you, held like you're reading it**. A move that needs a different grip gets its own id (`shoulder_roll_hand` vs `shoulder_roll_chest`).

| id | Move | Phone | Main signal |
|---|---|---|---|
| `overhead_reach` | Arm from your side to overhead and back, slowly | Right hand | tilt |
| `shoulder_roll_hand` | Shoulder rolls, arm hanging relaxed | Right hand | tilt |
| `shoulder_roll_chest` | Shoulder rolls | Flat on the right side of your chest | tilt |
| `torso_twist` | Twist left and right | Both hands, at chest | twist |
| `side_bend` | Bend left and right | Right arm overhead | tilt |
| `arm_circles` | Big arm circles | Right hand, arm straight | tilt |
| `stand_up` (optional) | Stand up from a chair | Right hand | bump |

The fakes are `half_range`, `too_fast`, `shake` (shaking the phone while seated) and `still` (phone on the desk). Each recording is labelled with the move and the "how" it was prompted with, so there's no manual labelling.

## How scoring works (no ML)

All weights and thresholds are in `CONFIG` at the top of [`stretch-core.js`](stretch-core.js).

- **Preprocessing.** Readings are resampled to 50 Hz. Gravity is a zero-phase low-pass of `accelerationIncludingGravity`. Linear acceleration is `acceleration`, or raw minus gravity when the phone doesn't provide it.
- **Main signal** for each move, one number over time:
  - **tilt:** the angle gravity has moved along its main direction of change, in degrees. The direction comes from PCA, so the exact grip doesn't matter.
  - **twist:** the integrated rotation rate about the main gyro axis, in degrees, with drift removed.
  - **bump:** linear acceleration along gravity, in m/s².
- **Activity check.** If mean rotation is under 6 °/s **and** linear acceleration RMS is under 0.35 m/s², the score is 0 with "didn't move".
- **Pattern (35%).** One cycle is cut around each rep, holding gravity direction and rotation rate. Each cycle is compared with DTW to every reference cycle of the move, and the median distance is mapped to 0–1. The same comparison against every move gives **looks most like**.
- **Range (25%).** The main signal's 5–95% spread against the median reference range, capped at 1.
- **Rhythm (20%).** Reps are peaks of the main signal that are prominent enough and far enough apart. The score is the average of steadiness (1 − CV of the rep intervals) and tempo (the rep period against the reference period).
- **Smoothness (20%).** Mean jerk of linear acceleration against the reference. Lower is better.
- **Final score** = weighted sum × 100. Parts that can't be computed yet (no references) are left out and the weights are renormalised. The breakdown is always shown.

## Files

| File | What |
|---|---|
| `lab.html` | The Stretch Lab page (recorder, plots, scorer, test matrix, export and import) |
| `stretch-core.js` | Preprocessing, reps, DTW and scoring. Pure functions with one `CONFIG` block |
| `phone.css` | Styling |
| `references/` | Reference recordings (JSON) plus `index.json`, which lists the files to load |
| `tests/test.html` | Offline pipeline check on synthetic motion (reps, good beats fake, confusion) |
| `tests/synth.js` | The synthetic motion generator. Used only by the test and `?sim` |
| `NOTES.md` | Code reused from desk-band, and the test phone |
| `FINDINGS.md` | Which moves work from a hand-held phone, and why |

Run the offline test in headless Chrome:

```
chrome --headless=new --allow-file-access-from-files --dump-dom tests/test.html
```

## Rules

- Everything runs on the phone: plain static files on GitHub Pages, no server, no login, no build step.
- Recordings are stored in localStorage, with export and import as JSON.
- No camera, no ML models. DTW, peaks and thresholds only.
- No tuning beyond "good beats fake". This is a lab, not a product.

## Open questions

- Phone in hand or phone in pocket? That changes which moves are possible.
- Should scoring be strict (correctness) or just "did you move" (participation)?
- Are references from one person good enough, or does each person need calibration?
- Should this join a breathing break as one 2-minute routine?
