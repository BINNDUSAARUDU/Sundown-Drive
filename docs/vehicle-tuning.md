# Vehicle tire compounds

Open **Tuning > Tire Pressure** to select a compound for the current car. The
selection is saved with that car's local tune and affects the existing tire
model's temperature window, dry grip, wet response, and snow/ice grip:

| Compound | Intended use |
|---|---|
| Street | General-purpose road driving |
| Semi-Slick | Dry-road grip with a narrower wet-weather margin |
| Slick | Maximum grip in warm, dry conditions |
| Wet | Rain and standing water |
| Winter / Studded | Snow and ice |

These are game simulation profiles, not real tire specifications. Existing
version 1 tune files and browser saves remain loadable; their tire choice starts
at that car's factory compound unless a compound is included in the file.
The career menu and tune editor share the same per-car selection; tire upgrades
unlock semi-slick and wet profiles at level one, and slick and winter profiles
at level two. Legacy `road` and `sport` selections map to Street and Semi-Slick.
Career progress and tunes are saved locally. Configured online leaderboards are
separate; multiplayer vehicle setup synchronization is not implemented.

Brake temperature is simulated independently at each wheel. Braking work heats
the brake assembly, while cooling increases with vehicle speed and uses the
weather system's ambient temperature when available. Above the modeled fade
threshold, available brake torque falls progressively; the live **Wheels**
telemetry view reports brake temperature and remaining brake output. This is a
gameplay model, not a validated brake-material or rotor-temperature prediction.
