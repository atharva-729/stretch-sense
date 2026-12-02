# Notes

## Reused from desk-band (copied and adapted; desk-band itself is unchanged)

| From `desk-band` | Used here as |
|---|---|
| `docs/play/flute.html`, the Start click handler: `DeviceOrientationEvent.requestPermission()` and `DeviceMotionEvent.requestPermission()` from a tap, then the `devicemotion` listener on `accelerationIncludingGravity`, then the screen wake lock | The **Enable sensors** handler in `lab.html` |
| `docs/play/flute.html`, the overlay pattern (prompt, hint, progress bar, Cancel, `sleep` loop) | The 3-2-1 countdown and recording overlay |
| `docs/play/flute-core.js`: `unit`, `dot` and the idea of reading tilt from the gravity vector rather than from `deviceorientation` beta/gamma (beta flips by 180° when the phone rolls far over) | `stretch-core.js`: tilt is always worked out from gravity |
| `docs/play/flute-core.js` `VecSmoother` (one-pole low-pass on gravity) | `lowpass()` in `stretch-core.js`, run forwards and backwards for zero phase because scoring happens after recording |
| `docs/play/phone.css` (dark theme, cards, buttons, `.seg`, `.row`, `.small`) | `phone.css`, with the stage link strip removed and lab styles added |
| Charting: desk-band draws on plain `<canvas>` (`sonar.js` `EchoMap`, `stage.js`) and uses no chart library | `plot()` in `lab.html`, which is plain canvas too |
| Hosting: plain static files on GitHub Pages, with `.nojekyll` | The same, served from the repo root |
| `?fast` URL flag for tests | The same flag in `lab.html`, plus `?sim` for synthetic motion |

Not taken: the relay, phone link and QR code (multiplayer is out of scope), and the mic and breath detection.

## Test phone

- First real takes (`references/trainer-1.json`) came from an **iPhone on iOS 18.7, Safari**. That phone gives about **60 motion events/s** and provides `acceleration`, `rotationRate` and the orientation angles.
- The iPhone's gravity readings came out **flipped** relative to the standard convention on all 11 takes. This confirms the iOS sign difference, and `gravitySign()` corrected every take.

## Sign conventions to watch

- iOS and Android Chrome have historically reported `accelerationIncludingGravity` with opposite signs. Since references now come from a trainer's phone, `gravitySign()` in `stretch-core.js` fixes this for each recording. The orientation angles beta and gamma give the "up" direction in the phone's axes, `(-sin γ cos β, sin β, cos γ cos β)`. If the gravity readings point clearly the other way, gravity and linear acceleration are negated. The lab notes it when a recording was flipped. It has been confirmed on a real iPhone (every take flipped); **TODO: confirm on an Android phone** (expected: no flip).
- `rotationRate` is assumed to have the same sign on both platforms. **TODO: check** by recording the same `torso_twist` on both.
- `rotationRate` is stored as x = beta, y = gamma, z = alpha so that it lines up with the acceleration axes.

## References come from a trainer

The person building the lab isn't a fitness expert, so the references are recorded by a trainer on `trainer.html`. Each take is checked against the trainer's other takes for that move (moved, at least 2 reps, range and tempo within 0.7–1.4×, shape match ≥ 50%). The point is to get *consistent* references, not perfect ones.

## Changes after the first real takes

- 2 takes labelled `shoulder_roll_hand` were actually arm circles (recorded under the wrong move by mistake). They were relabelled `arm_circles` in `references/trainer-1.json` (marked with a `relabelled` field). `shoulder_roll_hand` was dropped: `shoulder_roll_chest` covers shoulder rolls.
- `stand_up` is now repeated standing up and sitting down. It's judged on up/down speed (`lift`), with one rep per stand-up.
- The real data changed three settings:
  - The rotation rate is low-passed (3 Hz) before pattern matching, because the raw gyro is jittery.
  - The gyro's weight in the pattern match was lowered (`GYRO_SCALE` 150 → 600). Same-move takes came out closer (mean DTW 0.70 vs 1.13 for other moves).
  - The tilt angle is unwrapped, so big side bends don't jump at ±180°. Tilt that keeps turning one way is treated as circles.
- Pattern score is now relative: "as close as the trainer's own takes are to each other" scores 100. While a move has fewer than 2 takes, a fixed bar (`PATTERN_BAR`) stands in.
- Rep peaks are counted on the side of the main signal with the bigger swings, not on whichever side the recording started. `overhead_reach` is the exception (`startsLow`). This fixed side bend take 1, which is lopsided.

## Rooms and the leaderboard (v9)

- `relay.js` is copied from desk-band (`docs/play/relay.js`): a tiny MQTT client over WebSocket to a free public broker. Retained messages were added, so a laptop opened later still gets everyone's totals, the routine settings and the trainer's takes. HiveMQ was reachable from this laptop; Mosquitto wasn't.
- The phone sends only small JSON: live progress, totals (name, seconds, average score, points, routines) and the trainer's reference *summary* for a move (the cycles and numbers the scorer needs, about 20 KB). Raw motion never leaves the phone.
- The leaderboard is calculated on each phone, from that phone's routines in that room, and sent retained. The laptop caches it in localStorage under the room code.
- Tested end to end over the real HiveMQ broker with a laptop page, a trainer phone and two player phones (SIM motion). Settings and takes reached the players, and the board ranked 2 routines above 1 at equal quality.

## Elbow circles replace shoulder rolls (v11)

- The shoulder roll the routine needs is really **elbow circles**: fingertips on your shoulders, elbows drawing big circles, phone in the right hand. `shoulder_roll_chest` was replaced by `elbow_circles` (tilt signal, expected about 60° per circle, about 2.5 s per circle until a trainer records it).
- The old `shoulder_roll_chest` takes in `references/trainer-1.json` no longer match any move, so they're ignored. **Elbow circles has no trainer takes yet.** Until the trainer records it (Trainer QR → Elbow circles × 3), it's scored on range and rhythm against those expected values only.
- Guide videos were relabelled: the both-arms clip is now **arm circles**, overhead reach briefly used a GIF from a commercial fitness app (not licensed for reuse), replaced the same day by a Pexels clip of the same motion, and elbow circles uses a new Pexels clip (see `CREDITS.md`).

## Seated demo with a live coach (v13)

- For the next demo the brief is one exercise, done seated, phone in the right hand. The main page is now that demo (seated overhead reach, 45 s). The previous app moved to `old-routine/`; shared code stays at the root and the old page loads it with `window.STRETCH_BASE = "../"`.
- Live feedback (`coach.js`) runs on every motion event: rep state machine, speed, height, and drift from the side plane, with spoken cues through speech synthesis. It's rate-limited to one cue every 2.5 s, except that corrections at the end of a rep always get through.
- "Phone in your RIGHT hand" is now on every screen and in every move's grip text.

## Laptop screens made for whoever runs them

- Solo page (`index.html`, laptop view): the QR code, the "like this / not like this" grip panel and "How to run it" sit side by side. Everything fits on a 1366×650 screen with no scrolling. "How to run it" has four short steps (Let's go → Allow → Start) and a button to the group screen.
- Group screen (`collab/`):
  - while nobody has joined, an instructions panel for the host (four steps and a "Tell everyone" box; the Instructions button brings it back);
  - a smaller left column;
  - past 4 people, compact cards with a small live figure, so 20 people fit on one 1366×650 screen (live figures are set up again when the size changes).
- `tests/fake-players.html?r=ROOM&b=0&n=20`: simulated phones for the group screen through the real relay. They go ready, then on Begin do 10 reaches and send a score. Checked with 4 and 20.
