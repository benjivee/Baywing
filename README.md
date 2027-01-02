# Contrail

A flight simulator with air combat that runs in the browser. Fly 220 aircraft, 20 of them helicopters, and fight in 87 of them.

The main world is the **real Earth**: one continuous globe with real heights, coasts, roads, buildings and 45,592 airports, loaded while you fly (see below).

There are also ten smaller environments for battles and training. San Francisco Bay is a real place, the other nine are fictional and made by the scripts in `tools/`:

- **Tarrow Isles**: two rival coasts face each other across a strait, with seven airfields, mountains, towns, ships and ground targets. Battles, dogfights and ground attack missions take place here
- **San Francisco Bay**: built from satellite imagery, elevation, runways and 1.7 million building footprints
- **Lowmark** (Western European countryside), **Veresk Plain** (Eastern European winter), **Qasr Basin** (desert), **Karwald Alps** (high mountains), **Rio Tarumã** (jungle), **Calanera Coast** (Mediterranean), **Maluhi Islands** (tropical islands) and **Skarnes** (Arctic). Each is 65 by 65 km, with five airfields, towns, its own plants and houses, sun height and climate. Snow lies all year in the winter and Arctic maps, and rain falls there as snow

## The real Earth

- **Where** in the menu: turn and zoom the globe, search 45,592 airports, cities and countries by name or code, filter them, read what is known about an airport, and choose where to start, stop and land. **Free flight** needs only an airport: pick one and start there, without a destination
- **Starts**: runway, parking stand, beside a hangar, final approach, in the air at any height, cruising, high and fast, or on open water in a seaplane
- **No borders**: positions are latitude, longitude and height on the WGS84 ellipsoid. The scene is a local, level piece of it that moves along with the aircraft, so the physics keeps its precision anywhere, and the ground curves away as it should
- **Navigation**: the box in the corner shows position, next point, distance, bearing and arrival. **M** opens the map of the world during the flight, where you can change the route. **2** lets the autopilot follow it, down to an automatic landing. On the map you can also jump ahead over a long stretch: time passes and fuel burns as if you had flown it. **T** speeds time up to 16 times in cruise
- **Route for your aircraft**: the path is worked out from the speed, bank, climb and descent of the aircraft you fly and its present weight, with the wind. It leaves along the runway, turns on arcs the aircraft can fly, climbs, cruises, starts down in time, slows, and joins the extended centreline before the glide path. A fighter, an airliner and a Cessna get different routes to the same runway
- **Landing runway**: the real direction of each runway comes from its two measured ends. The game suggests the one with the best wind and enough length, and you can choose another under **Land on**. Runways without a known position are listed but never given a made-up direction. Runways taken from OpenStreetMap and figures that are estimated say so
- **Changes on the way**: a new destination, runway or aircraft, a lasting change of wind, too much speed, too much height or flying off the path brings a new route from where you are. An approach that is too high, too fast or not lined up becomes a go-around, and **2** during an automatic landing goes around too
- **On the maps and in the view**: flown, climb, cruise, descent and approach each have a colour, the next point is marked, and gates show the glide path near the runway. **Flight plan** on the map lists course, height, speed, distance and time for every point
- **Time and weather**: free flight starts with the time of this moment and the live weather at the airport and along the way. Both can be set by hand instead. The sun stands where it really does for the date, time and place

What is real, and what is filled in:

- Real: heights, coasts, rivers, woods, roads, building outlines, runways (position, length, width, surface), and taxiways, aprons, terminals and hangars where OpenStreetMap has them
- Filled in: the look of buildings, heights of buildings that the map does not give, trees within a wood, light patterns, markings and approach lights by the usual rules, parked aircraft and vehicles, windsocks and a tower where the map has none
- An airport without known runway ends has no runway drawn. The flight then begins in the air
- Not there: published approach procedures, airspace, gate numbers, battles, the aircraft carrier and moving grass
- `js/earth/` needs map servers, all free and without a key: AWS (heights, Overture Maps), EOX (satellite pictures), NASA GIBS (backup pictures) and Open-Meteo (live weather only). Without them the ground stays coarse, and the flight goes on

CesiumJS does the geodesy, the tile scheme and the scheduling of requests. Everything is drawn by Three.js in one scene.

## Air traffic

