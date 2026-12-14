// Checks the page's arithmetic against what the game is known to do, and its config against a real one.
//
//     node tools/test_site_math.js [path to a silksong.sticktuning.cfg written by the mod]
const fs = require('fs');
const path = require('path');

const docs = path.join(__dirname, '..', 'docs');
const holder = {};
new Function('window', fs.readFileSync(path.join(docs, 'settings.js'), 'utf8'))(holder);
const data = holder.STICK_TUNING_SETTINGS;
const M = require(path.join(docs, 'stick-math.js'));

let failed = 0;
let passed = 0;
function check(what, ok) {
  if (ok) passed++;
  else { failed++; console.log('FAIL  ' + what); }
}

function at(tilt, degreesBelowLevel) {
  const a = degreesBelowLevel * Math.PI / 180;
  return [tilt * Math.cos(a), -tilt * Math.sin(a)];
}

function withPreset(name) {
  return Object.assign(M.defaults(data), M.presetValues(data, name));
}

// The game's own values.
const game = M.defaults(data);
const left = M.paramsFor(game, 'left');
function down(p, tilt, degrees) { return !!(M.classAt(p, ...at(tilt, degrees)) & M.ATTACK_DOWN); }
function up(p, tilt, degrees) { return !!(M.classAt(p, ...at(tilt, -degrees)) & M.ATTACK_UP); }

check('straight down needs 55% tilt', down(left, 0.56, 90) && !down(left, 0.54, 90));
check('a 45 degree diagonal needs about 70% tilt', down(left, 0.71, 45) && !down(left, 0.69, 45));
check('full tilt needs 30 degrees below level', down(left, 1, 31) && !down(left, 1, 29));
check('up is the same shape as down', up(left, 0.56, 90) && !up(left, 0.54, 90) && up(left, 1, 31) && !up(left, 1, 29));
check('walking right starts at 41% tilt', !!(M.classAt(left, 0.42, 0) & M.RIGHT) && !(M.classAt(left, 0.40, 0) & M.RIGHT));
check('walking left starts at 41% tilt', !!(M.classAt(left, -0.42, 0) & M.LEFT) && !(M.classAt(left, -0.40, 0) & M.LEFT));
check('under 20% tilt is ignored', !!(M.classAt(left, 0.19, 0) & M.IGNORED) && !(M.classAt(left, 0.21, 0) & M.IGNORED));
check('past 90% tilt counts as all the way', Math.abs(M.deadZone(0.95, 0, 0.2, 0.9, false).x - 1) < 1e-9);
check('the middle of the dead zone range is half', Math.abs(M.deadZone(0.55, 0, 0.2, 0.9, false).x - 0.5) < 1e-9);

// PerAxis: a sideways lean under the inner dead zone is dropped and down is judged alone.
const perAxis = M.deadZone(0.15, -0.6, 0.2, 0.9, true);
check('PerAxis drops a small sideways lean', perAxis.x === 0 && Math.abs(perAxis.y + 0.4 / 0.7) < 1e-9);
check('PerAxis clamps each axis', M.deadZone(0.95, -0.95, 0.2, 0.9, true).x === 1 && M.deadZone(0.95, -0.95, 0.2, 0.9, true).y === -1);

// The right stick has no attack rule.
const right = M.paramsFor(game, 'right');
check('the right stick never gives an attack direction', (M.classAt(right, 0, -1) & (M.ATTACK_UP | M.ATTACK_DOWN)) === 0 && !!(M.classAt(right, 0, -1) & M.DOWN));

// The Angle rule at the game's numbers matches the game at full tilt.
const angle = M.paramsFor(Object.assign({}, game, { '5-rule': 'Angle' }), 'left');
check('Angle rule at 60 degrees matches the game at full tilt', down(angle, 1, 31) && !down(angle, 1, 29) && up(angle, 1, 31) && !up(angle, 1, 29));
check('Angle rule needs Minimum Tilt', down(angle, 0.56, 90) && !down(angle, 0.54, 90));

const forgiving = M.paramsFor(withPreset('MostForgiving'), 'left');
check('MostForgiving: down reaches 75 degrees off straight down', down(forgiving, 1, 16) && !down(forgiving, 1, 14));
check('MostForgiving: 35% tilt is enough', down(forgiving, 0.36, 90) && !down(forgiving, 0.34, 90));
check('MostForgiving: up reaches 65 degrees off straight up', up(forgiving, 1, 26) && !up(forgiving, 1, 24));

