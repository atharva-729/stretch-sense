# Stretch Sense: detecting and scoring stretches from phone motion only

## ▶ Start here: one address, scan with your phone

<img src="qr.svg" width="180" alt="QR code for the Stretch Sense site">

**https://atharva-729.github.io/stretch-sense/**

It's one page. Tap **Enable sensors**, then pick a tab:

| Tab | What it's for |
|---|---|
| **Routine** (opens first) | The demo. Every move for 20 s, back to back, 2 sets (about 6 minutes). A voice says what's next, and each move is scored as you go. |
| **Try a move** | One move for 10 s, then the score with its breakdown and plots. Includes the fakes (shake, still, half range, too fast). |
| **Trainer** | The trainer records each move 3 times. Export, then Upload, and every phone scores against those takes. |
| **Data** | The references, the test matrix, every saved recording, and export/import. |

The version label at the bottom of the page (currently **v8 · one page**) shows which version you have. If it's older, reload. Old links (`lab.html`, `trainer.html`, `routine.html`) open the matching tab.

## How to use it

Everything is on one page: **https://atharva-729.github.io/stretch-sense/**. Tap **Enable sensors** once, then use the tabs.

### Routine tab (the demo)

Tap **Start routine**. Every move runs for 20 s with 6 s in between to change grip, then the whole round runs again. A voice and beeps say what's next. At the end you get one routine score and a table of each move's score per set. Change the 20 s, 2 sets or 6 s in `ROUTINE` at the top of `app.js`.

### Trainer tab (setting the references)

1. For each move, tap **Record take** and do the move the way you want people to do it, 3 times. The takes don't have to be perfect, but they should be **the same each time**: same grip, same range, same pace.
2. After each take a quick check compares it with your other takes: moved, reps, range, tempo and shape. Tap **Keep**, or **Redo** if it got flagged.
3. Tap **Export reference pack**, then **Upload it to the site**. That opens GitHub's upload page for `references/`: pick the file and tap **Commit changes**. That's the only step. Every phone picks it up right away. (The site lists the folder itself, and a GitHub Action keeps `references/index.json` up to date as a fallback.) Without GitHub access, send the file to whoever runs the site, or load it on a phone with **Import JSON** in the Data tab.
4. To check the takes, open `tests/refs-report.html` on the site. It scores each take against the trainer's other takes and flags any move whose takes disagree.

References from an iPhone work on Android and the other way round. Each recording's gravity sign is checked against the orientation angles and corrected.

### Try a move tab

Pick a **move** and a **How** (Good, Half range, Too fast, Shake or Still), then tap **Record**: 3-2-1, 10 s, then a double beep. You see the **score with its breakdown** (pattern, range, rhythm, smoothness), what it **looks most like**, and plots of the main signal (reps marked), gravity and rotation rate.

### Data tab

The references per move, the **test matrix** (mean score for each move and each way of doing it; **Copy as Markdown** for `FINDINGS.md`), every saved recording (tap one to see it in Try a move), and **Export / Import JSON**.

On a laptop, `index.html?sim` runs the whole page on synthetic motion with synthetic references. That's for trying out the UI only: it's not real data.

---

The bigger idea, for later, is a short group stretch break where everyone's movement drives something shared. Before building that, this repo answers a smaller question: **what can a phone held in the hand actually tell us about a stretch?**

The app records each stretch from the phone's motion sensors, shows what the signal looks like, and scores it with a simple, explainable scorer. The scorer answers two questions: did they do the move, and how well? **There is no camera, ever.** Phone-only sensing is private, doesn't fight a video call for the camera, and works anywhere.

## Moves

The default grip is the phone in the **right hand, screen facing you, held like you're reading it**. A move that needs a different grip gets its own id (e.g. `shoulder_roll_chest`).

| id | Move | Phone | Main signal |
|---|---|---|---|
| `overhead_reach` | Arm from your side to overhead and back, slowly | Right hand | tilt |
| `shoulder_roll_chest` | Shoulder rolls | Flat on the right side of your chest | tilt |
| `torso_twist` | Twist left and right | Both hands, at chest | twist |
| `side_bend` | Bend left and right | Right arm overhead | tilt |
| `arm_circles` | Big arm circles | Right hand, arm straight | tilt |
| `stand_up` | Stand up from the chair and sit back down, again and again | Right hand | lift |

The fakes are `half_range`, `too_fast`, `shake` (shaking the phone while seated) and `still` (phone on the desk). Each recording is labelled with the move and the "how" it was prompted with, so there's no manual labelling.

## How scoring works (no ML)

All weights and thresholds are in `CONFIG` at the top of [`stretch-core.js`](stretch-core.js).

- **Preprocessing.** Gravity readings are flipped to the standard sign if they disagree with the orientation angles (iPhone vs Android). Readings are resampled to 50 Hz. Gravity is a zero-phase low-pass of `accelerationIncludingGravity`. Linear acceleration is `acceleration`, or raw minus gravity when the phone doesn't provide it.
- **Main signal** for each move, one number over time:
  - **tilt:** the angle gravity has moved along its main direction of change, in degrees. The direction comes from PCA, so the exact grip doesn't matter.
  - **twist:** the integrated rotation rate about the main gyro axis, in degrees, with drift removed.
  - **lift:** up/down speed, in m/s. This is linear acceleration along gravity, integrated, with slow drift removed. Each stand-up is one peak.
- **Activity check.** If mean rotation is under 6 °/s **and** linear acceleration RMS is under 0.35 m/s², the score is 0 with "didn't move".
- **Pattern (35%).** One cycle is cut around each rep, holding gravity direction and rotation rate. Each cycle is compared with DTW to every reference cycle of the move, and the median distance is mapped to 0–1. The same comparison against every move gives **looks most like**.
- **Range (25%).** The main signal's 5–95% spread against the median reference range, capped at 1.
- **Rhythm (20%).** Reps are peaks of the main signal that are prominent enough and far enough apart. The score is the average of steadiness (1 − CV of the rep intervals) and tempo (the rep period against the reference period).
- **Smoothness (20%).** Mean jerk of linear acceleration against the reference. Lower is better.
- **Final score** = weighted sum × 100. Parts that can't be computed yet (no references) are left out and the weights are renormalised. The breakdown is always shown.

## Files

| File | What |
|---|---|
| `index.html` + `app.js` | The whole app on one page: Routine, Try a move, Trainer and Data tabs |
| `lab.html`, `trainer.html`, `routine.html` | Redirects to the matching tab (old links and QR codes keep working) |
| `ui.js` | Shared helpers: sensors, countdown recorder, beeps, plots, storage, export |
| `stretch-core.js` | Preprocessing, reps, DTW and scoring. Pure functions with one `CONFIG` block |
| `phone.css` | Styling |
| `references/` | Reference packs (JSON) from the trainer. Drop a file in and it counts. `index.json` is rebuilt by `.github/workflows/references-index.yml` |
| `tests/refs-report.html` | Report on the real reference takes: sign fix, reps, range, and each take scored against the other takes |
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

- Who records the references? The plan is a trainer, using the Trainer tab.
- Phone in hand or phone in pocket? That changes which moves are possible.
- Should scoring be strict (correctness) or just "did you move" (participation)?
- Are references from one person good enough, or does each person need calibration?
- Should this join a breathing break as one 2-minute routine?
