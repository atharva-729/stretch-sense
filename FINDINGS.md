# Findings: what a hand-held phone can tell us about a stretch

> **Status: waiting for real recordings.** The per-move verdicts below are *expectations* until the test matrix from a real phone is pasted in. The only measured numbers so far are from **synthetic** motion, which checks that the pipeline works, not that the moves are detectable.

## Per move

| Move | Detectable? | Signal that works | For the group game? | Evidence |
|---|---|---|---|---|
| `overhead_reach` | expected: **yes** | tilt (a ~150° gravity sweep) | expected: yes | TODO |
| `shoulder_roll_hand` | expected: **weak** | tilt (a few degrees of wobble) | TODO | TODO |
| `shoulder_roll_chest` | expected: weak to yes | tilt plus rotation | TODO | TODO |
| `torso_twist` | expected: **yes** | twist (rotation rate about the vertical; gravity barely moves) | expected: yes | TODO |
| `side_bend` | expected: **yes** | tilt (roll) | expected: yes | TODO |
| `arm_circles` | expected: **yes** | tilt (gravity goes all the way round) | expected: yes | TODO |
| `stand_up` | expected: weak | bump (vertical acceleration) | TODO | TODO |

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
| overhead_reach | 93 | 56 | 50 | 10 | 0 | 2 (~2) |
| shoulder_roll_hand | 97 | 81 | 63 | 36 | 0 | 4 (~5) |
| shoulder_roll_chest | 99 | 86 | 68 | 41 | 0 | 5 (~5) |
| torso_twist | 99 | 80 | 62 | 26 | 0 | 3 (~3) |
| side_bend | 98 | 77 | 62 | 26 | 0 | 2 (~3) |
| arm_circles | 98 | 56 | 26 | 18 | 0 | 6 (~6) |
| stand_up | 100 | 86 | 74 | 32 | 0 | 1 (~1) |

What this shows about the scorer:
- **Anti-cheat works in principle.** Shake scores 10–41. Its pattern score is 0 and its smoothness is near 0 (for example against `arm_circles`: pattern 0, range 0.42, rhythm 0.38, smoothness 0.04). The range part is what keeps shake from scoring 0 on small moves.
- **Still always scores 0** because of the activity check.
- **Half range scores well on small moves** (shoulder rolls 81–86). Range is only 25% of the score, and the pattern match is fairly tolerant of amplitude when the motion itself is tiny. Expect the same on real data: for the shoulder rolls, half range and good will be hard to tell apart.
- "Looks most like" picks the right move for every good synthetic attempt.

## Limits

- **Grip dependence.** The pattern match uses the gravity direction in the phone's own axes, so it assumes the same grip as the references. The tilt *range* and rep count are grip-independent, because the main direction comes from PCA. Changing hands or turning the screen away will lower the pattern score.
- **Phone in hand vs pocket.** In a pocket the phone follows the thigh or hip, not the arm. Overhead reach, side bend (arm part) and arm circles become invisible. Torso twist and stand-up might still show up. That would need its own references and is untested.
- **Standing vs sitting.** Untested. Arm moves should look the same. Stand-up only makes sense from sitting.
- **References from one person.** References come from one trainer, and range and tempo are relative to *their* takes. A taller person, someone less flexible or someone slower will score lower on range and tempo for a correct move. Pattern shape should transfer better than amplitude. Per-person calibration (one reference rep at the start) is the obvious fix and is listed as an open question.
- **Cross-platform.** iOS and Android report gravity with opposite signs. Each recording is corrected using the orientation angles, so a trainer's iPhone references can score Android attempts. This was checked on synthetic data (identical scores with flipped references); it still needs checking on two real phones (see `NOTES.md`).
- **10 s windows.** Slow moves like the overhead reach give only about 2 reps per recording, so the rhythm part rests on a single interval.
