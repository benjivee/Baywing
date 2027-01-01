// The map of the menu. One screen: three kinds of flight on top, four boxes below, and each choice in one place only.
// Kinds of flight: [what prefs.play holds, name, the panel of the second box, the name of that box]
export const MODES3 = [['world', 'Free flight', 'where', 'Where'], ['battle', 'Battle', 'battle', 'Battle'], ['train', 'Training', 'exercise', 'Exercise']];
// Every panel that can stand above the boxes
export const PAGES_ = ['home', 'details', 'paint', 'aircraft', 'where', 'battle', 'exercise', 'sky', 'load', 'career', 'settings'];
// Panels with tabs: [key, name, what it holds]
export const TABS = {
  career: [['profile', 'Profile'], ['achievements', 'Achievements'], ['logbook', 'Logbook']],
  settings: [['picture', 'Picture and sound', ['graphics', 'audio']], ['controls', 'Controls', ['controls', 'physics']], ['game', 'Game', ['gameplay', 'traffic', 'interface']]],
};
// Every exercise stands in exactly one list: [key, name, exercises (training.js, lessons.js)]
export const LESSONS = [
  ['fly', 'Flying', ['takeoff', 'stall', 'highg', 'aero', 'form', 'nav', 'low', 'high', 'speed', 'race']],
  ['land', 'Landing and emergencies', ['landing', 'spotland', 'trap', 'launch', 'engout', 'forced']],
  ['air', 'Air combat', ['balloon', 'drone', 'fighters', 'dogfight', 'bombers', 'intercept', 'patrol', 'transports', 'helos', 'missile', 'dodge']],
  ['ground', 'Ground targets', ['parked', 'convoy', 'tanks', 'plant', 'base', 'strip', 'works', 'sead', 'circle', 'defence', 'zone', 'rocket', 'agm']],
  ['sea', 'Ships', ['anchored', 'fleet', 'seabomb', 'escort', 'flattop']],
  ['own', 'Your own targets', ['custom']],
];
// Panels of the menu while flying: the tabs of each, by their name in quick.js
export const FLIGHT = { info: [], sky: [['sky', 'Weather']], ac: [['flight', 'Repair and fuel'], ['sys', 'Systems'], ['land', 'Ground crew']], tg: [['tg', 'Targets'], ['air', 'Air traffic']], rec: [], set: TABS.settings };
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
