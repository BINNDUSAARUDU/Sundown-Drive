# Runtime performance and browser limits

The render loop is independent of the simulation accumulator. Controls and
traffic are updated at 120 Hz; the player vehicle solver advances at 360 Hz
through fixed-size physics steps. A catch-up cap limits a delayed browser frame
to 24 control steps rather than replaying unbounded stale input.

The Japan map streamer can compile geometry in a browser `Worker` when workers
are available and the game is served over HTTP(S); it has a main-thread fallback
for local files or unsupported browsers. Rendering, vehicle physics, audio,
weather, and the current rival AI otherwise run on the main JavaScript thread.

The driving HUD reports sampled FPS, mean frame interval, mean update and draw
CPU time per displayed frame, and canvas resolution. JavaScript heap size is
shown only when the browser exposes `performance.memory` (commonly Chromium);
it is omitted elsewhere. These are runtime measurements, not guaranteed frame
rates or a full system CPU/memory profiler.

Brake temperature and fade are integrated independently for each wheel in the
existing fixed-step brake path. The model uses dissipated braking work and
speed-dependent cooling, with weather ambient temperature when supplied.

Native job scheduling, thread affinity, cross-platform deterministic math,
physics debug snapshots, and a zero-allocation physics tick are not provided by
the current browser architecture. The simulation rate is 360 Hz, not 400 Hz.
