// The map of the menus: six sections, each with its pages. Everything that shows a menu (main menu, tabs, breadcrumbs) is made from this list.
// Page: [key, title, what it is for, icon]
export const NAV = [
  ['fly', 'Fly', 'Free flight, quick starts and lessons', [
    ['free', 'Free Flight', 'Any airport on Earth, with or without a route', 'free'],
    ['quick', 'Quick Flight', 'In the air with one press', 'quick'],
    ['challenges', 'Flight Challenges', 'Races, navigation, formation and handling', 'challenge'],
    ['training', 'Training', 'All exercises, from first lesson to emergencies', 'training']]],
  ['aircraft', 'Aircraft', 'Choose, inspect and prepare', [
    ['hangar', 'Aircraft Hangar', 'Walk around it and try its controls', 'hangar'],
    ['select', 'Aircraft Selection', 'All 101 aircraft with search and filters', 'select'],
    ['info', 'Aircraft Information', 'Every figure of the selected aircraft', 'info'],
    ['paint', 'Aircraft Customization', 'Paint schemes', 'paint'],
    ['config', 'Aircraft Configuration', 'Fuel, weapons and countermeasures', 'config']]],
  ['world', 'World', 'The real Earth and its airports', [
    ['map', 'Global Map', 'Turn the globe and look anywhere', 'map'],
    ['airports', 'Airport Selection', 'Search, compare and choose where to start', 'airport'],
    ['military', 'Military Airfields', 'Air bases around the world', 'military'],
    ['plan', 'Flight Planning', 'Route, stops, landing runway and flight plan', 'route'],
    ['traffic', 'Air Traffic', 'Simulated or live aircraft on the map', 'traffic'],
    ['routes', 'Saved Routes', 'Your own routes, ready to fly', 'saved']]],
  ['missions', 'Missions', 'Combat and precision', [
    ['battle', 'Missions', 'Aircraft and ground targets together', 'battle'],
    ['dogfight', 'Dogfights', 'Fighter against fighter', 'dogfight'],
    ['strike', 'Ground Attack', 'Ships, tanks and depots', 'strike'],
    ['scenarios', 'Combat Scenarios', 'One task at a time: missiles, convoys, defences', 'scenario'],
    ['landing', 'Landing Challenges', 'Softly, exactly, and with a failed engine', 'landing']]],
  ['career', 'Career', 'What you have flown and reached', [
    ['profile', 'Pilot Profile', 'Your name, rank and latest flights', 'pilot'],
    ['stats', 'Statistics', 'Hours, distance and aircraft', 'stats'],
    ['achievements', 'Achievements', 'What you have reached and what is next', 'trophy'],
    ['records', 'Flight Records', 'Personal bests and the logbook', 'records'],
    ['progress', 'Career Progress', 'Rank, points and exercises', 'progress']]],
  ['settings', 'Settings', 'Graphics, sound, controls and rules', [
    ['graphics', 'Graphics', 'How detailed the world is drawn', 'graphics'],
    ['audio', 'Audio', 'Volume and spoken calls', 'audio'],
    ['controls', 'Controls', 'Mouse, keys and joystick', 'controls'],
    ['physics', 'Flight Physics', 'How much help you get', 'physics'],
    ['gameplay', 'Gameplay', 'Opponents, rules and crashes', 'gameplay'],
    ['traffic', 'Air Traffic', 'Other aircraft, radio and warnings', 'traffic'],
    ['interface', 'Interface', 'Units and what is shown', 'interface']]],
];
export const LIVE = ['world', 'settings/traffic', 'fly/free', 'fly/quick']; // needs the real Earth, which the copy without map servers does not have
export const pageOf = id => { const [s, p] = id.split('/'), S = NAV.find(q => q[0] === s), P = S?.[3].find(q => q[0] === p); return P && { id, sec: S, page: P }; };
// Pages that open the flight setup, and what they set. acts: the kinds of exercise that belong there (modes.js)
export const SETUP = {
  'fly/free': { play: 'world' },
  'fly/challenges': { play: 'train', acts: ['speed', 'nav', 'form', 'skill'] },
  'fly/training': { play: 'train', acts: ['all', 'skill', 'nav', 'form', 'emergency', 'landing', 'carrier', 'air', 'ground', 'bomb', 'missile', 'evade', 'speed'] },
  'missions/battle': { play: 'battle', mode: 'battle' },
  'missions/dogfight': { play: 'battle', mode: 'dogfight' },
  'missions/strike': { play: 'battle', mode: 'strike' },
  'missions/scenarios': { play: 'train', acts: ['air', 'ground', 'bomb', 'missile', 'evade', 'carrier'] },
  'missions/landing': { play: 'train', acts: ['landing', 'emergency'] },
};
// Words of aviation that not everybody knows. Shown when the pointer or the focus rests on a word with a dotted line
export const TERMS = {
  'Stalling speed': 'Below this speed the wings no longer hold the aircraft up. Lower the nose and add power to recover.',
  'Load limit': 'How hard you may turn or pull. At 9 g everything weighs nine times as much, and a pilot can lose sight.',
  'Ceiling': 'The greatest height at which the aircraft can still fly level.',
  'Climb at sea level': 'How fast it gains height at full power, low down where the air is thick.',
  'Roll rate': 'How quickly it can tip from one wing to the other.',
  'Wing loading': 'Weight carried by each square metre of wing. A low figure turns tighter and lands slower.',
  'With afterburner': 'Extra fuel burned behind the engine. Much more thrust, but the tanks empty several times faster.',
  'Thrust to weight': 'Above 1, the engines push harder than the aircraft weighs, so it can climb straight up.',
  'Power to weight': 'Engine power for each kilogram. More means a better climb.',
  'ICAO': 'The four letter code that pilots and air traffic control use.',
  'IATA': 'The three letter code on tickets and luggage tags.',
  'Elevation': 'Height of the airport above the sea.',
  'Chaff': 'Strips of metal foil that confuse radar guided missiles.',
  'Flares': 'Burning decoys that draw away heat seeking missiles.',
  'Belt': 'The mix of rounds in the guns: tracers you can see, and rounds that burn or pierce armour.',
  'Aimed at': 'The distance at which the lines of fire from all guns meet.',
  'Drop tanks': 'Extra fuel under the wings that can be thrown off.',
  'Load': 'The set of weapons that hangs under the aircraft.',
  'Flight help': 'With help, computers hold your path and keep the aircraft inside its limits. Without it you trim by hand and can stall.',
  'Emergency': 'Something fails right at the start, and you have to bring the aircraft down safely.',
  'Heading': 'The direction the nose points in: 360 is north, 090 east, 180 south, 270 west.',
  'Runway': 'Runways are named after their direction in tens of degrees: 09 points east, 27 points west.',
  'Land on': 'It is best to land against the wind, because you touch down slower.',
  'Weather': 'Wind, cloud, rain and temperature all change how the aircraft flies.',
  'Mouse speed': 'How far the aim circle moves when you move the mouse.',
};
export const term = t => TERMS[t] ? `<span class="term" tabindex="0" data-tip="${TERMS[t]}">${t}</span>` : t;
