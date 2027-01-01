// What makes each aircraft special, for the Details panel. One line per aircraft: id | Title: text | Title: text ...
// A title that ends in #word belongs to a feature that really works in the game (WORKS below). Everything else is a fact about the real aircraft.
// Facts are commonly quoted ones and were not looked up one by one. test/features.test.mjs checks that every aircraft has a line and every #word is true.
import { HOOK, rcsOf } from './equip.js';
import { INSIDE } from './loadout.js';
import { shapeOf } from './shapes.js';

// #word: [does this aircraft have it, how to use it (a: the mouse flies, so some keys differ)]
export const WORKS = {
  vtol: [s => !!s.vtol, s => `Press . (full stop) to turn the ${s.vtol.prop ? 'rotors up' : 'nozzles down'}, and , (comma) to turn them forward.`],
  swing: [s => !!s.geo && !!shapeOf(s).swing, () => 'Happens by itself as you speed up.'],
  tvc: [s => !!s.eng.tvc, () => 'Works by itself when you pull hard at low speed.'],
  hook: [s => HOOK.has(s.id), (s, a) => `Press ${a ? 'B' : 'H'} in the air to lower it.`],
  stealth: [s => rcsOf(s) <= .5, s => `In battles, radar sees it only from about ${Math.round(rcsOf(s) * 100)}% of the usual distance.`],
  water: [s => /^(be200|cl415|a5|g21|pby)$/.test(s.id), () => 'Land on any open water with the gear up.'],
  bay: [s => INSIDE.test(s.id), () => 'The doors open when you use the weapons inside.'],
  drop: [s => !!s.drop, () => 'Your flight begins high in the air.'],
  nose: [s => s.id === 'conc', () => 'Moves by itself as you slow down. Watch it from outside.'],
  dish: [s => /^(e3|e2)$/.test(s.id), () => 'Watch it turn from outside.'],
  cam: [s => !!s.uav, () => 'The cockpit view is this camera.'],
  brake: [s => !!s.brake, (s, a) => `Press ${a ? 'H' : 'B'} to open it.`],
  rev: [s => !!s.eng.rev, () => 'Hold X on the ground after landing.'],
  law: [s => s.law === 'fbw', () => 'Always on while you fly.'],
  ab: [s => !!s.eng.ab, () => 'Push the throttle all the way.'],
};

