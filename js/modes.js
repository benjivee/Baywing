// The activities of the test flight. Each one is a selection of exercises (training.js, lessons.js) with a short description.
// `free` starts an ordinary flight without any exercise.
export const ACTIVITIES = {
  all: ['All exercises', 'Everything there is, sorted by kind.', null],
  free: ['Free flight', 'No task and no score. Start where you like and fly as you like.', []],
  air: ['Air combat practice', 'Balloons and drones first, then fighters that shoot back.', ['balloon', 'drone', 'fighters', 'dogfight', 'patrol', 'bombers', 'transports', 'helos', 'intercept', 'custom']],
  ground: ['Ground attack practice', 'Vehicles, convoys and buildings, with and without defences.', ['parked', 'convoy', 'tanks', 'rocket', 'plant', 'works', 'base', 'sead', 'custom']],
  bomb: ['Bombing range', 'Drop bombs and see how close they fell.', ['circle', 'seabomb', 'strip', 'plant', 'base', 'works']],
  missile: ['Missile testing', 'Try every guided weapon the aircraft carries.', ['missile', 'agm', 'sead', 'drone', 'escort']],
  carrier: ['Carrier operations', 'Catapults, wires and the ships around them.', ['launch', 'trap', 'flattop', 'anchored', 'fleet', 'escort']],
  emergency: ['Emergency training', 'Failures without warning, and how to get home.', ['engout', 'forced', 'stall', 'landing']],
  landing: ['Landing challenges', 'Softly, exactly, and on a deck that moves.', ['landing', 'spotland', 'trap', 'engout', 'takeoff']],
  form: ['Formation flying', 'Hold your place beside a leader who turns and climbs.', ['form']],
  evade: ['Air defence evasion', 'Radars, missiles and guns that want you.', ['dodge', 'zone', 'defence', 'sead']],
  nav: ['Navigation challenges', 'Find your way by heading, distance and landmarks.', ['nav', 'low']],
  speed: ['Speed trials', 'Fast in a straight line, round a course, and upwards.', ['race', 'speed', 'high', 'low']],
  skill: ['Aircraft handling', 'Stalls, hard turns and aerobatics.', ['stall', 'highg', 'aero', 'takeoff', 'low']],
};