const widened = M.paramsFor(withPreset('ForgivingVanilla'), 'left');
check('ForgivingVanilla: straight down needs 41% tilt', down(widened, 0.42, 90) && !down(widened, 0.40, 90));
check('ForgivingVanilla: a 45 degree diagonal needs about 50% tilt', down(widened, 0.51, 45) && !down(widened, 0.48, 45));
check('ForgivingVanilla: full tilt needs about 17 degrees below level', down(widened, 1, 18.5) && !down(widened, 1, 16.5));
check('ForgivingVanilla: straight up needs 48% tilt', up(widened, 0.49, 90) && !up(widened, 0.47, 90));
check('ForgivingVanilla: full tilt needs about 24 degrees above level', up(widened, 1, 24.6) && !up(widened, 1, 22.6));

const widenedRight = M.paramsFor(withPreset('ForgivingVanilla'), 'right');
check('ForgivingVanilla: the right stick gets the same Up and Down', !!(M.classAt(widenedRight, 0, -0.42) & M.DOWN) && !(M.classAt(widenedRight, 0, -0.40) & M.DOWN) && !!(M.classAt(widenedRight, 0, 0.42) & M.UP));

// Snapback guard, stepped at 250 readings a second.
function run(values, readings) {
  const live = M.newLive();
  return readings.map(([t, x, y]) => M.stepLeft(live, values, data.guardEngageTilt, x, y || 0, t));
}
const guarded = withPreset('SnapbackGuardOnly');
let out = run(guarded, [[0, 1, 0], [0.004, 1, 0], [0.008, 0.3, 0], [0.012, -0.45, 0], [0.016, -0.45, 0], [0.02, -0.1, 0], [0.024, 0, 0]]);
check('guard: a spring back is thrown away', out[3].x === 0 && out[3].ignoring === 'left' && !(out[3].bits & M.LEFT));
out = run(game, [[0, 1, 0], [0.004, 1, 0], [0.008, 0.3, 0], [0.012, -0.45, 0]]);
check('no guard: the same spring back turns Hornet', !!(out[3].bits & M.LEFT) && out[3].ignoring === '');
out = run(guarded, [[0, 1, 0], [0.004, 0.2, 0], [0.008, -0.9, 0]]);
check('guard: a real turn goes straight through', out[2].x === -0.9 && !!(out[2].bits & M.LEFT));
out = run(guarded, [[0, 1, 0], [0.004, -0.6, 0], [0.09, -0.6, 0], [0.11, -0.6, 0]]);
check('guard: a half turn waits out Guard Time', out[1].x === 0 && out[2].x === 0 && out[3].x === -0.6);
out = run(guarded, [[0, 0, -1], [0.004, 0, 0.45]]);
check('guard: letting go of down is not a moment of up', out[1].y === 0 && out[1].ignoring === 'up');
out = run(Object.assign({}, guarded, { '7-guard-up-and-down': false }), [[0, 0, -1], [0.004, 0, 0.45]]);
check('guard: Guard Up And Down off leaves up and down alone', out[1].y === 0.45);

// Which way Hornet ends up facing after a flick right that springs back past the middle.
const flick = [[0, 1, 0], [0.004, 1, 0], [0.008, 0.3, 0], [0.012, -0.45, 0], [0.016, -0.1, 0], [0.02, 0, 0]];
check('Hornet starts out facing left', run(game, [[0, 0, 0]])[0].hornet === 'left');
out = run(game, flick);
check('no guard: a flick right leaves Hornet facing left', out[1].hornet === 'right' && out[3].turned && out[5].hornet === 'left');
out = run(guarded, flick);
check('guard: a flick right leaves Hornet facing right', out[0].turned && out[5].hornet === 'right');

// Direction Memory and Facing Memory.
const easier = withPreset('EasierDownAttacks');
out = run(easier, [[0, 0, -1], [0.05, 0, 0], [0.09, 0, 0], [0.12, 0, 0]]);
check('Direction Memory keeps down for 0.1 seconds', out[1].attack === 'down' && out[1].attackRemembered && out[2].attack === 'down' && out[3].attack === 'side');
out = run(game, [[0, 0, -1], [0.02, 0, 0]]);
check('the game forgets down at once', out[0].attack === 'down' && out[1].attack === 'side');
out = run(withPreset('MostForgiving'), [[0, -1, 0], [0.05, 0, 0], [0.12, 0, 0]]);
check('Facing Memory keeps left for 0.1 seconds', out[0].facing === 'left' && out[1].facing === 'left' && out[1].facingRemembered && out[2].facing === '');
out = run(easier, [[0, 0, 1], [0.02, 0, -1], [0.04, 0, 0]]);
check('the direction held last is the one remembered', out[2].attack === 'down');

