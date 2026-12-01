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

- Model and OS: **TODO, fill in at Checkpoint 1** (the lab prints the user agent at the bottom of the page)
- Motion events per second, and whether `acceleration` and `rotationRate` are present: **TODO** (shown under the Record button)

## Sign conventions to watch

- iOS and Android Chrome have historically reported `accelerationIncludingGravity` with opposite signs. The scorer only compares a recording against references from the same phone, so this doesn't matter within one device. References from one OS will **not** transfer to the other without a sign flip.
- `rotationRate` is stored as x = beta, y = gamma, z = alpha so that it lines up with the acceleration axes.
