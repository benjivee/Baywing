# Baywing

A realistic flight simulator that runs in the browser. Fly airliners and military jets over the San Francisco Bay Area, built from real satellite imagery, elevation, runways and 1.7 million building footprints.

## Aircraft

| Passenger | Military |
| --- | --- |
| Boeing 737-800 | F-16C Fighting Falcon |
| Airbus A320neo | F-22A Raptor |
| Boeing 747-400 | A-10C Thunderbolt II |

Dimensions, weights and thrust are published figures. Aerodynamic derivatives are estimates tuned until stall, climb, cruise and landing speeds look right. This is a game, not a training device.

## Run it

It is a static site with no build step. three.js is included in `vendor/`.

```
python3 -m http.server 8000
```

Then open http://localhost:8000. To host it on GitHub Pages, choose Settings, Pages, Deploy from a branch, `main`.

## Controls

| Key | Action |
| --- | --- |
| S / W or arrows | Pitch up / down |
| A / D or arrows | Roll |
| Q / E | Rudder and nosewheel |
| R / F | Throttle (press R again at full power for afterburner) |
| Space, X, K | Brakes, reverse thrust, parking brake |
| G, [ ], B | Gear, flaps, speed brake |
| Z, U, J | Autopilot, autothrottle, automatic landing |
| C, M, P | View, mouse steering, pause |

Gamepads, joysticks and touch screens also work. The full list is under Controls in the simulator.

## Code

- `js/physics.js`: six-degree-of-freedom flight model, engines, landing gear, control laws and autopilot
- `js/aircraft.js`: data for each aircraft
- `js/models.js`: 3D aircraft; `js/cockpit.js` and `js/instruments.js`: cockpits, displays and HUD
- `js/world.js`: terrain, airports, buildings, bridges, lights; `js/sky.js`: atmosphere, clouds and weather
- `js/main.js`: menu, input, cameras, callouts and the approach logic
- `test/flight.test.mjs`: headless flight tests. Run `npm install`, then `npm test`
- `tools/`: scripts that made the files in `assets/`. They download public Sentinel-2, Overture Maps, Terrain Tiles and OurAirports data

## Data credits

- Imagery: contains modified Copernicus Sentinel data 2025
- Buildings and airport layouts: Overture Maps Foundation, © OpenStreetMap contributors, ODbL
- Elevation: Terrain Tiles on AWS (Mapzen, USGS and others)
- Runways: OurAirports, public domain

Airline names and liveries are invented.