// Presets and links.
data.presets.forEach(function (preset) {
  check('preset ' + preset.name + ' is recognized', M.matchPreset(data, withPreset(preset.name)) === preset.name);
  const back = M.fromHash(data, '#' + M.toHash(data, withPreset(preset.name)));
  check('preset ' + preset.name + ' survives a link', M.matchPreset(data, back) === preset.name);
});
check('a hand change shows Custom', M.matchPreset(data, Object.assign(withPreset('Vanilla'), { '4-down': 0.4 })) === 'Custom');
check('the game\'s values make an empty link', M.toHash(data, game) === '');
check('a link can\'t set a value out of range', M.fromHash(data, '#4-down=7&5-rule=Nope&junk')['4-down'] === 0.95 && M.fromHash(data, '#5-rule=Nope')['5-rule'] === 'Game');
check('every id the arithmetic reads is a setting', ['2-inner-dead-zone', '2-outer-dead-zone', '2-shape', '3-inner-dead-zone', '3-outer-dead-zone', '3-shape',
  '4-up', '4-down', '4-left', '4-right', '4-right-stick-up', '4-right-stick-down', '4-right-stick-left', '4-right-stick-right',
  '5-rule', '5-up-attack-angle', '5-down-attack-angle', '5-minimum-tilt', '5-direction-memory', '5-facing-memory',
  '7-guard-time', '7-guard-tilt', '7-guard-up-and-down', '1-enabled', '1-preset'].every(function (id) { return id in game; }));

check('the Paste Settings row is written as an empty text setting', M.buildConfig(data, game).indexOf('# Setting type: String\r\n# Default value: \r\nPaste Settings = \r\n') > 0);
check('the Settings Page row keeps its address in the config', /\r\n# Default value: https:\/\/\S+\r\nSettings Page = https:\/\/\S+\r\n/.test(M.buildConfig(data, game)));
check('a link can\'t change the Settings Page address', M.fromHash(data, '#1-settings-page=https%3A%2F%2Fexample.com')['1-settings-page'] === game['1-settings-page']);
check('a link can\'t put anything in Paste Settings', M.fromHash(data, '#1-paste-settings=hello')['1-paste-settings'] === '' && M.toHash(data, game) === '');

// The config, against one the mod wrote. The first line carries the version and the Preset lines were reworded
// after 0.5.0, so those are let through when the real file is an older one.
const real = process.argv[2];
if (real) {
  const theirs = fs.readFileSync(real, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  const values = M.defaults(data);
  let section = '';
  theirs.forEach(function (line) {
    const head = /^\[(.+)\]$/.exec(line);
    if (head) { section = head[1]; return; }
    const pair = /^([^#=][^=]*?) = (.*)$/.exec(line);
    if (!pair) return;
    const found = M.allSettings(data).filter(function (item) { return item.section === section && item.setting.key === pair[1]; })[0];
    check('the real file\'s ' + section + ' / ' + pair[1] + ' is a setting the page knows', !!found);
    if (found && found.setting.id !== '1-preset') values[found.setting.id] = M.tidy(found.setting, pair[2]);
  });
  // A file from an older version of the mod won't have a setting that was added since, so that one is left out here.
  const inTheirs = {};
  section = '';
  theirs.forEach(function (line) {
    const head = /^\[(.+)\]$/.exec(line);
    if (head) section = head[1];
    const pair = /^([^#=][^=]*?) = /.exec(line) || /^([^#=][^=]*?) =$/.exec(line);
    if (pair) inTheirs[section + '/' + pair[1]] = true;
  });
  const sameAsTheirs = Object.assign({}, data, {
    sections: data.sections.map(function (s) {
      return Object.assign({}, s, { settings: s.settings.filter(function (x) { return inTheirs[s.name + '/' + x.key]; }) });
    })
  });
  const ours = M.buildConfig(sameAsTheirs, values).split('\r\n');
  let different = 0;
  for (let i = 0; i < Math.max(ours.length, theirs.length); i++) {
    if (ours[i] === theirs[i]) continue;
    const a = ours[i] || '', b = theirs[i] || '';
    const allowed = (i === 0 && /^## Settings file was created by plugin /.test(a) && /^## Settings file was created by plugin /.test(b))
      || (/^## Sets every setting below/.test(a) && /^## Sets every setting below/.test(b))
      || (/^# Acceptable values: Custom,/.test(a) && /^# Acceptable values: Custom,/.test(b))
      || (/^Preset = /.test(a) && /^Preset = /.test(b) && (a === b || /= (Game|Vanilla)$/.test(a) && /= (Game|Vanilla)$/.test(b)));
    if (!allowed) {
      different++;
      if (different <= 8) console.log('  line ' + (i + 1) + '\n    page: ' + a + '\n    real: ' + b);
    }
  }
  check('the page writes the config the way the mod does (' + ours.length + ' lines against ' + theirs.length + ')', different === 0 && ours.length === theirs.length);
  console.log('Compared with ' + real);
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
