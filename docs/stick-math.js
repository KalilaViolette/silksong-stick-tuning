// The same arithmetic the game and the mod do with the stick, kept apart from the page so it can be checked by itself.
(function (root) {
  'use strict';

  // What classAt hands back, one bit each.
  var LEFT = 1, RIGHT = 2, UP = 4, DOWN = 8, IGNORED = 16, ATTACK_UP = 32, ATTACK_DOWN = 64;

  function axisDeadZone(v, lower, upper) {
    var amount = Math.abs(v);
    if (amount < lower) return 0;
    if (amount > upper) return v < 0 ? -1 : 1;
    return (v < 0 ? -1 : 1) * (amount - lower) / (upper - lower);
  }

  // Round keeps the direction and judges the tilt. PerAxis judges each axis apart from the other.
  function deadZone(x, y, lower, upper, perAxis) {
    if (perAxis) return { x: axisDeadZone(x, lower, upper), y: axisDeadZone(y, lower, upper) };
    var tilt = Math.sqrt(x * x + y * y);
    if (tilt < lower || tilt < 1e-5) return { x: 0, y: 0 };
    if (tilt > upper) return { x: x / tilt, y: y / tilt };
    var scale = (tilt - lower) / (upper - lower) / tilt;
    return { x: x * scale, y: y * scale };
  }

  // The numbers one stick is judged by, pulled out of the settings.
  function paramsFor(values, stick) {
    var left = stick !== 'right';
    var inner = values[left ? '2-inner-dead-zone' : '3-inner-dead-zone'];
    var p = {
      inner: inner,
      outer: Math.max(values[left ? '2-outer-dead-zone' : '3-outer-dead-zone'], inner + 0.05),
      perAxis: values[left ? '2-shape' : '3-shape'] === 'PerAxis',
      up: values[left ? '4-up' : '4-right-stick-up'],
      down: values[left ? '4-down' : '4-right-stick-down'],
      left: values[left ? '4-left' : '4-right-stick-left'],
      right: values[left ? '4-right' : '4-right-stick-right'],
      attack: left,
      angleRule: false,
      cosUp: 0,
      cosDown: 0,
      minTilt: 0
    };
    if (left) {
      p.angleRule = values['5-rule'] === 'Angle';
      p.cosUp = Math.cos(values['5-up-attack-angle'] * Math.PI / 180);
      p.cosDown = Math.cos(values['5-down-attack-angle'] * Math.PI / 180);
      p.minTilt = values['5-minimum-tilt'];
    }
    return p;
  }

  // Everything the game would say about the stick at x, y. Up is positive y. No memory, just this moment.
  function classAt(p, x, y) {
    var ax, ay;
    var tilt = Math.sqrt(x * x + y * y);
    if (p.perAxis) {
      ax = axisDeadZone(x, p.inner, p.outer);
      ay = axisDeadZone(y, p.inner, p.outer);
    } else if (tilt < p.inner || tilt < 1e-5) {
      ax = 0;
      ay = 0;
    } else if (tilt > p.outer) {
      ax = x / tilt;
      ay = y / tilt;
    } else {
      var scale = (tilt - p.inner) / (p.outer - p.inner) / tilt;
      ax = x * scale;
      ay = y * scale;
    }

    var bits = 0;
    if (-ax > p.left) bits |= LEFT;
    if (ax > p.right) bits |= RIGHT;
    if (ay > p.up) bits |= UP;
    if (-ay > p.down) bits |= DOWN;
    if (ax === 0 && ay === 0) bits |= IGNORED;

    if (p.attack) {
      if (p.angleRule) {
        // The Angle rule goes by the stick before the dead zone. Up wins when both would count.
        if (tilt > 0 && Math.min(1, tilt) >= p.minTilt) {
          var towardUp = y / tilt;
          if (towardUp >= p.cosUp) bits |= ATTACK_UP;
          else if (-towardUp >= p.cosDown) bits |= ATTACK_DOWN;
        }
      } else if (bits & UP) bits |= ATTACK_UP;
      else if (bits & DOWN) bits |= ATTACK_DOWN;
    }
    return bits;
  }

  function newGuard() {
    return { signX: 0, signY: 0, timeX: -100, timeY: -100 };
  }

  // One axis of the snapback guard. Hands back 0 when the reading is thrown away.
  function guardAxis(value, guard, axis, now, guardTime, guardTilt, engageTilt) {
    var amount = Math.abs(value);
    var sign = value > 0 ? 1 : (value < 0 ? -1 : 0);
    var held = guard['sign' + axis];
    if (held !== 0 && sign === -held && now - guard['time' + axis] <= guardTime && amount < guardTilt) return 0;
    if (amount >= engageTilt) {
      guard['sign' + axis] = sign;
      guard['time' + axis] = now;
    }
    return value;
  }

  function newLive() {
    return { guard: newGuard(), upTime: -100, downTime: -100, leftTime: -100, rightTime: -100, facing: 'left' };
  }

  // One frame of the left stick: the guard, then the dead zone, then where an attack would go and face.
  function stepLeft(live, values, engageTilt, rawX, rawY, now) {
    var x = rawX, y = rawY, ignoring = '';
    var guardTime = values['7-guard-time'];
    if (guardTime > 0) {
      x = guardAxis(rawX, live.guard, 'X', now, guardTime, values['7-guard-tilt'], engageTilt);
      if (x === 0 && rawX !== 0) ignoring = rawX > 0 ? 'right' : 'left';
      if (values['7-guard-up-and-down']) {
        y = guardAxis(rawY, live.guard, 'Y', now, guardTime, values['7-guard-tilt'], engageTilt);
        if (y === 0 && rawY !== 0) ignoring = (ignoring ? ignoring + ' and ' : '') + (rawY > 0 ? 'up' : 'down');
      }
    }

    var p = paramsFor(values, 'left');
    var bits = classAt(p, x, y);
    var after = deadZone(x, y, p.inner, p.outer, p.perAxis);

    if (bits & ATTACK_UP) live.upTime = now;
    if (bits & ATTACK_DOWN) live.downTime = now;
    if (bits & LEFT) live.leftTime = now;
    if (bits & RIGHT) live.rightTime = now;

    // Hornet turns the moment a side counts as held, and stays that way until the other side does.
    var turned = false;
    if (bits & RIGHT) {
      turned = live.facing !== 'right';
      live.facing = 'right';
    } else if (bits & LEFT) {
      turned = live.facing !== 'left';
      live.facing = 'left';
    }

    var attack = 'side', attackRemembered = false;
    if (bits & ATTACK_UP) attack = 'up';
    else if (bits & ATTACK_DOWN) attack = 'down';
    else if (values['5-direction-memory'] > 0) {
      var upKept = now - live.upTime <= values['5-direction-memory'];
      var downKept = now - live.downTime <= values['5-direction-memory'];
      if (upKept && (!downKept || live.upTime >= live.downTime)) attack = 'up';
      else if (downKept) attack = 'down';
      attackRemembered = attack !== 'side';
    }

    var facing = '', facingRemembered = false;
    if (bits & RIGHT) facing = 'right';
    else if (bits & LEFT) facing = 'left';
    else if (values['5-facing-memory'] > 0) {
      var leftKept = now - live.leftTime <= values['5-facing-memory'];
      var rightKept = now - live.rightTime <= values['5-facing-memory'];
      if (rightKept && (!leftKept || live.rightTime >= live.leftTime)) facing = 'right';
      else if (leftKept) facing = 'left';
      facingRemembered = facing !== '';
    }

    return {
      x: x, y: y, afterX: after.x, afterY: after.y, bits: bits,
      attack: attack, attackRemembered: attackRemembered,
      facing: facing, facingRemembered: facingRemembered, ignoring: ignoring,
      hornet: live.facing, turned: turned
    };
  }

  function allSettings(data) {
    var list = [];
    data.sections.forEach(function (section) {
      section.settings.forEach(function (setting) {
        list.push({ section: section.name, setting: setting });
      });
    });
    return list;
  }

  function defaults(data) {
    var values = {};
    allSettings(data).forEach(function (item) { values[item.setting.id] = item.setting.default; });
    return values;
  }

  // A preset is the game's values with a few changed. It never touches the General section.
  function presetValues(data, name) {
    var values = {};
    var preset = data.presets.filter(function (p) { return p.name === name; })[0];
    allSettings(data).forEach(function (item) {
      if (item.section === data.generalSection) return;
      var id = item.setting.id;
      values[id] = preset && Object.prototype.hasOwnProperty.call(preset.values, id) ? preset.values[id] : item.setting.default;
    });
    return values;
  }

  function sameValue(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.0005;
    return a === b;
  }

  function matchPreset(data, values) {
    for (var i = 0; i < data.presets.length; i++) {
      var wanted = presetValues(data, data.presets[i].name);
      var same = true;
      for (var id in wanted) {
        if (!sameValue(values[id], wanted[id])) { same = false; break; }
      }
      if (same) return data.presets[i].name;
    }
    return 'Custom';
  }

  function tidy(setting, value) {
    // A row the mod draws for itself. It never holds anything.
    if (setting.type === 'text') return setting.default;
    if (setting.type === 'bool') return value === true || value === 'true' || value === '1';
    if (setting.type === 'enum') return setting.values.indexOf(value) >= 0 ? value : setting.default;
    var number = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(number)) return setting.default;
    number = Math.min(setting.max, Math.max(setting.min, number));
    return Math.round(number * 10000) / 10000;
  }

  function show(setting, value) {
    if (setting.type === 'bool') return value ? 'true' : 'false';
    if (setting.type === 'enum' || setting.type === 'text') return String(value);
    return String(Math.round(value * 10000) / 10000);
  }

  // The settings file the way BepInEx writes it, so it can go straight over the one in BepInEx\config.
  function buildConfig(data, values) {
    var lines = [
      '## Settings file was created by plugin ' + data.pluginName + ' v' + data.pluginVersion,
      '## Plugin GUID: ' + data.pluginGuid,
      ''
    ];
    data.sections.forEach(function (section) {
      lines.push('[' + section.name + ']');
      section.settings.forEach(function (setting) {
        var value = setting.id === '1-preset' ? matchPreset(data, values) : values[setting.id];
        lines.push('');
        lines.push('## ' + setting.description);
        if (setting.type === 'bool') {
          lines.push('# Setting type: Boolean');
          lines.push('# Default value: ' + show(setting, setting.default));
        } else if (setting.type === 'text') {
          lines.push('# Setting type: String');
          lines.push('# Default value: ' + setting.default);
        } else if (setting.type === 'enum') {
          lines.push('# Setting type: ' + setting.enumType);
          lines.push('# Default value: ' + setting.default);
          lines.push('# Acceptable values: ' + setting.values.join(', '));
        } else {
          lines.push('# Setting type: Single');
          lines.push('# Default value: ' + show(setting, setting.default));
          lines.push('# Acceptable value range: From ' + show(setting, setting.min) + ' to ' + show(setting, setting.max));
        }
        lines.push(setting.key + ' = ' + show(setting, value));
      });
      lines.push('');
    });
    return lines.join('\r\n') + '\r\n';
  }

  // Only what differs from the game goes in a link, so a link stays short.
  function toHash(data, values) {
    var parts = [];
    allSettings(data).forEach(function (item) {
      var setting = item.setting;
      if (setting.id === '1-preset' || sameValue(values[setting.id], setting.default)) return;
      parts.push(setting.id + '=' + encodeURIComponent(show(setting, values[setting.id])));
    });
    return parts.join('&');
  }

  function fromHash(data, hash) {
    var values = defaults(data);
    String(hash || '').replace(/^#/, '').split('&').forEach(function (part) {
      var at = part.indexOf('=');
      if (at < 1) return;
      var id = part.slice(0, at);
      var found = allSettings(data).filter(function (item) { return item.setting.id === id; })[0];
      if (!found || id === '1-preset') return;
      var text;
      try { text = decodeURIComponent(part.slice(at + 1)); } catch (e) { return; }
      values[id] = tidy(found.setting, text);
    });
    return values;
  }

  var api = {
    LEFT: LEFT, RIGHT: RIGHT, UP: UP, DOWN: DOWN, IGNORED: IGNORED, ATTACK_UP: ATTACK_UP, ATTACK_DOWN: ATTACK_DOWN,
    deadZone: deadZone, paramsFor: paramsFor, classAt: classAt,
    newGuard: newGuard, guardAxis: guardAxis, newLive: newLive, stepLeft: stepLeft,
    allSettings: allSettings, defaults: defaults, presetValues: presetValues, matchPreset: matchPreset,
    tidy: tidy, show: show, buildConfig: buildConfig, toHash: toHash, fromHash: fromHash
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StickMath = api;
})(typeof window !== 'undefined' ? window : this);