On the real Earth other aircraft fly with you. Choose the kind under **Settings, Game**, under **Where**, or in the flight menu. The two kinds never mix, and names and symbols always say which it is: blue and SIM, or green and LIVE.

- **Simulated**: a daily timetable on real airline routes (OpenFlights, as of June 2014, with the types each airline used), plus invented private, military and cargo flights. It decides by the game's clock who is where, anywhere on Earth. Aircraft push back, taxi, wait, take off, climb, cruise, descend and land within the limits of their type and clear of the ground. A runway holds one of them at a time. These are not aircraft that are really in the air, so no airline is named: they have only a made-up flight number
- **How much**: Very low, Low, Medium, High, Very high
- **Tower**: tells you when the runway is free, gives you a place in the row, and sends arrivals around when you are in the way. This is simplified, not real air traffic control
- **Look closer**: radar, the map of the world (M) with filters, a card for each aircraft, a camera that follows one (**6**), and warnings when one comes too close. You can collide with simulated aircraft
- Left out: flights at airports where no path clear of the mountains was found, such as Aspen, Sion and Paro. Taxiing follows OpenStreetMap; where that has no taxiways, their movements on the ground are simplified, and their card says so

### Live air traffic

**Live** shows real aircraft where they are now, received by volunteers with ADS-B receivers, through [adsb.fi](https://adsb.fi) and [adsb.lol](https://adsb.lol). These services do not let web pages read them directly, so a small relay program is needed. It comes with the game and needs only [Node](https://nodejs.org) 18 or newer:

```
git clone https://github.com/benjivee/Contrail
cd Contrail
node tools/relay.mjs
```

Then open http://localhost:8080, and choose **Live**. The relay can also run on a server: see the notes at the top of `tools/relay.mjs`, and enter its address under Settings, Air Traffic.

- Between two reports an aircraft is moved on along its course for 30 seconds at most. After 45 seconds without a report it leaves the view, and stays on the map in grey, with the time of its last report, for five minutes
- When the services cannot be reached the game says so and shows when the last data came. Nothing is filled in
- Origin and destination are looked up by call sign at adsbdb.com and can be wrong. Liveries are invented, and types the game has no model of are shown as a similar one, which the card says
- Live aircraft do not see you, and you cannot collide with them

## Hangar and menu

The menu is one screen. The chosen aircraft stands in a 3D hangar, and each choice is made in one place only:

- On top: **Free flight**, **Battle** or **Training**, with **Career** and **Settings** on the right
- At the bottom, four boxes that show what is chosen now: **Aircraft**, **Where** (or **Battle**, or **Exercise**), **Weather and time**, **Fuel and weapons**. A click opens the box, another click or **Done** closes it
- One red button, **Fly**, starts the flight. When something stops it, the button opens the box that needs a change

**Aircraft** lists all 220 in ten groups with search, filters and favourites; **Details** (special features and figures) and **Paint** are beside the aircraft. **Where** holds the globe, the airport search, the way to begin, and, after **Add a destination**, stops, landing runway, flight plan and saved routes. **Exercise** also holds the place and the rules. Keys: / searches, Escape closes a panel.

**Esc** or **P** in flight opens the flight menu and stops the flight: weather and time, aircraft (condition, repair, fuel, systems, ground crew), targets and traffic, replay and flight record, settings, restart, back to the hangar. **Tab** opens the same menu while you fly on.

The figures come from the flight model. Country, first flight, crew and engine names are commonly quoted facts that were not checked one by one.

## Training

46 optional exercises in six lists under **Training**, or during any flight without a battle (press 8, or Targets and traffic in the flight menu).

- Air to air: balloons, drones, enemy fighters, guns-only dogfight, patrols, bombers, transports, helicopters, interception, missile training.
- Ground attack: parked vehicles, moving convoy, tanks, installations, a factory district, an enemy airfield, a defended base, radar hunting, rockets, guided missiles, a bombing circle and an air defence range.
- Naval attack: ships at anchor, ships under way, naval bombing, a defended convoy, a carrier group.
- Flying lessons: takeoff, landing, carrier landing, formation, aerobatics, low-level course, climb, speed runs, navigation, carrier takeoff, precision landing, engine failure, emergency landing, stall recovery, high-G turns, missile evasion.

Rules can be changed: difficulty, markers, new targets for destroyed ones, and whether enemy fire does damage (off by default, so hits are only counted). Best results are kept for each aircraft. Exercises that an aircraft or its load cannot do say why.

## Airfields and carrier

- Every airfield has hangars, a tower, parked aircraft, vehicles, signs, windsocks, holding points and floodlights. On the San Francisco Bay map the runways, aprons and building outlines are real, but the towers, fuel tanks and parked aircraft are placed by the program
- **Cruising start**: every aircraft that takes off by itself can begin at its own normal cruising height and speed, from 1,200 m in the Joby to 20,400 m in the U-2
- **High and fast start**: supersonic aircraft can begin at the height of their top speed, already near it. The SR-71 starts at Mach 3.0 and 24,400 m, which otherwise takes a climb of 8 to 13 minutes
- **Helicopters**: the rotor is calculated from blade pitch, air flow and engine power, so ground effect, sinking in the rotor's own wash, limited power in the hover and landing with a dead engine all come out of the same sums. Top speed, climb and fuel use were matched to published figures. The keys are War Thunder's own defaults: **W** and **S** move the collective, which stays where you leave it and holds the height in the middle; the mouse or **Shift** sets the nose; **A D** rolls, **Q E** turns, **H** is hover mode. Nose up is **Space** instead of Ctrl, because a browser closes the page on Ctrl with W. On the real Earth helicopters start on a helipad at the 2,929 airports that have one on the map (`assets/earth/helipads.tsv`, made by `tools/earth/helipads.py` from Overture Maps and OurAirports)
- **Parked start**: green lights lead from the stand to the chosen runway
- **Aircraft carrier**: 19 aircraft can use it. The ship lies at anchor or sails into the wind at 12 m/s, and turns round before it meets land. The catapult fires at full power, four wires stop you if the hook is down, and the deck crew directs you
- **Ground crew**: stop on an airfield or on the deck and they drive up to refuel, rearm and repair. That takes time, and moving stops the work
- **Cold start**: from a parking stand you can start the aircraft step by step (**I** does the next step), in the order that its type needs. Walk round it in the flight menu, or **Enter** once the start is done, gets you out to walk round it and look at the damage

## Combat

Pick a military aircraft and the Tarrow Isles, then a mission: a full battle, a dogfight or a ground attack. You have three aircraft. Computer pilots fly the same physics as you do, and come in three skill levels.

- Guns, heat-seeking and radar missiles, ground-attack missiles, rockets, bombs and flares, depending on the aircraft
- Damage to wings, tail, engine and fuselage changes how the aircraft flies
- Anti-aircraft guns, missile launchers, tanks, depots and ships
- Search radar, radar warning receiver, missile warning and chaff, only on aircraft that carry them. Names and fits are published ones; ranges are round figures
- Launchers and guns search, track, fire and reload, and can be blinded by destroying their radar
- Drop tanks, torpedoes and rockets where the aircraft had them
- Stop at a friendly airfield to repair and rearm

Weapon loads and damage are simplified for the game.

## Flight physics

- **Sound barrier**: drag climbs steeply near Mach 1 and eases off past it. The lift moves aft, the controls lose bite and the aircraft shakes. Aircraft that were never built for it pitch down and stop answering the stick.
- **Shock waves**: a vapour cone forms around Mach 1 in damp air. From outside, a supersonic aircraft is silent until its Mach cone reaches you, then you hear the double boom.
- **Energy**: hard turns cost speed, propellers lose efficiency in a slow climb, and jet engines lose thrust in thick warm air at speed.
- **Wings in six strips**: each part of the wing meets its own airflow, so a wing can stall on one side, drop and spin. Each aircraft has its own stall warning, buffet and wing drop.
- **Handling from design**: inertia, wing loading, sweep, tail size and span set how an aircraft turns, rolls and holds its energy. Propeller torque, stiff controls at speed, slats and carburettors that cut out under negative g are there where the real aircraft had them.
- **Failures**: an engine failure swings the aircraft towards the dead side, damage changes lift and drag, and flaps tear off when they are out too fast. Weapons add weight and drag until they leave.
- **Weather**: heat and height thin the air. Gusts, thermals, hill winds and storm drafts move the aircraft, and wet or icy runways lengthen the stop.
- **Limits**: wings break under too many g. Flying past the maximum speed breaks nothing and gives no warning. Warbird controls get heavy in a dive. In full realism, a held stall drops a wing into a spin.

Readouts use War Thunder's metric units (km/h, metres, m/s). There is one speed, the true speed through the air; stall marks and speed limits are shown to match it. Knots and feet are available under Settings, Interface.

## Landings and crashes

Each aircraft stands on its own landing gear, with springs, dampers, tyres and strength worked out from its weight, size and landing speed. Carrier aircraft get stronger legs. Struts compress and rebound, so a bounce comes from the physics. Tyres spin up, grip, skid, lock and burst, and a wet or icy runway takes longer to stop on.

What a crash does depends on speed, angle, weight and the part that hits first. Legs fold, propellers stop, engines, wing pieces, fin and tail come off, and the rest flies or slides on with what is left. Aircraft can also land on the belly, ditch, burn, or collide in the air.

On the way down a panel shows speed, descent, height, landing angle, the runway line, crosswind, gear and flaps. After landing you get a result from Perfect to Crash landing, with the figures and the reasons.

After a crash: Enter for the options, Backspace to fly again, V (C with classic keys) for another camera, Y for the replay. The crash camera and the slow motion can be changed in Settings.

## Damage

Every part of an aircraft has its own condition: three sections of each wing, ailerons, flaps, tailplanes, elevators, fin, rudder, nose, fuselage, tail, tanks, electrics, each engine, propeller and landing gear leg. Strength comes from the aircraft's weight and type, with extra figures for aircraft known to be tough or fragile. These are estimates, not published figures.

- **Flight**: a damaged wing lifts less and pulls to one side. It carries less load too, so a hard turn that a whole wing survives can break it. Control surfaces lose effect, jam or lose their cables, bent propellers shake, and fuel leaks away.
- **Engines and systems**: engines overheat, lose oil or coolant, burn and stop one by one. Hydraulic and electric failures matter most on aircraft that rely on them.
- **Fire**: it eats into the parts around it, spreads, burns out or ends in an explosion. Airliners and most modern jets carry extinguishers.
- **Looks**: holes, torn edges, soot, smoke, leaks and lost parts build up on the model, and show in the replay.

A small diagram and at most four warnings appear once something is damaged. **7** opens the full condition report. In free flight you can also hit, burn or tear off a part there and repair everything. The key left of **1** fires the extinguisher.

## Display, cameras and sound

- Landing gear and airbrakes move in 3D: doors open, legs fold into cut-out bays, doors close. Each aircraft has its own layout. Aircraft without airbrakes in real life have none, and high air pressure stops an airbrake from opening fully
- Outside the cockpit, a flight display shows heading, speed, Mach, G, throttle with afterburner, altitude, climb, fuel left, and only the gear, flap, airbrake and weapon readouts that matter at the time. Warnings flash above it.
- The bomb camera, on aircraft with bombs, looks down at the place where a bomb dropped now would hit. Key `6` follows the last bomb, rocket or missile you fired.
- Cockpits have a panel of warning lamps for stall, speed, terrain, engine, fuel and gear.
- Engine sound is generated from each aircraft's engine type, cylinders and speed. It changes with direction, distance and closing speed, and is muffled in the cockpit. No recordings are used.

## Flight recorder and replay

The recorder writes down every flight once a second. **Y** replays the last five minutes with a timeline, speeds, and chase and cockpit cameras. The report under Pause has charts of altitude, speed and load, a list of what happened with a button to watch each moment, a logbook, and a CSV file to save.

## Aircraft

| Type | Aircraft |
| --- | --- |
| Small propeller planes | Cessna 172, Cessna 152, PA-28 Cherokee, Bonanza V35, Cirrus SR22, Diamond DA40, Super Cub, DHC-2 Beaver, PC-6 Porter, Maule M-7 |
| Private and business jets | Citation CJ4, Citation X, Global 7500, Gulfstream G650, Gulfstream G700, Falcon 7X, Phenom 300, HondaJet, Learjet 75, Pilatus PC-24 |
| Passenger planes | 737-800, 737 MAX 8, 747-400, 747-8, 777-300ER, 777X, 787-9, A220-300, A320neo, A321XLR, A330-300, A330neo, A350-900, A350-1000, A380, Concorde |
| Fighter jets | F-16C, F-15 Eagle, F-22A, F-35A, F/A-18 Super Hornet, F-14 Tomcat, Typhoon, Rafale, JAS 39 Gripen, Su-57, Su-35, MiG-29, MiG-31, J-20, Mirage 2000 |
| Bombers and attack aircraft | B-2 Spirit, B-21 Raider, B-52, B-1B Lancer, A-10C, Su-25, AV-8B Harrier, Tornado, F-111, A-1 Skyraider |
| Cargo and transport planes | C-130 Hercules, C-17, C-5 Galaxy, A400M Atlas, An-124 Ruslan, An-225 Mriya, 767F, 777F, A330-200F, C-23 Sherpa |
| Helicopters | Robinson R44, H125, H145, JetRanger, MD 500E, Bell 47G, AW139, UH-1H Huey, UH-60 Black Hawk, CH-47 Chinook, CH-53E, Mi-17, Mi-26, Lynx, S-64 Skycrane, AH-64D Apache, AH-1Z Viper, Mi-24, Ka-52, Tiger |
| Historical aircraft | Spitfire, P-51 Mustang, Bf 109, A6M Zero, Fw 190, Hurricane, DC-3, B-17, Lancaster, Mosquito |
| Special and unusual aircraft | SR-71 Blackbird, U-2, E-3 Sentry, E-2 Hawkeye, P-8 Poseidon, V-22 Osprey, V-280 Valor, Be-200, CL-415, Dornier Do 31 |
| Experimental and futuristic aircraft | X-15, Bell X-1, X-47B, X-37B, X-59, XB-70 Valkyrie, X-43, Proteus, Boom Overture, Joby S4 |

Dimensions, weights, power and top speeds are published figures where they exist. A few aircraft with little official data (777X, Su-57, J-20, B-21 Raider, V-280 Valor, X-59, Boom Overture, Joby S4) use estimates. Aerodynamic derivatives are estimates tuned until stall, climb, cruise and landing speeds look right. This is a game, not a training device.

Some aircraft start in their own way: seaplanes can start on the water, vertical takeoff types rise straight up, and rocket planes are dropped from a carrier aircraft and glide home.

## Run it

It is a static site with no build step. three.js is included in `vendor/`.

```
python3 -m http.server 8000
```

Then open http://localhost:8000. To host it on GitHub Pages, choose Settings, Pages, Deploy from a branch, `main`.

## Controls

The default is mouse aim in the style of War Thunder: move the mouse to place the aim circle, and the aircraft flies to it.

| Key | Action |
| --- | --- |
| Mouse | Aim |
| W / S | Throttle up / down (press W again at full power for afterburner; S brakes on the ground) |
| A / D, Q / E | Roll, rudder |
| Down / Up | Pitch up / down |
| F, G, H | Flaps, gear, airbrake |
| Left mouse | Fire guns (V with classic keys) |
| R | Fire missile, or rockets (Enter with classic keys) |
| Space, X | In a battle, in the air: drop bombs (helicopters: C), release flares |
| T, middle mouse | Next target |
| 1, 2, 3, 4 | Autopilot, follow the route, automatic landing, autothrottle |
| 5, 6, 7, 8 | Radar, follow your weapon or another aircraft, condition report, training |
| V | Tap: change view (chase, cockpit, and a bomb camera on aircraft with bombs). Hold: look around with the mouse while the aircraft flies on |
| C, Z | Open or close the canopy, zoom (hold) |
| Y | Replay the last five minutes |
| Tab | Flight menu while you fly on |
| M | Map of the world |
| Enter | Stopped on the ground: walk round the aircraft |
| B | Parking brake on the ground, tailhook in the air |
| Key left of 1 | Fire extinguisher |
| , . | Swing nozzles or rotors forward / down |
| Space, X | On the ground: brakes, reverse thrust |
| I, J, L, N, P | Ignition, jettison tanks, lights, noise, pause |

Gamepads, joysticks and touch screens also work. The full list is under Controls in the simulator.

## Code

- `js/undercarriage.js`: the 3D landing gear of every aircraft (doors, legs, wheels, bays); `js/airbrakes.js`: the 3D airbrakes and spoilers; `js/bays.js`: the bomb and missile bays, their doors and the weapons inside; `js/mech.js`: cuts doors, panels and bays out of an aircraft's skin; `js/systems.js`: gear times and airbrake drag, limits and speeds per aircraft. `tools/gear.mjs` draws contact sheets of both
- `js/gear.js`: landing gear and airframe strength of every aircraft; `js/contact.js`: tyres, struts, impacts, water and damage; `js/landing.js`: judges a landing; `js/wreck.js`: loose parts, sparks, dust and marks
- `js/damage.js`: condition of every part, engine and system, and what it does to the flight; `js/damageview.js`: diagram, warnings and condition report; `js/scars.js`: holes, soot, bent metal, smoke and leaks; `js/looks.js`: which shape each aircraft uses
- `js/physics.js`: six-degree-of-freedom flight model, engines, landing gear, control laws and autopilot
- `js/fleet.js`: the hangar, one compact row of data per aircraft; `js/aircraft.js`: six hand-tuned aircraft
- `js/shapes.js`: the outline of each aircraft in metres (fuselage, wing, tail, intakes, canopy); `js/airframe.js`: turns it into a 3D model; `js/models.js`: shapes, paint and the six detailed models; `js/cockpit.js` and `js/instruments.js`: cockpits, displays and HUD
- `js/combat.js`: battles, computer pilots, weapons, damage and the combat display; `js/arms.js`: what each aircraft carries; `js/ground.js`: ground targets and ships; `js/fx.js`: smoke, fire and tracers
- `js/maps.js`: every environment: starting places, plants, houses, sun and climate; `js/world.js`: draws the maps: terrain, airports, buildings, bridges, lights; `js/sky.js`: atmosphere, clouds and rain; `js/weather.js`: the 13 kinds of weather and the wind, gusts, temperature and runway state they bring
- `js/gfx.js`: ground materials, mountain shadows, the wide shadow map, leaves and grass, drawn the way FRACTURE does it
- `js/effects.js`: contrails, vapour, dust, spray and lightning; `js/cameras.js`: every view; `js/replay.js`: the replay; `js/aero.js`: handling worked out from each aircraft's shape
- `js/shock.js`: vapour cone, Mach cone and sonic boom; `js/units.js`: units for every readout
- `js/menu.js`: the one-screen menu; `js/nav.js`: its panels and the lists of exercises; `js/icons.js`: the icons; `js/career.js`: totals, records, achievements and rank; `js/hangar.js`: the 3D hangar; `js/props.js`: vehicles and equipment; `js/specs.js`: facts and figures for the aircraft cards; `js/loadout.js`: configuration and the weapons under the wings
- `js/earth/photos.js`: aerial photos of countries that give them away, and where they are; `js/earth/pictures.js`: puts ground pictures together in the worker and matches their colours
- `js/earth/profiles.js`: which airports and runways each aircraft may use (one line per aircraft, a new one goes here); `js/earth/compat.js`: checks an airport against that line, with weight and weather; `assets/earth/facilities.tsv`: towers, radio aids and runway condition from OurAirports, made by `tools/earth/facilities.py`
- `js/earth/perf.js`: turning, climb and descent of each aircraft for planning; `js/earth/plan.js`: runways and the path; `js/earth/guide.js`: follows the path with the autopilot; `js/earth/routeview.js`: draws it. `test/route.test.mjs` checks routes for every aircraft and flies 46 of them
- `js/earth/traffic/`: air traffic. `types.js`: speeds and limits; `schedule.js`: the timetable; `plane.js`: one flight; `taxi.js`: ways on the ground; `tower.js`: runways and the row; `traffic.js`: who is near; `live.js`: real aircraft; `view.js`: draws them; `air.js`: joins it to the game. `tools/earth/traffic.mjs` makes the timetable, `tools/earth/planes.mjs` the light models, `tools/relay.mjs` passes live data on. `test/traffic.test.mjs` checks all of it
- `js/airfield.js`: buildings, parked aircraft, signs and taxi routes; `js/carrier.js`: the carrier, its catapult and wires
- `js/training.js`: the exercises, their targets and scores; `js/ground.js`: vehicles, buildings and ships to shoot at
- `js/thumbs.js` and `assets/hangar/`: the aircraft pictures in the menu. After changing an aircraft's shape, redraw them with `tools/thumbs.mjs`
- `js/cover.js` and `assets/hangar/cover/`: the loading screen pictures, a random aircraft each time. After changing an aircraft's shape, redraw its picture with `tools/covers.mjs` and its id; without ids it draws the new aircraft and adds them to the list
- `js/hud.js`: the flight display outside the cockpit; `js/audio.js`: all sound
- `js/main.js`: menu, input, cameras, callouts and the approach logic
- `js/ramp.js`: other aircraft at the airfields: parked ones stand on springs and are knocked over, torn and burnt, some taxi, take off, fly a circuit and land; `js/mirror.js`: puddles and reflections
- `js/conditions.js`: own and changing weather, climates, emergencies; `js/quick.js`: what the flight menu changes; `js/equip.js` and `js/threat.js`: radar and warning equipment per aircraft and what it sees; `js/lessons.js` and `js/modes.js`: more exercises; `js/service.js`: ground crew, engine start and walk round; `js/crew.js`: people; `js/recorder.js`: the flight recorder
- `test/testflight.test.mjs`: maps and their starting places, weather, emergencies and engine start in every aircraft, recorder, replay and exercise lists
- `test/gear.test.mjs`: gear and airbrakes of every aircraft, moved through their whole travel, and the drag they make
- `test/bombs.test.mjs`: bomb bays, racks and drops of every aircraft that carries bombs, whether the bomb cross is right, and missiles fired from inside bays
- `test/loadout.test.mjs`: cards and weapon loads of every aircraft; `test/flight.test.mjs`: takeoff, handling and automatic landing in every aircraft; `test/landing.test.mjs`: landings, crashes and ditchings in every aircraft; `test/damage.test.mjs`: hits, fires, lost parts and repairs in every aircraft; `test/limits.test.mjs`: speed limits (flying past them breaks nothing), supersonic top speeds held in level flight, fuel for the climb and the SR-71's climb; `test/handling.test.mjs`: turns, stalls, failures and runway state; `test/performance.test.mjs`: climb, top speed, ceiling and stall against the published figures in `test/reference.mjs`. Run `npm install`, then `npm test`
- `tools/isles.py`: generates the Tarrow Isles; `tools/lands.py`: the other eight fictional environments with the same steps. The other scripts in `tools/` made the San Francisco Bay files. They download public Sentinel-2, Overture Maps, Terrain Tiles and OurAirports data
- `tools/pack.py`: makes a copy of the game in which each map is one file, for hosts that accept only a few hundred files: `python3 tools/pack.py OUT_DIR`

## Data credits

The real Earth:

- Imagery: [EOxCloudless 2024](https://cloudless.eox.at) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024), CC BY-NC-SA 4.0, so for non-commercial use only. Backup: NASA Blue Marble through GIBS
- Aerial photos, used near the ground where they exist (list and addresses in `js/earth/photos.js`): USGS The National Map (USA without Alaska, public domain), City of Toronto and Ontario (Open Government Licences), SWISSIMAGE © swisstopo, BD ORTHO® IGN France (Licence Ouverte 2.0), Beeldmateriaal.nl through PDOK (CC BY 4.0), © Digitaal Vlaanderen, PNOA Spain (CC BY 4.0 scne.es), basemap.at (CC BY 4.0), Hesse (HVBG), GSI Tiles Japan, © State of New South Wales. Their colours are changed to fit the world picture
- Heights: Terrain Tiles on AWS (Mapzen, USGS, JAXA, ArcticDEM and others)
- Map: Overture Maps Foundation, © OpenStreetMap contributors, ODbL
- Airports and runways: OurAirports, public domain. Cities and borders: Natural Earth, public domain
- Airline routes: [OpenFlights](https://openflights.org/data), ODbL, as of June 2014. Live aircraft: [adsb.fi](https://adsb.fi) open data (private, non-commercial use) and [adsb.lol](https://adsb.lol) (ODbL). Routes by call sign: [adsbdb.com](https://www.adsbdb.com)
- Live weather: [Open-Meteo](https://open-meteo.com), CC BY 4.0
- Code: CesiumJS modules (Apache 2.0), PMTiles and vector tile readers (BSD), geomagnetism (Apache 2.0)

The San Francisco Bay map (the other environments are generated):

- Imagery: contains modified Copernicus Sentinel data 2025
- Buildings and airport layouts: Overture Maps Foundation, © OpenStreetMap contributors, ODbL
- Elevation: Terrain Tiles on AWS (Mapzen, USGS and others)
- Runways: OurAirports, public domain

Airline names and liveries are invented.
