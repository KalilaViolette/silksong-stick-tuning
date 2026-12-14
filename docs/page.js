// Draws the stick, builds the settings from settings.js, and keeps the two in step.
(function () {
  'use strict';

  var data = window.STICK_TUNING_SETTINGS;
  var M = window.StickMath;

  var defaults = M.defaults(data);
  var values = M.fromHash(data, location.hash);
  var view = { stick: 'left', mode: 'attack' };
  var rows = {};

  // The same colors as the mod's images.
  var IGNORED = [38, 38, 38], NOTHING = [61, 61, 61], UP = [51, 140, 237], DOWN = [231, 102, 36], WALK = [0, 168, 136];
  var CSS = { ignored: '#262626', nothing: '#3d3d3d', up: '#338ced', down: '#e76624', walk: '#00a888', guard: '#e0b341', text: '#ededed', muted: '#a6a6a6', line: '#303030' };

  var TRACE_SECONDS = 2;
  // A mouse has no spring, so letting go plays a strong one: past the middle by a bit over half for a few
  // frames, then settling. That's enough to turn Hornet around on the game's own values.
  var SPRING_SWING = Math.PI / 0.07;
  var SPRING_FADE = 7.3;

  function $(id) { return document.getElementById(id); }
  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // With Enabled off the mod puts every value back to the game's, so the picture does too.
  function inEffect() { return values['1-enabled'] ? values : defaults; }

  // ---------- settings ----------

  var NOTES = { '6': 'The game counts these in steps of 0.02 seconds, so 0.16 is 8 steps.' };

  // Two decimals for most, none for degrees, and whatever was typed when it's finer than that.
  function shown(setting, value) {
    var places = setting.step >= 1 ? 0 : 2;
    var rounded = Number(value.toFixed(places));
    return rounded === value ? value.toFixed(places) : String(value);
  }
  function unitText(setting) { return setting.unit || ''; }
  function plain(setting, value) {
    if (setting.type === 'bool') return value ? 'on' : 'off';
    return M.show(setting, value);
  }

  function buildRow(setting) {
    var row = make('div', 'row');
    var name = make('div', 'name');
    var body = make('div', 'body');
    var control = make('div', 'control');
    var inputId = 's-' + setting.id;
    var update;

    if (setting.type === 'float') {
      var label = make('label', null, setting.key);
      label.htmlFor = inputId;
      name.appendChild(label);

      var slider = make('div', 'slider');
      var range = make('input');
      range.type = 'range';
      range.min = setting.min;
      range.max = setting.max;
      range.step = setting.step;
      range.setAttribute('aria-label', setting.key);
      var tick = make('span', 'tick');
      var part = (setting.default - setting.min) / (setting.max - setting.min);
      tick.style.left = 'calc(' + (part * 100) + '% - ' + (part * 16) + 'px + 8px)';
      tick.title = 'The game uses ' + M.show(setting, setting.default);
      slider.appendChild(range);
      slider.appendChild(tick);

      var number = make('input', 'number');
      number.type = 'number';
      number.id = inputId;
      number.min = setting.min;
      number.max = setting.max;
      number.step = setting.step;

      range.addEventListener('input', function () { change(setting.id, range.value); });
      number.addEventListener('change', function () { change(setting.id, number.value); });

      control.appendChild(slider);
      control.appendChild(number);
      control.appendChild(make('span', 'unit', unitText(setting)));
      update = function (value) {
        range.value = value;
        if (document.activeElement !== number || parseFloat(number.value) !== value) number.value = shown(setting, value);
      };
    } else if (setting.type === 'bool') {
      var boolLabel = make('label', null, setting.key);
      boolLabel.htmlFor = inputId;
      name.appendChild(boolLabel);

      var check = make('label', 'check');
      var box = make('input');
      box.type = 'checkbox';
      box.id = inputId;
      var state = make('span');
      check.appendChild(box);
      check.appendChild(state);
      box.addEventListener('change', function () { change(setting.id, box.checked); });
      control.appendChild(check);
      update = function (value) {
        box.checked = value;
        state.textContent = value ? 'On' : 'Off';
      };
    } else {
      name.appendChild(make('span', null, setting.key));
      var group = make('div', 'seg');
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', setting.key);
      var radios = setting.values.map(function (option) {
        var wrap = make('label');
        var radio = make('input');
        radio.type = 'radio';
        radio.name = inputId;
        radio.value = option;
        radio.addEventListener('change', function () { if (radio.checked) change(setting.id, option); });
        wrap.appendChild(radio);
        wrap.appendChild(make('span', null, option));
        group.appendChild(wrap);
        return radio;
      });
      control.appendChild(group);
      update = function (value) {
        radios.forEach(function (radio) { radio.checked = radio.value === value; });
      };
    }

    var reset = make('button', 'reset', 'Reset to ' + plain(setting, setting.default));
    reset.type = 'button';
    reset.hidden = true;
    reset.addEventListener('click', function () { change(setting.id, setting.default); });
    name.appendChild(reset);

    var idle = make('p', 'idle');
    idle.hidden = true;
    body.appendChild(control);
    body.appendChild(make('p', 'desc', setting.description));
    body.appendChild(idle);
    row.appendChild(name);
    row.appendChild(body);

    rows[setting.id] = {
      setting: setting,
      idle: idle,
      show: function () {
        var value = values[setting.id];
        update(value);
        reset.hidden = value === setting.default || (setting.type === 'float' && Math.abs(value - setting.default) < 0.0005);
      }
    };
    return row;
  }

  function buildSettings() {
    var host = $('groups');
    data.sections.forEach(function (section) {
      var group = make('section', 'group');
      group.appendChild(make('h2', null, section.name));
      var note = NOTES[section.name.split('.')[0]];
      if (note) group.appendChild(make('p', 'note', note));
      section.settings.forEach(function (setting) {
        if (setting.id !== '1-preset' && setting.type !== 'text') group.appendChild(buildRow(setting));
      });
      host.appendChild(group);
    });

    var preset = $('preset');
    settingFor('1-preset').values.forEach(function (name) {
      var option = make('option', null, name);
      option.value = name;
      preset.appendChild(option);
    });
    preset.addEventListener('change', function () {
      if (preset.value !== 'Custom') {
        var wanted = M.presetValues(data, preset.value);
        for (var id in wanted) values[id] = wanted[id];
      }
      showAll();
    });
  }

  function settingFor(id) {
    return M.allSettings(data).filter(function (item) { return item.setting.id === id; })[0].setting;
  }

  // A setting moved by hand. The picture turns to whichever view shows what it does.
  function change(id, value) {
    values[id] = M.tidy(rows[id].setting, value);
    rows[id].show();

    if (id.indexOf('3-') === 0 || id.indexOf('4-right-stick') === 0) setView('right', 'held');
    else if (id === '4-left' || id === '4-right') setView('left', 'held');
    else if (id === '4-up' || id === '4-down') setView('left', values['5-rule'] === 'Angle' ? 'held' : view.mode);
    else if (id === '5-rule' || id === '5-down-attack-angle' || id === '5-up-attack-angle' || id === '5-minimum-tilt') setView('left', 'attack');
    else if (id.indexOf('2-') === 0) setView('left', view.mode);

    afterChange();
  }

  function showAll() {
    for (var id in rows) rows[id].show();
    afterChange();
  }

  function setIdle(ids, on, why) {
    ids.forEach(function (id) {
      rows[id].idle.hidden = !on;
      rows[id].idle.textContent = on ? why : '';
    });
  }

  function afterChange() {
    $('preset').value = M.matchPreset(data, values);
    $('off-note').hidden = values['1-enabled'];
    setIdle(['5-down-attack-angle', '5-up-attack-angle', '5-minimum-tilt'], values['5-rule'] !== 'Angle', 'Rule is Game, so this does nothing right now.');
    setIdle(['7-guard-tilt', '7-guard-up-and-down'], values['7-guard-time'] <= 0, 'Guard Time is 0, so this does nothing right now.');
    $('config').textContent = M.buildConfig(data, values);

    var hash = M.toHash(data, values);
    try { history.replaceState(null, '', hash ? '#' + hash : location.pathname + location.search); } catch (e) { /* a page opened from a file can refuse this */ }
    zonesWaiting = true;
  }

  // ---------- the picture ----------

  var zones = $('zones'), dot = $('dot'), trace = $('trace');
  var zonesCtx = zones.getContext('2d'), dotCtx = dot.getContext('2d'), traceCtx = trace.getContext('2d');
  var size = 0, scale = 1, center = 0, radius = 1, traceWidth = 0, traceHeight = 148;
  var zonesWaiting = true;
  var gameKinds = {};
  var differsFromGame = false;

  function setView(stick, mode) {
    if (stick === 'right') mode = 'held';
    if (view.stick !== stick) {
      live = M.newLive();
      samples = [];
    }
    view.stick = stick;
    view.mode = mode;
    document.querySelectorAll('input[name="view-stick"]').forEach(function (radio) { radio.checked = radio.value === stick; });
    document.querySelectorAll('input[name="view-mode"]').forEach(function (radio) {
      radio.checked = radio.value === mode;
      if (radio.value === 'attack') radio.disabled = stick === 'right';
    });
    zonesWaiting = true;
  }

  function measure() {
    var box = zones.parentNode.getBoundingClientRect();
    var newScale = Math.min(window.devicePixelRatio || 1, 2);
    var newWidth = trace.clientWidth;
    if (Math.round(box.width) === size && newScale === scale && newWidth === traceWidth) return;
    size = Math.round(box.width);
    scale = newScale;
    center = size / 2;
    radius = size / 2 - 5;
    zones.width = zones.height = dot.width = dot.height = Math.round(size * scale);
    traceWidth = newWidth;
    trace.width = Math.round(traceWidth * scale);
    trace.height = Math.round(traceHeight * scale);
    gameKinds = {};
    zonesWaiting = true;
  }

  // What to paint at a spot: 0 ignored, 1 side attack, 2 up attack, 3 down attack, 4 and up the held directions.
  function kindOf(bits, mode) {
    if (mode === 'attack') return bits & M.ATTACK_UP ? 2 : bits & M.ATTACK_DOWN ? 3 : bits & M.IGNORED ? 0 : 1;
    return bits & M.IGNORED ? 0 : 4 + (bits & 15);
  }

  // Two colors for a kind means two directions held at once, painted as stripes of both.
  function colorsOf(kind) {
    if (kind === 0) return [IGNORED];
    if (kind === 1 || kind === 4) return [NOTHING];
    if (kind === 2) return [UP];
    if (kind === 3) return [DOWN];
    var held = kind - 4, colors = [];
    if (held & (M.LEFT | M.RIGHT)) colors.push(WALK);
    if (held & M.UP) colors.push(UP);
    if (held & M.DOWN) colors.push(DOWN);
    return colors;
  }
  var PALETTE = [];
  for (var k = 0; k < 20; k++) PALETTE.push(colorsOf(k));

  // The kind at every pixel corner. Each pixel is then the average of its four corners, which smooths the edges.
  function kindsFor(p, mode, pixels) {
    var grid = new Uint8Array((pixels + 1) * (pixels + 1));
    var middle = pixels / 2, reach = radius * scale, i = 0;
    for (var gy = 0; gy <= pixels; gy++) {
      var y = -(gy - middle) / reach;
      for (var gx = 0; gx <= pixels; gx++, i++) {
        var x = (gx - middle) / reach;
        grid[i] = x * x + y * y > 1 ? 255 : kindOf(M.classAt(p, x, y), mode);
      }
    }
    return grid;
  }

  function drawZones() {
    var pixels = zones.width;
    if (!pixels) return;
    var p = M.paramsFor(inEffect(), view.stick);
    var grid = kindsFor(p, view.mode, pixels);

    var key = view.stick + view.mode;
    if (!gameKinds[key]) gameKinds[key] = kindsFor(M.paramsFor(defaults, view.stick), view.mode, pixels);
    differsFromGame = false;
    var theirs = gameKinds[key];
    for (var n = 0; n < grid.length; n++) {
      if (grid[n] !== theirs[n]) { differsFromGame = true; break; }
    }

    var image = zonesCtx.createImageData(pixels, pixels);
    var out = image.data, across = pixels + 1, o = 0, stripeWidth = 6 * scale;
    for (var py = 0; py < pixels; py++) {
      for (var px = 0; px < pixels; px++, o += 4) {
        var at = py * across + px;
        var stripe = Math.floor((px + py) / stripeWidth) & 1;
        var r = 0, g = 0, b = 0, inside = 0;
        for (var c = 0; c < 4; c++) {
          var kind = grid[at + (c & 1) + (c >> 1) * across];
          if (kind === 255) continue;
          var colors = PALETTE[kind];
          var color = colors[colors.length > 1 ? stripe : 0];
          r += color[0]; g += color[1]; b += color[2]; inside++;
        }
        if (!inside) continue;
        out[o] = r / inside; out[o + 1] = g / inside; out[o + 2] = b / inside; out[o + 3] = 255 * inside / 4;
      }
    }
    zonesCtx.setTransform(1, 0, 0, 1, 0, 0);
    zonesCtx.putImageData(image, 0, 0);
    zonesCtx.setTransform(scale, 0, 0, scale, 0, 0);

    var ctx = zonesCtx;
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#7a7a7a';
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.stroke();

    // The outer dead zone. Past it the stick counts as pushed all the way.
    if (p.outer < 0.995) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      if (p.perAxis) ctx.rect(center - p.outer * radius, center - p.outer * radius, p.outer * radius * 2, p.outer * radius * 2);
      else ctx.arc(center, center, p.outer * radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (differsFromGame) drawGameZones(ctx);

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(center - 4, center); ctx.lineTo(center + 4, center);
    ctx.moveTo(center, center - 4); ctx.lineTo(center, center + 4);
    ctx.stroke();

    drawLabels(ctx, p);
    drawLegend(p);
  }

  // Where the game's own zones end, dotted over the top once a setting has moved them.
  function drawGameZones(ctx) {
    var p = M.paramsFor(defaults, view.stick);
    if (p.perAxis) return;
    ctx.save();
    ctx.setLineDash([1.5, 5]);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.75;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';

    function edge(toward, threshold) {
      var half = Math.acos(threshold), first = true;
      ctx.beginPath();
      function point(angle, tilt) {
        var x = center + Math.cos(toward + angle) * tilt * radius;
        var y = center - Math.sin(toward + angle) * tilt * radius;
        if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        first = false;
      }
      point(-half, 1);
      for (var s = 0; s <= 48; s++) {
        var angle = -half + 2 * half * s / 48;
        point(angle, Math.min(p.outer, p.inner + (p.outer - p.inner) * threshold / Math.cos(angle)));
      }
      point(half, 1);
      ctx.stroke();
    }

    edge(Math.PI / 2, p.up);
    edge(-Math.PI / 2, p.down);
    if (view.mode === 'held') {
      edge(0, p.right);
      edge(Math.PI, p.left);
    }
    var now = M.paramsFor(inEffect(), view.stick);
    if (now.perAxis || Math.abs(now.inner - p.inner) > 0.0005) {
      ctx.beginPath();
      ctx.arc(center, center, p.inner * radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLabels(ctx, p) {
    var small = size < 300;
    var labels = view.mode === 'attack'
      ? [['Up attack', 0, 0.72, 2], ['Down attack', 0, -0.72, 3], ['Side attack', -0.6, 0, 1], ['Side attack', 0.6, 0, 1]]
      : [['Up', 0, 0.72, 4 + M.UP], ['Down', 0, -0.72, 4 + M.DOWN], ['Left', -0.68, 0, 4 + M.LEFT], ['Right', 0.68, 0, 4 + M.RIGHT]];
    if (small && view.mode === 'attack') labels.length = 2;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = '500 ' + (small ? 12 : 15) + 'px Inter, "Segoe UI", system-ui, sans-serif';
    labels.forEach(function (label) {
      if (kindOf(M.classAt(p, label[1], label[2]), view.mode) !== label[3]) return;
      ctx.fillText(label[0], center + label[1] * radius, center - label[2] * radius);
    });

    if (!small && p.inner >= 0.17 && kindOf(M.classAt(p, 0, -p.inner * 0.6), view.mode) === 0) {
      ctx.fillStyle = CSS.muted;
      ctx.font = '500 12px Inter, "Segoe UI", system-ui, sans-serif';
      ctx.fillText('Ignored', center, center + p.inner * 0.6 * radius);
    }
  }

  var legendShown = '';
  function drawLegend(p) {
    var items = view.mode === 'attack'
      ? [[CSS.up, 'Up attack'], [CSS.down, 'Down attack'], [CSS.nothing, 'Side attack'], [CSS.ignored, 'Ignored']]
      : [[CSS.up, 'Up'], [CSS.down, 'Down'], [CSS.walk, 'Left or right'], [CSS.nothing, 'Nothing held'], [CSS.ignored, 'Ignored']];
    if (p.outer < 0.995) items.push(['line', 'Outer dead zone']);
    if (differsFromGame) items.push(['dots', 'The game\'s own zones']);
    var wanted = JSON.stringify(items);
    if (wanted === legendShown) return;
    legendShown = wanted;

    var host = $('legend');
    host.textContent = '';
    items.forEach(function (item) {
      var entry = make('li');
      var swatch = make('i');
      if (item[0] === 'line') swatch.className = 'line';
      else if (item[0] === 'dots') swatch.className = 'line dots';
      else {
        swatch.style.background = item[0];
        if (item[0] === CSS.ignored) swatch.style.outline = '1px solid #555';
      }
      entry.appendChild(swatch);
      entry.appendChild(document.createTextNode(item[1]));
      host.appendChild(entry);
    });
  }

  // ---------- the stick, live ----------

  var live = M.newLive();
  var samples = [];
  var mouse = { down: false, x: 0, y: 0, spring: null };
  var readoutRows = {};
  var controllerShown = null;

  function findPad() {
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    var need = view.stick === 'right' ? 4 : 2;
    for (var i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected && pads[i].axes && pads[i].axes.length >= need) return pads[i];
    }
    return null;
  }

  function clampAxis(v) { return v > 1 ? 1 : v < -1 ? -1 : v; }

  function readStick(now, pad) {
    if (mouse.down) return [mouse.x, mouse.y];
    if (mouse.spring) {
      var t = now - mouse.spring.at;
      var left = Math.exp(-SPRING_FADE * t);
      if (left < 0.02) mouse.spring = null;
      else return [mouse.spring.x * left * Math.cos(SPRING_SWING * t), mouse.spring.y * left * Math.cos(SPRING_SWING * t)];
    }
    if (pad) {
      var across = 0, down = 1;
      if (view.stick === 'right') {
        across = 2;
        down = 3;
        // Firefox hands over a PlayStation controller the way Windows lists it, with the triggers in between,
        // so the right stick's up and down is the sixth axis there.
        if (pad.mapping !== 'standard' && /^054c-/i.test(pad.id) && pad.axes.length >= 6) down = 5;
      }
      // A browser gives down as positive. The game and this page count up as positive.
      return [clampAxis(pad.axes[across] || 0), clampAxis(-(pad.axes[down] || 0))];
    }
    return [0, 0];
  }

  function pointerSpot(event) {
    var box = dot.getBoundingClientRect();
    var x = (event.clientX - box.left - box.width / 2) / (radius * box.width / size);
    var y = -(event.clientY - box.top - box.height / 2) / (radius * box.height / size);
    var tilt = Math.sqrt(x * x + y * y);
    if (tilt > 1) { x /= tilt; y /= tilt; }
    mouse.x = x;
    mouse.y = y;
  }

  dot.addEventListener('pointerdown', function (event) {
    dot.setPointerCapture(event.pointerId);
    mouse.down = true;
    mouse.spring = null;
    dot.classList.add('dragging');
    pointerSpot(event);
    event.preventDefault();
  });
  dot.addEventListener('pointermove', function (event) { if (mouse.down) pointerSpot(event); });
  function letGo() {
    if (!mouse.down) return;
    mouse.down = false;
    dot.classList.remove('dragging');
    if ($('spring').checked) mouse.spring = { x: mouse.x, y: mouse.y, at: performance.now() / 1000 };
  }
  dot.addEventListener('pointerup', letGo);
  dot.addEventListener('pointercancel', letGo);

  function buildReadout() {
    var host = $('readout');
    [['stick', 'Stick'], ['pointing', 'Pointing'], ['after', 'After dead zone'], ['held', 'Held'], ['attack', 'Attack would go'], ['guard', 'Snapback guard']].forEach(function (pair) {
      var term = make('dt', null, pair[1]);
      var value = make('dd');
      var main = make('span');
      var aside = make('span', 'aside');
      value.appendChild(main);
      value.appendChild(aside);
      host.appendChild(term);
      host.appendChild(value);
      readoutRows[pair[0]] = { term: term, value: value, main: main, aside: aside, text: null };
    });
  }

  function say(key, text, aside) {
    var row = readoutRows[key];
    var whole = text + '|' + (aside || '');
    if (row.text === whole) return;
    row.text = whole;
    row.main.textContent = text;
    row.aside.textContent = aside ? ' ' + aside : '';
  }

  // A hair under zero still reads +0.00, the same as the mod's own readout.
  function signed(v) {
    var shown = Math.abs(v).toFixed(2);
    return (v < 0 && shown !== '0.00' ? '-' : '+') + shown;
  }

  function showReadout(rawX, rawY, result) {
    var tilt = Math.min(1, Math.sqrt(result.x * result.x + result.y * result.y));
    say('stick', 'x ' + signed(result.x) + ', y ' + signed(result.y) + ', tilt ' + Math.round(tilt * 100) + '%');

    var pointing = 'centered';
    if (tilt >= 0.05) {
      var offDown = Math.acos(Math.max(-1, Math.min(1, -result.y / Math.sqrt(result.x * result.x + result.y * result.y)))) * 180 / Math.PI;
      pointing = offDown <= 90 ? Math.round(offDown) + ' degrees off straight down' : Math.round(180 - offDown) + ' degrees off straight up';
    }
    say('pointing', pointing);
    say('after', 'x ' + signed(result.afterX) + ', y ' + signed(result.afterY));

    var held = '';
    if (result.bits & M.LEFT) held += 'Left ';
    if (result.bits & M.RIGHT) held += 'Right ';
    if (result.bits & M.UP) held += 'Up ';
    if (result.bits & M.DOWN) held += 'Down ';
    say('held', held ? held.trim() : 'nothing');

    var leftStick = view.stick === 'left';
    readoutRows.attack.term.hidden = readoutRows.attack.value.hidden = !leftStick;
    readoutRows.guard.term.hidden = readoutRows.guard.value.hidden = !leftStick;
    if (!leftStick) return;

    var attack = result.attack === 'up' ? 'Up' : result.attack === 'down' ? 'Down' : 'Sideways';
    var aside = result.attackRemembered ? '(kept by Direction Memory)' : result.attack === 'down' ? '(down attacks only happen in the air)' : '';
    say('attack', attack, aside);
    say('guard', inEffect()['7-guard-time'] <= 0 ? 'off' : result.ignoring ? 'ignoring ' + result.ignoring : 'watching');
  }

  function showController(pad) {
    var text = pad
      ? 'Controller: ' + pad.id.replace(/\s*\((?:STANDARD GAMEPAD\s*)?Vendor:.*\)\s*$/i, '').replace(/\s*\(STANDARD GAMEPAD\)\s*$/i, '').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '')
      : 'No controller found. Press a button on it, or drag the stick.';
    if (text === controllerShown) return;
    controllerShown = text;
    $('controller').textContent = text;
    $('spring-row').hidden = !!pad;
  }

  // Which way Hornet would be facing, under the stick. It starts out left, so a flick right that ends up left stands out.
  var facingShown = null, facingTimer = 0;
  function showFacing(result) {
    var host = $('facing');
    var wanted = view.stick === 'left' ? result.hornet : '';
    if (wanted === facingShown) return;
    var turned = !!facingShown && !!wanted;
    facingShown = wanted;
    host.hidden = !wanted;
    if (!wanted) return;
    host.classList.toggle('right', wanted === 'right');
    host.lastElementChild.textContent = 'Hornet faces ' + wanted;
    if (!turned) return;
    host.classList.add('turned');
    clearTimeout(facingTimer);
    facingTimer = setTimeout(function () { host.classList.remove('turned'); }, 500);
  }

  function drawDot(rawX, rawY, result) {
    var ctx = dotCtx;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, size, size);

    function spot(x, y) {
      var tilt = Math.sqrt(x * x + y * y);
      if (tilt > 1) { x /= tilt; y /= tilt; }
      return [center + x * radius, center - y * radius];
    }
    var raw = spot(rawX, rawY), got = spot(result.x, result.y);

    // What the stick really did, when the guard threw some of it away.
    if (rawX !== result.x || rawY !== result.y) {
      ctx.beginPath();
      ctx.arc(raw[0], raw[1], 6, 0, Math.PI * 2);
      ctx.strokeStyle = CSS.guard;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.lineTo(got[0], got[1]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(got[0], got[1], 7, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#191919';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawTrace(now) {
    var ctx = traceCtx;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, traceWidth, traceHeight);

    var gutter = 86, right = traceWidth - 2, wide = right - gutter;
    var lanes = [
      { label: 'Left and right', raw: 'rawX', got: 'x', band: 'Facing', middle: 24 },
      { label: 'Up and down', raw: 'rawY', got: 'y', band: 'Attack', middle: 90 }
    ];
    var reach = 18;
    function across(t) { return right - (now - t) / TRACE_SECONDS * wide; }

    ctx.font = '12px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = CSS.muted;
    ctx.textAlign = 'left';
    ctx.fillText(TRACE_SECONDS + ' seconds ago', gutter, traceHeight - 8);
    ctx.textAlign = 'right';
    ctx.fillText('now', right, traceHeight - 8);
    ctx.textAlign = 'left';

    lanes.forEach(function (lane, which) {
      var bandTop = lane.middle + reach + 10;

      ctx.fillStyle = CSS.muted;
      ctx.fillText(lane.label, 0, lane.middle);
      if (view.stick === 'left') ctx.fillText(which === 0 && samples.length ? 'Faces ' + samples[samples.length - 1].hornet : lane.band, 0, bandTop + 4);

      ctx.setLineDash([]);
      ctx.strokeStyle = CSS.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gutter, lane.middle); ctx.lineTo(right, lane.middle);
      ctx.stroke();
      ctx.fillStyle = '#1f1f1f';
      ctx.fillRect(gutter, lane.middle - reach - 2, wide, 1);
      ctx.fillRect(gutter, lane.middle + reach + 1, wide, 1);
      if (view.stick === 'left') {
        ctx.fillStyle = '#232323';
        ctx.fillRect(gutter, bandTop, wide, 9);
      }

      if (samples.length < 2) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(gutter, 0, wide, traceHeight);
      ctx.clip();

      // The bands: which way an attack would face, and which way it would go.
      if (view.stick === 'left') {
        var run = null, runFrom = 0;
        for (var i = 1; i <= samples.length; i++) {
          var s = samples[i];
          var look = null;
          // Which way Hornet faces sits high for right and low for left, like the line above it. It's solid while
          // a side is held, lighter while Facing Memory keeps it, and faint once she's only standing that way.
          if (s && which === 0) look = { color: CSS.walk, alpha: s.sideHeld ? 1 : s.facingRemembered ? 0.6 : 0.3, top: s.hornet === 'right' ? 0 : 5, tall: 4 };
          if (s && which === 1 && s.attack !== 'side') look = { color: s.attack === 'up' ? CSS.up : CSS.down, alpha: s.attackRemembered ? 0.4 : 1, top: 0, tall: 9 };
          if (!run && !look) continue;
          if (run && look && run.color === look.color && run.alpha === look.alpha && run.top === look.top) continue;
          // One box for each stretch that stays the same.
          var edge = across(samples[i - 1].t);
          if (run) {
            ctx.globalAlpha = run.alpha;
            ctx.fillStyle = run.color;
            ctx.fillRect(runFrom, bandTop + run.top, Math.max(1, edge - runFrom), run.tall);
          }
          run = look;
          runFrom = edge;
        }
        ctx.globalAlpha = 1;
      }

      function line(field, style, width) {
        ctx.beginPath();
        for (var i = 0; i < samples.length; i++) {
          var x = across(samples[i].t), y = lane.middle - samples[i][field] * reach;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.strokeStyle = style;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      line(lane.raw, '#787878', 1);
      line(lane.got, CSS.text, 1.75);

      // The readings the guard threw away.
      ctx.strokeStyle = CSS.guard;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (var j = 1; j < samples.length; j++) {
        if (samples[j][lane.raw] === samples[j][lane.got]) continue;
        ctx.moveTo(across(samples[j - 1].t), lane.middle - samples[j - 1][lane.raw] * reach);
        ctx.lineTo(across(samples[j].t), lane.middle - samples[j][lane.raw] * reach);
      }
      ctx.stroke();
      ctx.restore();
    });
  }

  function frame(stamp) {
    var now = stamp / 1000;
    measure();
    if (zonesWaiting) {
      zonesWaiting = false;
      drawZones();
    }

    var pad = findPad();
    var stick = readStick(now, pad);
    var active = inEffect();
    var result;
    if (view.stick === 'left') result = M.stepLeft(live, active, data.guardEngageTilt, stick[0], stick[1], now);
    else {
      var p = M.paramsFor(active, 'right');
      var after = M.deadZone(stick[0], stick[1], p.inner, p.outer, p.perAxis);
      result = { x: stick[0], y: stick[1], afterX: after.x, afterY: after.y, bits: M.classAt(p, stick[0], stick[1]), attack: 'side', facing: '', ignoring: '' };
    }

    samples.push({
      t: now, rawX: stick[0], rawY: stick[1], x: result.x, y: result.y,
      attack: result.attack, attackRemembered: result.attackRemembered, facing: result.facing, facingRemembered: result.facingRemembered,
      hornet: result.hornet, sideHeld: !!(result.bits & (M.LEFT | M.RIGHT))
    });
    while (samples.length && samples[0].t < now - TRACE_SECONDS - 0.2) samples.shift();

    showController(pad);
    showFacing(result);
    showReadout(stick[0], stick[1], result);
    drawDot(stick[0], stick[1], result);
    drawTrace(now);
    requestAnimationFrame(frame);
  }

  // ---------- copying ----------

  function copy(text, done) {
    function fallback() {
      var area = make('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(area);
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    else fallback();
  }

  $('copy-config').addEventListener('click', function () {
    copy(M.buildConfig(data, values), function (ok) {
      $('status').textContent = ok
        ? 'Config copied. In the game, press F1, open Silksong Stick Tuning and press Paste from clipboard. With the game closed, paste it over BepInEx\\config\\' + data.pluginGuid + '.cfg.'
        : 'The browser wouldn\'t copy it. Open Show the config at the bottom and copy it from there.';
    });
  });

  $('copy-link').addEventListener('click', function () {
    copy(location.href, function (ok) {
      $('status').textContent = ok
        ? 'Link copied. It opens this page with these settings.'
        : 'The browser wouldn\'t copy it. The address bar has the same link.';
    });
  });

  // ---------- start ----------

  buildSettings();
  buildReadout();
  $('made-for').textContent = 'Made for ' + data.pluginName + ' ' + data.pluginVersion + '. Hollow Knight: Silksong belongs to Team Cherry. This is a fan mod.';

  document.querySelectorAll('input[name="view-stick"]').forEach(function (radio) {
    radio.addEventListener('change', function () { if (radio.checked) setView(radio.value, radio.value === 'right' ? 'held' : view.mode); });
  });
  document.querySelectorAll('input[name="view-mode"]').forEach(function (radio) {
    radio.addEventListener('change', function () { if (radio.checked) setView(view.stick, radio.value); });
  });
  window.addEventListener('hashchange', function () {
    values = M.fromHash(data, location.hash);
    showAll();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { zonesWaiting = true; });

  setView('left', 'attack');
  showAll();
  requestAnimationFrame(frame);
})();
