# Findings: what a hand-held phone can tell us about a stretch

> **Status: first real reference takes are in** (one trainer, iPhone, 2 takes per move, 1 for stand-up). Attempts and fakes (half range, too fast, shake, still) on a real phone are still to do. Until then the per-move verdicts lean on the reference takes plus expectations.

## Real reference takes (trainer-1, iPhone)

Source: `tests/refs-report.html`. Each take is scored against the trainer's **other** take of the same move, so a take never matches itself.

| move | takes | reps per take | range per take | take vs other take (score) | verdict |
|---|---|---|---|---|---|
| overhead_reach | 2 | 2, 2 | 166°, 160° | 97, 97 | consistent |
| shoulder_roll_chest (dropped in v11) | 2 | 7, 6 | 78°, 85° | 93, 91 | consistent, but the move was replaced by elbow circles |
| torso_twist | 2 | 2, 2 | 290°, 297° (integrated gyro) | 100, 100 | consistent |
| side_bend | 2 | 2, 2 | 232°, 158° | 100, 95 | consistent in rhythm and shape; take 1 bends much deeper to one side |
| arm_circles | 2 | 5, 5 | 108°, 70° | 98, 93 | consistent |
| stand_up | 1 | 3 | 1.34 m/s | – (needs a 2nd take) | needs more takes |

- "Looks most like" picks the right move for **9 of 10** takes. The miss is side bend take 2, which looks most like overhead reach: both are big tilts with the arm overhead.
- Mean pattern distance is 0.51 between takes of the same move and 1.13 between different moves.
- **Lopsided moves.** Side bend take 1 goes about 200° one way and about 30° the other. The first rule ("the recording starts at the low point") counted only 1 rep for it. Reps are now counted on whichever side has the big swings. The exception is overhead reach, which really does start low (arm at your side). A real person's stretch is rarely symmetric, so this matters for the group game too.

## Per move

| Move | Detectable? | Signal that works | For the group game? | Evidence |
|---|---|---|---|---|
| `overhead_reach` | expected: **yes** | tilt (a ~150° gravity sweep) | expected: yes | TODO |
| `elbow_circles` | expected: **yes** (the phone at the shoulder tilts in a big cone) | tilt | TODO | no trainer takes yet |
| `torso_twist` | expected: **yes** | twist (rotation rate about the vertical; gravity barely moves) | expected: yes | TODO |
| `side_bend` | expected: **yes** | tilt (roll) | expected: yes | TODO |
| `arm_circles` | expected: **yes** | tilt (gravity goes all the way round) | expected: yes | TODO |
| `stand_up` (repeated) | looks **yes** (3 clean reps in the one take) | lift (up/down speed) | TODO | 1 real take |

Checkpoint 2 (rep counts ±1 for `overhead_reach`, `torso_twist`, `arm_circles`): **TODO**.
Moves whose rep counts fail: **TODO**.

## Test matrix (real phone)

Paste the output of **Copy as Markdown** from the lab here. Each cell is mean score (n), scored against the move's own references.

TODO

Checkpoint 3 (good clearly above half-range, shake and still for at least 3 moves): **TODO**.

## Pipeline check on synthetic motion (not real data)

Source: `tests/test.html`, with 4 synthetic references per move and one synthetic attempt per cell. Synthetic motion is idealised (pure rotations plus noise), so these numbers are a best case.

| move | good | half_range | too_fast | shake | still | reps (expected) |
|---|---|---|---|---|---|---|
| overhead_reach | 98 | 72 | 69 | 10 | 0 | 2 (~2) |
| elbow_circles | 99 | 79 | 65 | 42 | 0 | 3 (~4) |
| torso_twist | 100 | 87 | 71 | 45 | 0 | 3 (~3) |
| side_bend | 99 | 84 | 72 | 26 | 0 | 2 (~3) |
| arm_circles | 100 | 56 | 26 | 18 | 0 | 6 (~6) |
| stand_up | 100 | 89 | 82 | 26 | 0 | 3 (~3) |

What this shows about the scorer:
- **Anti-cheat works in principle.** Shake scores 10–45. Its pattern score is 0 and its smoothness is near 0 (for example against `arm_circles`: pattern 0, range 0.42, rhythm 0.38, smoothness 0.04). The range part is what keeps shake from scoring 0 on small moves.
- **Still always scores 0** because of the activity check.
- **Half range scores well on small moves** (87–89). Range is only 25% of the score, and the pattern match is fairly tolerant of amplitude when the motion itself is tiny. Expect the same on real data: for the shoulder rolls, half range and good will be hard to tell apart.
- "Looks most like" picks the right move for every good synthetic attempt.

## Limits

- **Grip dependence.** The pattern match uses the gravity direction in the phone's own axes, so it assumes the same grip as the references. The tilt *range* and rep count are grip-independent, because the main direction comes from PCA. Changing hands or turning the screen away will lower the pattern score.
- **Phone in hand vs pocket.** In a pocket the phone follows the thigh or hip, not the arm. Overhead reach, side bend (arm part) and arm circles become invisible. Torso twist and stand-up might still show up. That would need its own references and is untested.
- **Standing vs sitting.** Untested. Arm moves should look the same. Stand-up only makes sense from sitting.
- **References from one person.** References come from one trainer, and range and tempo are relative to *their* takes. A taller person, someone less flexible or someone slower will score lower on range and tempo for a correct move. Pattern shape should transfer better than amplitude. Per-person calibration (one reference rep at the start) is the obvious fix and is listed as an open question.
- **Cross-platform.** iOS and Android report gravity with opposite signs. Each recording is corrected using the orientation angles, so a trainer's iPhone references can score Android attempts. This was checked on synthetic data (identical scores with flipped references); it still needs checking on two real phones (see `NOTES.md`).
- **10 s windows.** Slow moves like the overhead reach give only about 2 reps per recording, so the rhythm part rests on a single interval.
