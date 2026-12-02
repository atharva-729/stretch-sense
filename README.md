# Stretch Sense: detecting and scoring stretches from phone motion only

## ▶ Start here

<img src="qr.svg" width="160" alt="QR code for the Stretch Sense site">

**https://atharva-729.github.io/stretch-sense/** is the **seated demo**: one exercise with a live voice coach.

- **On a laptop** it shows a QR to scan and the guide video.
- **On a phone:** Enable sensors → Start. First about 10 s of spoken explanation, then two holds so it learns your arm: "arm down by your side, hold still" and "arm straight up, hold it". Every rep is then measured between those two, so it works however the phone is held. Then **10 seated overhead reaches**. Every rep is counted out loud with one tip: *too fast*, *a bit slow*, *not all the way up*, *not even shoulder height*, or praise. At the top of each rep it says *and down, slowly*; if you stop short it says *higher*. The spoken intro has a **Skip intro** button. On screen, a seated figure's arm follows your phone live, with a dashed target line. If the phone doesn't move (say it's left on the desk), the coach says so, and no movement means no reps and a score of 0. At the end you get a plain-language summary ("8 of 10 went all the way up, 2 were too fast on the way down"), a score out of 100 (60 for height, 40 for a steady speed, with the speed targets taken from the trainer's reach), and a daily log with a streak.
- 📱 **The phone stays in your right hand the whole time**, in every exercise. The pages say so everywhere.

**https://atharva-729.github.io/stretch-sense/collab/** is the **group screen**: everyone scans one QR code and does the same 10 reaches together, each person live on the laptop. It's for up to 20 people; past 4, the cards get compact so everyone still fits on one laptop screen.

**https://atharva-729.github.io/stretch-sense/old-routine/** is the full routine from before: six moves, rooms, a trainer QR and the leaderboard. Old links (`lab.html`, `trainer.html`, `routine.html`) open it.

### Seated exercises that work with the phone in the right hand

| Exercise | What the phone sees | For a demo? |
|---|---|---|
| **Overhead reach** (right arm from your side, out and up overhead, back down) | A large, slow tilt of about 150°. The clearest signal, so speed, height and drift can all be coached | **Yes: this is the demo** |
| Side bend (right arm overhead, lean left and right) | Tilt back and forth | Yes |
| Arm circles (right arm out to the side) | A strong repeating tilt | Yes |
| Elbow circles (right hand holding the phone at your right shoulder) | A cone-shaped tilt | Probably |
| Torso twist (phone held at your chest with the right hand) | Rotation about the vertical axis (gyro); gravity barely changes | Probably |
| Forward reach (arm straight in front, up overhead) | A large tilt, like the overhead reach | Yes |
| Neck rolls, shoulder shrugs, wrist circles | The phone in your hand barely moves | No |

### How the coach works (`coach.js`)

All from gravity as the phone sees it, so it works the same on iPhone and Android:
- **Height** is the angle the arm has turned from the start position captured during the get-ready.
- **Speed** is how fast that angle changes.
- **Drift** is how far the arm leaves the side plane, forward or back. The plane is learned from the first good rep.

A rep runs rest → up → top → down → rest. At the end of each rep you get one cue, in this order of priority: reach higher, slower on the way up, lower it more slowly, a little quicker, keep it out to the side, otherwise praise (on every other good rep). Two cues interrupt as they happen: moving too fast (*slower* / *lower slowly*) and drifting forward or back. The targets come from the trainer's overhead-reach takes when there are any (height, and seconds up and down); otherwise 150° high, 2.5 s up and 2.5 s down. Every threshold is in `COACH` at the top of `coach.js`.

**The phone must tilt with the arm.** It is held like an extension of the arm: arm down, the top of the phone points at the floor; arm up, at the ceiling. Held upright the whole time (to read it), it hardly tilts; if the "arm up" hold shows that, the coach explains this once and asks again.

**Tilting only the phone doesn't count.** Turning the phone in your hand at desk level tilts it as much as a real reach. What differs is the circle the phone moves on: about half a metre around the shoulder for an arm, a few centimetres for a wrist. The gyro and the linear acceleration give that radius for every rep (`|a| = r·sqrt(w⁴ + α²)`); under 0.18 m the rep isn't counted and the coach says so. On the trainer's real recordings whole-arm moves come out at 0.3–0.6 m and a move with the phone held at the chest at 0.10–0.13 m. The "Every rep" table shows the radius as *arc*. A phone without gyro or linear acceleration skips the check, and `?nocheck` turns it off. This stops the lazy trick, not a determined one (a bent-elbow swing still counts).

Forward/back drift is **not** coached any more: gravity alone can't tell an arm out to the side from an arm out in front, so the old drift cue fired at the wrong times.

## The full routine (old-routine/)

On a phone: tap **Enable sensors** once, then use the tabs. (A phone that joined a room sees only Routine and Try a move. The trainer's phone sees Trainer, Routine and Data.)

### Routine tab (the demo)

Tap **Start routine**. By default every move runs for 20 s with 6 s in between to change grip, then the whole round runs again. A voice and beeps say what's next, and the stick figure shows the move during the get-ready. At the end you get one routine score and a table of each move's score per set. In a room, the trainer sets the seconds, sets and moves (Trainer tab on the laptop or on the trainer's phone).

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

The default grip is the phone **held firmly in the right hand, arm and wrist straight**. Don't hold it "screen facing you": then a full overhead reach turns the phone only about 90°, so it reads as shoulder height. The seated demo copes with any grip anyway, because it first asks for two holds (arm down, arm straight up) and measures every rep between those two (see `coach.js`). A move that needs a different grip says so in its grip text.

| id | Move | Phone | Main signal |
|---|---|---|---|
| `overhead_reach` | Arm from your side to overhead and back, slowly | Right hand | tilt |
| `elbow_circles` | Fingertips on your shoulders, draw big circles with your elbows | Right hand (on your right shoulder) | tilt |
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
| `index.html` + `demo.js` + `coach.js` | The seated demo (main page): one exercise with a live voice coach |
| `old-routine/index.html` + `app.js` | The full routine on one page. Phone: Routine, Try a move, Trainer and Data tabs |
| `laptop.js` | The laptop screen: Room tab (join QR, stick figures) and Trainer tab (trainer QR, settings, live progress, leaderboard) |
| `figures.js` | Move guides: short videos for overhead reach, elbow circles, side bend and arm circles (`media/moves/`, see `CREDITS.md`); stick figures drawn in code for torso twist and stand up |
| `room.js`, `relay.js` | Rooms over a public MQTT relay (relay copied from desk-band, plus retained messages) |
| `lab.html`, `trainer.html`, `routine.html` | Redirects to the matching tab of the old routine |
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