const TEXT = `
c172 | High wing: It sits above the cabin, so everyone on board has a clear view down. | Hard to stall: The nose drops gently and it recovers almost by itself. | Simple to keep: Fixed wheels and one plain engine leave little that can break.
c152 | Made for lessons: Two seats side by side and full controls for teacher and student. | Cheap to fly: Its small engine burns only about 23 litres an hour. | Allowed to spin: Students can practise spins in it.
pa28 | Low wing: Close to the ground it floats on a cushion of air, which softens the landing. | All-moving tail: The whole tailplane tilts, instead of only its rear edge.
be35 | V-tail: Two slanted surfaces do the work of three, as rudder and elevator at once. | Retractable gear: Folded wheels make it much faster than most four-seaters of its time.
sr22 | Parachute for the whole plane: A rocket pulls it out, and the aircraft comes down under it with everyone on board. | Side yoke: A small handle at the side leaves the space in front of the pilot free. | Split wing edge: The outer wing keeps flying when the inner part stalls.
da40 | Glider roots: Long slim wings let it glide about nine kilometres for each kilometre of height. | Safe tanks: The fuel sits in metal tanks between two strong wing spars. | Control stick: It has a stick between the knees instead of a yoke.
pa18 | Huge soft tyres: They roll over stones, sand and holes. | Very short takeoff: A light fabric-covered body and a thick wing lift it off within about 60 metres. | Two in a row: The passenger sits behind the pilot.
dhc2 | Drooping ailerons: They come down with the flaps, so that the whole wing helps at low speed. | Wheels, skis or floats: The same aircraft can be fitted with any of them. | Oil filler in the cabin: The pilot can top up the engine oil in flight.
pc6 | Propeller as a brake: It can push against the flight, which allows very steep descents. #rev | Landed at 5,750 metres: It holds the record for the highest landing by a fixed-wing aircraft, on a glacier in Nepal. | Sliding doors: Parachutists and freight leave through wide doors in the side.
m7 | Flaps that go both ways: They can also tilt slightly up, for more speed in cruise. | Strong steel frame: A welded tube frame under the skin takes rough strips well.
cj4 | One pilot is enough: A full-size business jet that may be flown alone. | Swept wing: It gives this small jet a cruise of about 830 km/h.
cx | Strongly swept wing: Swept back 37 degrees, more than on most airliners. | Mach 0.935: For years it was the fastest civil aircraft in service. | Huge engines for its size: They let it climb straight to very high altitude.
g75 | Four rooms: Its cabin has separate areas, including a bedroom. | Flexible wing: It bends in rough air, which makes the ride smoother. | Range of 14,300 km: Enough for Sydney to Los Angeles with plenty left over.
g650 | Mach 0.925: It can cruise faster than any ordinary airliner. | Low cabin altitude: The air inside feels like a low mountain while it flies at 15 km. | Sees through fog: An infrared camera shows the runway on the pilot's glass display.
g700 | Linked sidesticks: When one pilot moves the stick, the other one moves too. | Twenty big windows: They are the largest oval windows on a business jet. | Touchscreens: Most switches in the cockpit are on ten touchscreens.
f7x | Three engines: It may fly straight across oceans where twins have to stay near an airport. | Fighter controls: The first business jet flown through computers with a sidestick. #law
e55p | Strong climber: It reaches about 13.7 km, above most airline traffic. | One pilot is enough: The cockpit is laid out for a single pilot. | Best-selling light jet: It led its class in deliveries for many years.
hdjt | Engines above the wing: Their place on top of the wing cuts drag and keeps noise and shaking out of the cabin. | Carbon body: The fuselage is a smooth composite shell. | Split tail cone: The tail opens like a beak to slow it down. #brake
lj75 | Winglets: Learjet was the first to sell a jet with them, back in the 1970s. | Fighter family: Its ancestor borrowed ideas from a Swiss fighter project. | Fast climber: It goes to 15.5 km, above weather and traffic.
pc24 | Lands on grass and gravel: Double wheels, big flaps and protected engines make rough strips possible. | Freight door: A wide door at the back takes a pallet or a stretcher. | Quiet power: One engine can idle on the ground and run the air conditioning.
b738 | Wheels without doors: The main wheels stay visible when they fold, and their sides close the gap. | Flattened engines: The engine covers are flat below, because the aircraft sits so low. | Winglets: They save roughly four percent of the fuel.
b38m | Split wingtips: Each tip has one blade up and one down. | Saw-tooth engines: The wavy rear edge mixes the air and makes it quieter. | Taller nose leg: It was lengthened so that the larger engines clear the ground.
b744 | The hump: The cockpit sits on an upper deck. | Eighteen wheels: Sixteen of them share the weight under the wings and the body. | Two pilots: Earlier 747s also needed a flight engineer.
b748 | 76 metres long: The longest 747 of all. | Curved wingtips: They replaced the winglets and save fuel. | Engines from the 787 family: Quieter and thriftier than on older jumbos.
b77w | Record engines: One GE90 gave 569 kN in a test, a record for many years. | Engine as wide as a cabin: Its cover is about as wide as the body of a 737. | Six wheels on each leg: They spread the weight over the runway.
b779 | Folding wingtips: They fold up on the ground, so that the 72-metre wing fits at normal gates. | Largest fan in the world: The GE9X fan is 3.4 metres across. | Carbon wing: Lighter and more slender than a metal one.
b789 | Carbon body: About half of the aircraft is carbon fibre. | Windows without blinds: Passengers darken the glass with a button. | More pleasant air: The cabin is kept at a lower altitude and with more moisture than usual.
a223 | Geared engine: A gearbox lets the big fan turn slowly, which saves fuel and noise. | Two and three seats: Only one seat in five is a middle seat. | Sidestick: Computers pass the pilot's commands to the controls. #law
a320 | Protected by computers: They stop the pilot from stalling or overstressing it. #law | Sharklets: The tall wingtips save up to four percent of the fuel. | Sidestick: The pilot has a small stick at the side and a folding table in front.
a21x | Extra tank: A tank built into the rear body holds about 12,900 litres. | 8,700 km range: A single-aisle jet that can fly for eleven hours.
a333 | Fuel as balance: It pumps fuel into the tail in cruise to fly with less drag. | Wheels that hang: The rear wheels of each main leg touch down first. | Sidestick: The cockpit is nearly the same as in an A320. #law
a339 | Long curved tips: The wing grew to 64 metres, with tips borrowed from the A350. | New engines: The Trent 7000 burns clearly less fuel than the old engines.
a359 | Wing that adapts: In cruise the flaps move slightly to keep the best shape. | Carbon body: More than half of the aircraft is composite material. | Camera on the tail: Passengers and pilots can watch the flight from above.
a35k | Six wheels on each leg: The smaller A350 has four. | Strongest A350 engines: Each Trent XWB-97 gives about 430 kN. | Wing that adapts: In cruise the flaps move slightly to keep the best shape.
a388 | Two full decks: It is approved to carry up to 853 people. | Twenty-two wheels: They spread 575 tonnes over the runway. | Only two reversers: Just the inner engines push backwards, because the outer ones hang over the grass. #rev
conc | Moving nose: It hinges down so that the pilots can see the runway. #nose | Afterburner in an airliner: Used for takeoff and to push through the sound barrier. #ab | Fuel as balance: It pumped tonnes of fuel backwards to stay balanced at Mach 2. | It grew in flight: Heat made it up to 25 cm longer at top speed.
ovt | Supersonic without afterburner: Four engines are planned to reach Mach 1.7 without it. | No moving nose: Cameras and screens are meant to show the runway instead. | Mostly carbon: Its maker wants a light composite airframe.
f16 | Unstable on purpose: Only its computers keep it steady, which makes it turn so quickly. #law | Leaning seat: It tilts back 30 degrees to help the pilot stand 9 g. | Clear bubble canopy: There is no frame in front of the pilot. | Afterburner: Nearly doubles the thrust. #ab
f15 | More thrust than weight: With a light load it can speed up while it climbs straight up. #ab | Record in combat: More than 100 victories without a confirmed loss in air combat. | Airbrake on its back: A panel as large as a table slows it down. #brake | Flew with one wing: One came home after a collision had torn a wing off.
f22 | Stealth: Its shape and coating send radar away from the sender. #stealth | Thrust vectoring: The nozzles tilt up and down and push the nose round. #tvc | Supercruise: It can fly faster than sound without afterburner. | Weapons inside: Missiles ride in closed bays. #bay
f35 | Sees through the floor: Six cameras feed the helmet, so the pilot can look through the aircraft. | Stealth: Shape, coating and hidden engine keep it hard to find. #stealth | Weapons inside: It can go to war with nothing under its wings. #bay | Tailhook: Catches a wire to stop on a short runway or on the carrier. #hook
f18 | Slow and steady: Large wing roots create whirls of air that keep it flying at steep angles. | Folding wings: The tips fold up to save room on the ship. | Tanker as well: It can carry fuel for other fighters and refuel them in the air. | Tailhook: Catches a wire on the carrier. #hook
f14 | Swing wings: They reach out for landing and fold back for speed. #swing | Long arm: Its Phoenix missiles could hit targets about 180 km away. | Crew of two: The man in the back works the powerful radar. | Tailhook: Catches a wire on the carrier. #hook
ef2k | Canards and delta: The small wings in front make it unstable and very quick to turn. #law | Talks and listens: The pilot can give some commands by voice. | Heat sensor: It can find other aircraft without using its radar. | Supercruise: It can fly faster than sound without afterburner.
raf | Three jobs in one flight: Air combat, ground attack and reconnaissance. | Carries a lot: It lifts more than nine tonnes, nearly its own empty weight. | SPECTRA: A system that hears, jams and confuses enemy radar. | Tailhook: The naval version flies from a carrier. #hook
gripen | Roads as runways: It needs about 800 metres of straight road. | Ready in ten minutes: A handful of people can refuel and rearm it. | Canards as brakes: They tilt forward after landing and press it onto the ground.
su57 | Thrust vectoring: The nozzles move and turn it at speeds where the wings no longer can. #tvc | Stealth: Shaped to be hard to see from the front. #stealth | Moving wing roots: The front edges beside the intakes tilt to control the nose. | Weapons inside: Two long bays lie between the engines. #bay
su35 | Thrust vectoring: Famous for turning on the spot at air shows. #tvc | Strong radar: It turns its antenna to look far to the sides. | Heat sensor: A glass ball in front of the canopy finds targets without radar.
mig29 | Closed intakes: On rough ground doors shut the main intakes and it breathes through slots on top. | Look and shoot: It was among the first with a helmet sight that points the missile. | Heat sensor: Finds targets without radar.
mig31 | First of its kind: The first fighter with an electronically steered radar. | They hunt together: Four of them share their radar pictures and cover a front of about 900 km. | Mach 2.83: Among the fastest fighters that ever served. #ab | Crew of two: The second one works the radar.
j20 | Stealth: Flat sides and a smooth belly keep its echo small. #stealth | Canards: Small wings in front help the long body to turn. | Side bays: Short-range missiles wait in bays beside the intakes. #bay | Long range: It carries a great deal of fuel inside.
m2000 | Pure delta: It has no tailplane at all. Flaps along the wing do everything. | Flown by computer: They tamed the delta and made it agile. #law | Quick roller: It turns on its axis faster than most fighters.
spit | Elliptical wing: Thin and wide, it creates little drag and a lot of lift. | Warns before the stall: The inner wing shakes first, while the pilot still has control. | Two-stage engine: The Merlin 61 breathes well up high, which let it match the Fw 190.
p51 | Long legs: With drop tanks it flew from England to Berlin and back. | Smooth wing: Its laminar shape cuts drag at high speed. | Cooler that helps: Hot air from the radiator gives back a little thrust.
bf109 | Slats: Parts of the front edge slide out by themselves at low speed. | Fuel injection: The engine keeps running when the nose is pushed down. | Gun through the propeller: One cannon fires through the middle of the propeller. | Most built fighter: About 34,000 were made.
a6m | Huge range: It could fly about 3,000 km with a drop tank. | Light at any price: It had almost no armour, and its tanks were not protected at first. | Tailhook: Made for short carrier decks. #hook
fw190 | One lever: A mechanical computer set propeller, mixture and boost for the pilot. | Fast roll: It could reverse a turn before a Spitfire could follow. | Wide gear: Much easier to land than the Bf 109.
hurri | Partly fabric: Bullets often passed through the cloth skin without doing much harm. | Steady gun platform: Eight machine guns sit close together in the thick wing. | Easy to repair: Many parts were simple tubes and wood.

b2 | Flying wing: It has no fin and no body, so there is hardly anything that reflects radar. #stealth | Split rudders: The wingtips open like a book to steer and to brake. #brake | Weapons inside: Two bays hold about 18 tonnes. #bay | Across the world: With refuelling it has flown missions of more than 40 hours.
b21 | Stealth of a new kind: Made to stay hidden from modern radar. #stealth | Deep intakes: They lie almost flat in the top of the wing. | Crew is optional: It is designed so that it could fly without people on board. | Weapons inside: Everything rides in a closed bay. #bay
b52 | Eight engines: They hang in four pairs. | Crab landing: All main wheels can turn, so it lands sideways in a crosswind and still rolls straight. | A hundred years of service: It is meant to fly into the 2050s. | Bomb bay: The body is mostly one long bay. #bay
b1b | Swing wings: Spread for takeoff and folded for speed. #swing | Whiskers: Small fins on the nose move to smooth the ride close to the ground. | Three bays: It carries more weapons inside than any other American bomber. #bay | Afterburners: Four of them light the night at takeoff. #ab
a10 | The big gun: The aircraft was built around a 30 mm cannon with seven barrels. | Titanium bathtub: The pilot sits in half a tonne of armour. | Can lose a lot: It is made to fly home on one engine, with half a tail and part of a wing gone. | Wheels that stick out: Folded wheels still show, which softens a belly landing.
su25 | Armoured cockpit: Welded titanium plates surround the pilot. | Not picky: Its engines can also run on diesel fuel for a while. | Brakes on the wingtips: The pods at the tips open like jaws. #brake
av8b | Hovers on its jet: Four nozzles turn from backwards to straight down. #vtol | Puffs of air: In the hover small jets at nose, tail and wingtips keep it level. | Needs no runway: It works from small ships and clearings.
tor | Swing wings: Spread to land, folded for speed. #swing | Follows the ground by itself: Its radar steers it over hills at 60 metres, even at night. | Reverse thrust: Rare for a combat jet, it stops it on short runways.
f111 | Swing wings: The first combat aircraft to use them in service. #swing | The cockpit is the lifeboat: In an emergency the whole cabin flies off under a parachute. | Follows the ground by itself: Radar steered it low through the dark.
a1 | Fifteen hanging points: It once carried a toilet as a joke bomb. | Stays for hours: It could circle over a battle far longer than a jet. | Folding wings: They fold right up over the cockpit. | Tailhook: Made for the carrier. #hook
b17 | Thirteen guns: They cover every side, and formations covered each other. | Turbochargers: Its engines still pulled at 9 km. | Hard to kill: Many came home with pieces of wing and tail missing. | Bomb bay: The bombs hang one above another behind the cockpit. #bay
lanc | Ten-metre bay: Long enough for the biggest bombs of the war, without beams in the way. #bay | Bouncing bomb: A special version broke the German dams in 1943. | Seven men: Only one of them was a pilot.
moss | Built of wood: Furniture makers glued it from plywood and balsa. | Speed instead of guns: The bombers carried none, because few fighters could catch them. | Two Merlins: The same engine as in the Spitfire, twice. | Bomb bay: The bombs hang inside. #bay

c130 | Lands on almost anything: Dirt, sand and ice, and once even an aircraft carrier. | Ramp at the back: It can be opened in flight to drop loads by parachute. | Six curved blades: The J model has new propellers and needs fewer crew.
c17 | Blown flaps: The engines blow on them, which allows steep and slow approaches. | Drives backwards: Reverse thrust lets it turn round on narrow strips. #rev | Carries a tank: It lifts a 60-tonne Abrams.
c5 | Opens at both ends: The nose swings up, so that vehicles drive straight through. | It kneels: The gear sinks to bring the floor down to the trucks. | Twenty-eight wheels: They allow it on weaker runways.
a400 | Propellers that turn against each other: On each wing both turn down towards the middle, which helps lift and balance. | Strongest Western turboprops: Each gives about 8,200 kW. | Tanker as well: It can refuel jets and helicopters in the air.
a124 | Nose opens: Loads drive in at the front and out at the back. | It kneels: The front legs fold so that the floor slopes to the ground. | Cranes on board: It loads itself where an airport has none.
a225 | Six engines: Together they gave about 1,380 kN. | Thirty-two wheels: The record for a cargo aircraft. | Carried a space shuttle: It was made to take the Soviet Buran on its back, so it has two fins.
b76f | Big side door: Pallets go in through a wide door behind the cockpit. | No windows: The cabin is a smooth tube with a strong floor.
b77f | 100 tonnes: No other twin-engined freighter of its time lifted as much. | 9,000 km with freight: It flies from Asia to America with few stops. | Huge engines: The same family as on the 777-300ER.
a332f | Nose bulge: The front leg was moved down, so that the floor is level for loading. | Same cockpit as the A330: Pilots can change between both. #law
c23 | Square cabin: A box is easy to fill, and a small truck fits. | Lifting struts: Even the supports of the wing help to carry it. | Ramp at the back: Freight rolls straight in.
e3 | Turning radar: The dish on its back turns once in ten seconds at work. #dish | Sees 400 km: It finds low aircraft far beyond the view from the ground. | Flying headquarters: Officers on board guide fighters to their targets.
e2 | Turning radar: The dish turns above the body. #dish | Four fins: They keep it low enough for the hangar of a ship. | Folding wings: They turn and lie along the body. | Tailhook: Catches a wire on the carrier. #hook
p8 | Listens under water: It drops buoys that hear submarines. | Torpedoes and missiles: It can attack what it finds. | Built on the 737: Parts and mechanics are found all over the world.
v22 | Tilting rotors: Helicopter at takeoff, propeller plane in cruise. #vtol | Linked engines: If one fails, the other drives both rotors. | Folds itself: Blades and wing turn to lie along the body on a ship.
v280 | Tilting rotors: Only the rotor heads turn, which keeps hot exhaust away from the ground. #vtol | Twice as fast as a helicopter: It has flown at more than 550 km/h. | V-tail: Two slanted surfaces steer it in cruise.
be200 | Lands on water: The body is the hull of a boat. #water | Drinks at speed: It can take on 12 tonnes of water in about 14 seconds. | Engines on top: They sit above the wing, away from the spray.
do31 | Ten engines: Two with swivelling nozzles and eight that only lift. #vtol | Pods at the wingtips: Each hides four small lift engines. | World records: It set several for vertical takeoff jets in 1969.

cl415 | Lands on water: It skims a lake and is off again. #water | Drinks at speed: It takes on about 6,100 litres in 12 seconds. | Made for fires: It can return to the same lake dozens of times a day.
joby | Six tilting propellers: They lift it and then pull it forward. #vtol | All electric: Batteries in the wings feed it. | Very quiet: At 500 metres it is hardly heard over a city.

x15 | Dropped from a bomber: A B-52 carried it up. #drop | Steers in space: Small gas jets turned it where there is no air. | Lands on skids: It had a nose wheel and two steel skids. | Mach 6.7: Still the fastest powered flight of an aircraft with a pilot.
x1 | Shaped like a bullet: Engineers copied a shape that was known to be stable above the speed of sound. | Moving tail: The whole tailplane tilts, which kept control at Mach 1. | Dropped from a bomber: A B-29 carried it up to save fuel. #drop
x47b | No pilot: It took off from a carrier and landed on it by itself in 2013. | Nose camera: The view that you fly with. #cam | Stealth: A tailless shape with the intake on top. #stealth | Weapons inside: Two bays were planned for bombs. #bay | Tailhook: Catches a wire like any naval jet. #hook
x37b | Comes back from orbit: It stayed in space for 908 days on one mission. | Lands by itself: No one is on board or needs to steer. | Heat shield: Tiles protect it at 25 times the speed of sound. | Glides home: It has one try. #drop
x59 | Quiet boom: The long shape spreads the shock waves into a soft thump. | No front window: The pilot sees ahead on a screen fed by cameras. | Engine on top: The body shields the ground from its noise.
xb70 | Rides its own shock wave: At Mach 3 the trapped pressure carries part of its weight. | Folding wingtips: On the real one they turn down by up to 65 degrees at speed. | Six engines in a row: All with afterburner. #ab | Escape capsules: Each seat closes into its own shell.
x43 | Engine without moving parts: A scramjet burns fuel in air that rushes through faster than sound. | Mach 9.6: The fastest flight of an aircraft with an air-breathing engine. | Started by a rocket: A booster took it to speed after the drop from a B-52. #drop
prot | Two pairs of wings: Front and rear wing share the weight. | Stays up high: It can circle above 18 km for many hours. | Changes its middle: A pod for instruments can be swapped under the body.
sr71 | Outran missiles: The standard answer to an attack was to speed up. | Titanium skin: It glows with heat at Mach 3, and most of the metal had to be bought secretly in the Soviet Union. | Moving spikes: The cones in the intakes slide back with speed. | It leaked on the ground: The tanks closed tight only when heat made the metal grow.
u2 | Balances on two wheels: Small support wheels fall off the wings at takeoff. | Pressure suit: The pilot is dressed like an astronaut. | Needs a chase car: A second pilot races behind it and calls out the height. | Narrow limits: Up high, too slow and too fast lie only a few knots apart.

f4 | Crew of two: The man in the back worked the radar. | Blown flaps: Air from the engines flows over them for slower landings. | Bent wing and tail: Both angles were added to cure stability problems. | Tailhook: The naval heritage stayed on all versions. #hook
f5 | Simple to keep: It needs far fewer hours in the workshop than bigger fighters. | Plays the enemy: Small and smokeless, it is hard to spot in training fights. | Slim waist: The body narrows at the wing to cut drag near Mach 1.
f86 | All-moving tail: It kept control near the speed of sound, where the MiG-15 lost it. | Slats: They slide out by themselves in tight turns. | Radar gunsight: It measured the distance to the target. | Bubble canopy: The best view of its day.
f100 | Mach 1 in level flight: The first fighter in service that could do it. #ab | Oval mouth: The flat intake is its mark. | Launched like a missile: Some were shot from a trailer by a rocket.
f104 | Razor wings: So thin that mechanics put covers on the edges to avoid cuts. | Blown flaps: Engine air over the flaps keeps the landing speed bearable. | First over 30 km: It was the first jet to take off by itself and climb beyond 100,000 feet.
f106 | Flown from the ground: A data link steered it to the target. | Pinched waist: The narrow middle cut drag near Mach 1. | Landed without a pilot: One came down by itself in a snowy field after its pilot had ejected.
f8 | Wing that tilts: On the real one it rises by 7 degrees, so that the body stays level on landing. | Four cannons: Called the last of the gunfighters. | Tailhook: Made for carriers. #hook
f9f | Tip tanks: They stay on the wings for the whole flight. | Folding wings: They save room on the ship. | Four cannons: All in the nose, easy to aim. | Tailhook: Made for carriers. #hook
mig15 | Heavy cannons: One of 37 mm and two of 23 mm, made to bring down bombers. | Climbs better: It could rise above most opponents in Korea. | Gun tray: All guns come down on a winch, so they are reloaded in minutes.
mig19 | Two slim engines: They lie side by side in the tail, each with afterburner. #ab | Sharply swept wing: 55 degrees, far more than its rivals. | Hard hitting: Three 30 mm cannons.
mig21 | Most built supersonic jet: More than 10,000 were made. | Moving nose cone: It slides to keep the airflow right at every speed. | Tailed delta: A tiny triangular wing with a normal tail behind it. | Takes off from grass: It was made for simple airfields.
mig23 | Swing wings: Three settings in the real one, from landing to dash. #swing | Folding fin: The fin under the tail folds sideways when the gear comes down. | Variable intakes: Plates move to feed the engine at Mach 2.
mig25 | Steel body: Aluminium would have become too soft in the heat. | Altitude record: A special version reached 37.6 km, still the record for a jet. | Giant radar: So strong that it could burn through jamming.
su15 | Steered from the ground: The controller could fly it to the target by data link. | Two engines: Strong climb and a better chance to come home. #ab | Double-angle wing: The outer part is less swept, for easier landings.
me262 | First jet fighter in service: About 160 km/h faster than a Mustang. | Four big cannons: A short burst was enough for a bomber. | Slats: They open by themselves at low speed. | Delicate engines: They lasted only 10 to 25 hours.
he162 | Engine on its back: Easy to reach and quick to change. | Built of wood: Metal was scarce in 1944. | Early ejection seat: The pilot had to get past the intake. | Bent tips: They cured a stability problem in a hurry.
meteor | Engines in the wing: Each one sits in the middle of its half. | Chased flying bombs: The first version tipped V-1s over with its wing. | Ejection seat: The F.8 was the first Meteor with one in service.
vampire | Twin booms: The short pipe behind the engine wastes little thrust. | Wooden nose: The cockpit section was glued like that of the Mosquito. | First jet on a carrier: A naval Vampire landed on a ship in 1945.
lightning | Stacked engines: One over the other, so the body stays slim. #ab | Climbs like a rocket: It could reach 11 km in under three minutes. | Tanks on top: Extra fuel can even sit above the wings. | Hot and short: Full power emptied the tanks in minutes.
hunter | Gun pack: Four cannons and their shells come out as one block and are swapped within minutes. | Forgiving: Pilots recover it from almost any figure. | Served for decades: Some still fly as targets for training.
arrow | Fly-by-wire in 1958: It was among the first with electrical signals in its controls. | Weapons inside: A large bay was planned for its missiles. | Nearly Mach 2: It came close even with weaker engines than planned. #ab
draken | Double delta: The steep inner wing serves speed, the outer one low speed. | Roads as runways: It worked from strips in the forest. | Cobra before the Cobra: Swedish pilots learned to throw its nose up as a brake in the 1960s. | Extra tail wheels: Two small ones let it land nose-high.
viggen | Canards: It was the first canard fighter built in large numbers. | Reverse thrust: On the real one it opens when the nose wheel touches down. | Folding fin: The top bends down to fit into caves. | Computer on board: Among the first fighters with one made of microchips.
tunnan | Swept wing: The first one on a fighter from Western Europe. | Round as a barrel: The body holds a wide engine with the air flowing straight through. | World record: It flew a 500 km circuit at 977 km/h in 1954.
miragef1 | Swept wing instead of a delta: Shorter landings and tighter turns than the Mirage III. | Flaps and slats: They let it use short strips. | Refuels in the air: Many carry a fixed probe beside the canopy.
j10 | Canards and delta: Unstable and quick, like the Typhoon. #law | Smiling intake: A bump replaces moving plates and hides the engine. | Modern radar: The C model has an electronically steered one.
jf17 | Made by two countries: Pakistan and China build it together. | Intake with a bump: It guides the air without any moving parts. | Low price: Designed to replace older jets cheaply.
tejas | Carbon skin: Most of its surface is composite, which saves weight. | Cranked delta: The front edge bends to create helpful whirls. | Very small: One of the lightest supersonic fighters. | Flown by computer: It would be unstable without it. #law
kf21 | Shaped for stealth: Smooth edges, but the weapons still hang outside. #stealth | Half hidden missiles: Four long-range missiles lie in hollows under the belly. | Two engines: The same type as in the Super Hornet. #ab | Home-made radar: South Korea developed its own.
p38 | Propellers turn opposite ways: They cancel each other, so it does not pull to one side. | Guns in the nose: They fire straight ahead and need no set distance. | Turbochargers: They sit in the booms and keep the power up high. | Wheel instead of a stick: Rare in a fighter.
p47 | Huge turbocharger: It fills the rear body and is fed by long ducts. | Eight machine guns: Four in each wing. | Tough engine: The air-cooled radial could run with a cylinder shot away. | Fast dive: Hardly anything could escape it downhill.
f4u | Bent wing: It gives a large propeller room and keeps the wheel legs short. | Folding wings: They fold up over the cockpit. | Legs as a brake: The pilot could lower the wheels to slow a dive. | Tailhook: Made for carriers. #hook
yak3 | Very light: About 2.7 tonnes, a third less than many rivals. | Cannon through the propeller: It fires through the middle, so aiming is easy. | Wood and metal: The smooth plywood wing was easy to build.
i16 | First of its kind: The first low-wing fighter with folding wheels in service. | Forty-four turns: That is how often the pilot had to crank the gear up by hand. | Very agile: So short that it is barely stable. | Early rockets: It fired rockets at aircraft in 1939.

comet | First jet airliner: It began service in 1952. | Engines in the wing: No pods in the airflow, but hard to reach. | Changed all airliners: Its early accidents taught engineers about metal fatigue, and later Comets had round windows.
b707 | Engines on pylons: They hang in front of the wing, the layout that nearly every airliner copied. | Air Force One: It carried American presidents for about thirty years. | Once rolled for the public: A test pilot rolled its prototype over Seattle in 1955.
vc10 | Clean wing: Without engines it has room for more flaps and slats. | Quiet cabin: All the noise stays behind the passengers. | Fast across the Atlantic: Its New York to London record for subsonic airliners stood for about 40 years.
caravelle | Engines at the tail: The first airliner that had them there. | Curved triangle windows: Small on top, with a wide view down. | Comet's nose: The cockpit section came from the de Havilland Comet.
viscount | First turboprop airliner: Smooth and quiet beside piston aircraft. | Big oval windows: Among the largest on any airliner. | Whistling engines: The Dart is known by its sound.
constellation | Three fins: One tall fin would not have fitted into the hangars. | Curved body: Hardly two of its frames have the same size. | Pressurised cabin: It could fly above much of the weather.
tu144 | First supersonic airliner: It flew two months before Concorde. | Small front wings: On the real one they fold out behind the cockpit for landing. | Afterburner all the way: It needed it even in cruise. #ab | Moving nose: The real one tilts down like that of Concorde.
b727 | Three engines: One breathes through the S-shaped duct in the tail. | Stairs in the tail: Passengers could board without an airport's help. | Triple flaps: They let a fast jet use short runways.
l1011 | Lands by itself: It was approved for landings in nearly no visibility. | Flies level on approach: Panels on the wing change the lift, so the nose need not move. | S-shaped duct: The third engine sits low in the tail.
md11 | Engine through the fin: The third one sits straight in the tail. | Small tailplane: It saves drag, but makes landings demanding. | Winglets up and down: Each tip has a long and a short one.
b752 | Strong for its size: It climbs away steeply even when heavy. | Long legs: The tall gear leaves room for its long body. | Same rating as the 767: Pilots may fly both.
md82 | Quiet at the front: Both engines sit beside the tail. | Stairs in the tail: Passengers can leave at the back. | Small cockpit trick: The pilots move small tabs, and the air moves the elevator.
a346 | 75 metres long: The longest airliner until the 747-8. | Extra leg in the middle: A third main gear helps with the weight. | Cameras for taxiing: They show the pilots where the wheels are. | Flown by computer: Sidestick and protections as in the A320. #law
e190 | No middle seat: Two seats on each side. | Double bubble: The body is two circles joined, which gives room for heads and bags. | Close to small airports: It brings jet comfort to routes too thin for a 737.
crj9 | Business jet roots: It was developed from the Challenger. | Engines at the tail: The wing stays clean and the cabin in front quiet. | Low floor: Built-in stairs reach the ground.
atr72 | Saves fuel: It needs far less than a jet on short hops. | Propeller brake: One engine can run on the ground with its propeller held, as a power supply. | High wing: Every window has a view down.
dash8 | Fights its own noise: Loudspeakers and shakers cancel the hum of the propellers. | 667 km/h: Nearly as quick as a jet on short routes. | Long legs: They fold backwards into the engine pods.
bae146 | Whisper jet: Quiet enough for airports in the middle of cities. | Tail brake: The tail cone splits open in flight. #brake | Short runways: The high wing, big flaps and brakes stop it early. | Four small engines: It climbs out safely when one of them fails.

tu95 | Propellers in pairs: Two on each engine turn against each other. | Propeller bomber at jet speed: About 900 km/h with swept wings. | Loudest in the sky: Its blade tips move faster than sound. | Bomb bay: Missiles sit on a turning rack. #bay
tu160 | Swing wings: The largest ever flown. #swing | Heaviest combat aircraft: Up to 275 tonnes at takeoff. | Two long bays: Each has a turning rack for missiles. #bay | Afterburners: Four of the strongest engines on any military aircraft. #ab
vulcan | Great delta: The thick wing holds the engines, the fuel and the gear. | The howl: Air in the intakes howls at a certain power. | Agile giant: It was rolled at an air show in 1955. | Bomb bay: In 1982 one flew almost 13,000 km to bomb the Falklands. #bay
f117 | Flat plates: They throw radar away like a cut diamond. #stealth | Covered intakes: A fine grid keeps radar out of the engines. | Flat exhaust: The hot gas is spread thin to hide from heat seekers. | Two bombs inside: It carried no gun and no radar. #bay
a6 | Side by side: Pilot and navigator look at the same screens. | Finds its way in the dark: Radar and a computer guided it without any view outside. | Fixed probe: The crooked pipe in front of the windscreen takes fuel in flight. | Tailhook: Made for carriers. #hook
b29 | Guns by remote control: Gunners aimed from windows, and a computer corrected the shot. | Pressurised cabin: The crew worked without masks at great height. | Crawl tunnel: It joins front and rear cabin above the bomb bays. | Two bomb bays: They drop in turn to keep the balance. #bay
ju87 | Dive brakes: Slats under the wing hold the speed in a steep dive. #brake | Pulls out by itself: A device brought the nose up if the pilot had blacked out. | Siren: Small propellers on the legs made the famous scream. | Bomb on a fork: It swings the bomb clear of the propeller.

il76 | Glass nose: The navigator sits below the pilots and looks at the ground. | Twenty wheels: Soft tyres for gravel and ice. | Cranes inside: It loads heavy freight without help.
beluga | 7.4 metres wide: The hold takes the wings of an Airbus. | Door above the cockpit: The cockpit was moved down, so that the whole front can open. | Extra fins: They steady the large body.
an72 | Blows over the wing: The jet bends down along the flaps and gives extra lift. | High engines: They stay clear of stones and dust. | Short strips: It needs only some hundred metres of rough ground.

c208 | One reliable turbine: Used by parcel services on thousands of flights a day. | Belly pod: It holds extra freight. | Wheels, skis or floats: It is easy to refit.
pc12 | Freight door: A pallet or a stretcher goes in at the back. | Takes grass and gravel: Soft legs and a low landing speed help. | Pressurised: It flies over the weather at 9 km with one engine.
b350 | Two engines: It carries on safely when one fails. | T-tail: It sits above the wake of the propellers. | Many jobs: Air ambulance, survey aircraft, military observer.
dhc6 | Very short strips: It uses runways of under 400 metres. | Flaps along the whole wing: Even the ailerons come down with them. | Wheels, skis or floats: It serves beaches, ice and lagoons. | Propeller brake: They push backwards after landing. #rev
be58 | Two engines: A small aircraft with a spare. | Big rear doors: Club seats face each other behind the pilots. | Strong frame: It feels solid in rough air.
c337 | Push and pull: One engine in front, one behind. | No pull to the side: If one fails, the other still sits in the middle. | Twin booms: They leave room for the rear propeller. | Made history: It flew as an observer over Vietnam as the O-2.
p180 | Three wings: A small one in front, the main wing and the tail all carry weight. | Propellers behind: They push, so the cabin stays quiet and the wing clean. | Body that lifts: The shape of the cabin helps to carry it. | Jet speed: About 740 km/h.
an2 | Slats: They spring out by themselves when it gets slow. | No stall speed: The handbook names none. With full power it can almost stand still in a headwind. | Two wings: They carry it off in about 170 metres. | Simple care: It can be refuelled from drums with its own pump.
tbm9 | Lands itself: A passenger presses one button, and it flies to an airport and stops. | Fast: Over 600 km/h on one propeller. | Protects itself: It warns and helps when it gets too slow or too steep.
bn2 | Door for each row: There is no aisle, so passengers climb straight to their seats. | Two-minute flights: It links the Orkney islands. | Fixed gear: Strong legs for beaches and grass.
at802 | Water bomber: It drops about 3,000 litres at once. | High seat: The pilot looks down over the nose at the field. | Strong cockpit: A steel cage and airbags protect the pilot.
a5 | Lands on water: A hull with small steps carries it. #water | Folding wings: It rides home on a trailer. | Hard to spin: The wing is shaped to resist it. | Parachute for the whole plane: On board for emergencies.
dr400 | Bent wingtips: The turned-up ends steady it in turns. | Wood and fabric: Light, smooth and easy to repair. | Sliding canopy: A wide view to all sides.
g21 | Lands on water: The body is a boat with two floats beside it. #water | Wheels in the hull: They fold into its sides. | Hatch in the nose: A man can stand there to tie it to a buoy.

hawk | Red Arrows: The display team has flown it since 1979. | High rear seat: The teacher looks over the student's head. | Strong wing: It stands rough use for decades. | Airbrake: A plate under the tail. #brake
l39 | Simple and tough: It can work from grass. | Starts alone: A small turbine on board gets the engine going. | High rear seat: The teacher can see ahead.
m346 | Plays other fighters: Its computers can copy how they feel. #law | Training with ghosts: It shows enemies on the radar that are not there. | Two engines: Extra safety for students.
alphajet | Patrouille de France: The team has flown it since 1981. | Two engines: A safer start for students. | Carries weapons: Germany used it for ground attack.
magister | Butterfly tail: Two slanted surfaces replace three. | Early jet trainer: One of the first made for that job. | Whistle: The small engines gave it its own sound.
t37 | Side by side: Teacher and student can see each other. | Very noisy: The engines scream, so it got the name Tweet. | Spins willingly: Students learned to recover in it.
pc21 | Replaces a jet: A propeller trainer that prepares pilots for fighters. | Spoilers help to roll: It turns about its axis nearly as fast as a jet. | Ejection seats: Rare in a propeller aircraft. | Airbrake: A plate under the body. #brake
t6 | Needs attention: It swings on landing, which taught students to use their feet. | Loud propeller: The tips move near the speed of sound. | Film star: It often played the Japanese Zero.
extra330 | The same upside down: The wing has equal curves above and below. | Carbon wing: Strong enough for ten g. | Rolls in under a second: The ailerons run along nearly the whole wing. | One seat: The pilot sits behind the wing to judge the lines.
su26 | Leaning seat: 45 degrees, so the pilot bears more g. | Very strong: Made for loads of about twelve g. | Window in the floor: The pilot can see the ground between the feet. | Titanium legs: Light and springy.
pitts | Two short wings: They make it roll fast and stay small. | Smoke: Oil in the exhaust draws its lines in the sky. | Blind landing: The nose hides the runway.
stearman | Open cockpits: Two in a row, with the wind in the face. | Built to be abused: The strong frame forgave hard landings. | Second life: Thousands became crop dusters after the war.
chipmunk | Replaced the Tiger Moth: It taught RAF pilots for about 50 years. | Light controls: Two fingers are enough. | Started with a bang: Many used a cartridge to turn the engine.
yak52 | Half-hidden wheels: They stay out of the wing even when folded. | Air instead of electricity: Compressed air starts the engine and works gear, flaps and brakes. | Ready for aerobatics: It stands about seven g.

wright | Bends its wings: Wires twist the wingtips to turn, because it has no ailerons. | Pilot lies down: The hips move a cradle that steers it. | Elevator in front: That makes it nervous in pitch. | Home-made engine: About 9 kW, driving two propellers by chains.
bleriot | Crossed the Channel: The first to do it, in 1909. | Modern layout: Engine in front, one wing and a tail behind. | Bends its wings: Wires pull them instead of ailerons. | Wheels that swivel: They turn with a crosswind.
camel | Spinning engine: All cylinders turn with the propeller, which pulls it round to the right. | Twin guns: They fire between the propeller blades. | The hump: The cover over the guns gave it its name.
dr1 | Three wings: Plenty of lift with a short span. | Thick wings: They need no outside wires. | Spinning engine: It helps turns to one side. | Extra wing: Even the axle between the wheels is shaped like one.
nyp | Fuel in front: The main tank sits before the pilot for safety in a crash. | No view ahead: Lindbergh used a small periscope. | 1,700 litres: Enough for 5,800 km alone. | No extras: He left the radio at home to save weight.
ju52 | Three engines: It can go on when one stops. | Corrugated skin: The waves make thin metal stiff. | Double wing: Separate flaps behind the wing allow very low speeds.
electra | All metal: Smooth and fast for 1934. | Two fins: They stand in the flow of the propellers and work even at low speed. | Long-range tanks: Amelia Earhart's had extra fuel in the cabin.
pby | Lands on water: The hull is a boat. #water | Floats become wingtips: On the real one they fold up after takeoff. | Glass blisters: The bulges at the sides are for lookouts. | Stays out all day: More than 15 hours are possible.
geebee | All engine: 600 kW in an aircraft of 5.4 metres. | Seat by the tail: The pilot sits right in front of the fin. | World record: 476 km/h in 1932 for a land plane. | Dangerous: Small wings and little stability ended many of its flights badly.
dc3 | Made money: The first airliner that could live from passengers alone. | Strong wing: Built so solidly that some still work today. | War hero: As the C-47 it dropped paratroopers on D-Day. | Lands on its front wheels: The tail comes down afterwards.
`;

export const FEATURES = {};
for (const l of TEXT.split('\n')) { const [id, ...L] = l.split(' | '); if (L.length) FEATURES[id.trim()] = L.map(q => { const [, title, text, , key] = q.match(/^(.+?): (.+?)( #(\w+))?\s*$/); return { title, text, key }; }); }
// What the Details panel shows: how is the sentence on using it, only for what works in the game
export const featuresOf = (s, aim = true) => FEATURES[s.id].map(q => ({ title: q.title, text: q.text, how: q.key ? WORKS[q.key][1](s, aim) : '' }));
