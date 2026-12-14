// Made by tools/make_site_settings.py from StickTuningPlugin.cs. Change the mod and run that again.
window.STICK_TUNING_SETTINGS = {
  "pluginName": "Silksong Stick Tuning",
  "pluginGuid": "silksong.sticktuning",
  "pluginVersion": "1.1.0",
  "generalSection": "1. General",
  "guardEngageTilt": 0.4,
  "sections": [
    {
      "name": "1. General",
      "settings": [
        {
          "id": "1-enabled",
          "key": "Enabled",
          "description": "Turn the whole mod on or off. Off puts every value back to the game's own.",
          "type": "bool",
          "default": true
        },
        {
          "id": "1-preset",
          "key": "Preset",
          "description": "Sets every setting below in one go. Vanilla is the game's own values, so the mod changes nothing. SnapbackGuardOnly is the game with the snapback guard on. ForgivingVanilla keeps the game's rule and the shape of its zones, with Up and Down lowered on both sticks so they're easier to reach, and the same memory, buffers and guard as MostForgiving. EasierDownAttacks adds the Angle rule with a wider down zone, a lighter push, a short direction memory and a longer attack buffer. MostForgiving goes further on all of those and adds Facing Memory and a longer jump buffer. Change any setting by hand and this shows Custom.",
          "type": "enum",
          "enumType": "Preset",
          "values": [
            "Custom",
            "Vanilla",
            "SnapbackGuardOnly",
            "ForgivingVanilla",
            "EasierDownAttacks",
            "MostForgiving"
          ],
          "default": "Custom"
        },
        {
          "id": "1-settings-page",
          "key": "Settings Page",
          "description": "Opens the settings page in your browser, or copies its address. The page has every setting next to a picture of the stick that changes as you move them, and its Copy config button makes what Paste Settings reads. In an editor that shows a text box here and no buttons, the address is in the box.",
          "type": "text",
          "default": "https://kalilaviolette.github.io/silksong-stick-tuning/"
        },
        {
          "id": "1-paste-settings",
          "key": "Paste Settings",
          "description": "Press the button to take settings from the clipboard and apply them right away. It reads a whole config from the settings page's Copy config button, or a link from its Copy link button. Enabled, Show Stick Readout and Log Details are left as they are. In an editor that shows a text box here and no button, paste a link into the box.",
          "type": "text",
          "default": ""
        },
        {
          "id": "1-show-stick-readout",
          "key": "Show Stick Readout",
          "description": "Shows what the game sees from the left stick in the corner of the screen: where it points, how far it's tilted, which directions count as held, and where an attack would go right now. Use it while tuning the other settings.",
          "type": "bool",
          "default": false
        },
        {
          "id": "1-log-details",
          "key": "Log Details",
          "description": "Writes a line to the BepInEx log each time an attack press that came too early is kept, goes off or runs out, with the timing. Only for tracking down a problem.",
          "type": "bool",
          "default": false
        }
      ]
    },
    {
      "name": "2. Left Stick Dead Zone",
      "settings": [
        {
          "id": "2-inner-dead-zone",
          "key": "Inner Dead Zone",
          "description": "How far the stick has to move before the game notices it, as a part of full tilt. The game uses 0.2. Lower makes small pushes count, too low and a worn stick drifts.",
          "type": "float",
          "default": 0.2,
          "min": 0,
          "max": 0.8,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "2-outer-dead-zone",
          "key": "Outer Dead Zone",
          "description": "The tilt that counts as pushed all the way. The game uses 0.9. Lower means you reach full strength with less tilt.",
          "type": "float",
          "default": 0.9,
          "min": 0.2,
          "max": 1,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "2-shape",
          "key": "Shape",
          "description": "Round is the game's. The direction you point is kept and only the amount of tilt is judged. PerAxis judges up and down apart from left and right, so a small sideways lean while pushing down is ignored and a small downward lean while pushing sideways is too.",
          "type": "enum",
          "enumType": "DeadZoneShape",
          "values": [
            "Round",
            "PerAxis"
          ],
          "default": "Round"
        }
      ]
    },
    {
      "name": "3. Right Stick Dead Zone",
      "settings": [
        {
          "id": "3-inner-dead-zone",
          "key": "Inner Dead Zone",
          "description": "Same as the left stick's, for the right stick. The game uses 0.2.",
          "type": "float",
          "default": 0.2,
          "min": 0,
          "max": 0.8,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "3-outer-dead-zone",
          "key": "Outer Dead Zone",
          "description": "Same as the left stick's, for the right stick. The game uses 0.9.",
          "type": "float",
          "default": 0.9,
          "min": 0.2,
          "max": 1,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "3-shape",
          "key": "Shape",
          "description": "Same as the left stick's, for the right stick. The game uses Round.",
          "type": "enum",
          "enumType": "DeadZoneShape",
          "values": [
            "Round",
            "PerAxis"
          ],
          "default": "Round"
        }
      ]
    },
    {
      "name": "4. Direction Thresholds",
      "settings": [
        {
          "id": "4-down",
          "key": "Down",
          "description": "How strongly the stick has to point down, after the dead zone, before down counts as held. The game uses 0.5, which at full tilt is 30 degrees below level. 0.35 is about 20 degrees. This is used for down attacks, looking down, and anything else that asks for down.",
          "type": "float",
          "default": 0.5,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "4-up",
          "key": "Up",
          "description": "The same for up. The game uses 0.5. Used for up attacks, looking up, and anything else that asks for up.",
          "type": "float",
          "default": 0.5,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "4-left",
          "key": "Left",
          "description": "The same for left. The game uses 0.3. This is what starts Hornet walking left.",
          "type": "float",
          "default": 0.3,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "4-right",
          "key": "Right",
          "description": "The same for right. The game uses 0.3.",
          "type": "float",
          "default": 0.3,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "4-right-stick-down",
          "key": "Right Stick Down",
          "description": "Down on the right stick. The game uses 0.5.",
          "type": "float",
          "default": 0.5,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "4-right-stick-up",
          "key": "Right Stick Up",
          "description": "Up on the right stick. The game uses 0.5.",
          "type": "float",
          "default": 0.5,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "4-right-stick-left",
          "key": "Right Stick Left",
          "description": "Left on the right stick. The game uses 0.3.",
          "type": "float",
          "default": 0.3,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "4-right-stick-right",
          "key": "Right Stick Right",
          "description": "Right on the right stick. The game uses 0.3.",
          "type": "float",
          "default": 0.3,
          "min": 0.05,
          "max": 0.95,
          "step": 0.01,
          "unit": ""
        }
      ]
    },
    {
      "name": "5. Attack Direction",
      "settings": [
        {
          "id": "5-rule",
          "key": "Rule",
          "description": "How an attack picks up, down or sideways. Game uses the Up and Down thresholds above. Angle ignores them for attacks and goes by where the stick points, using the three settings below. The d-pad and keyboard work the same either way.",
          "type": "enum",
          "enumType": "AttackRule",
          "values": [
            "Game",
            "Angle"
          ],
          "default": "Game"
        },
        {
          "id": "5-down-attack-angle",
          "key": "Down Attack Angle",
          "description": "Angle rule only. How many degrees either side of straight down still gives a down attack. 60 matches the game at full tilt. 75 reaches almost to level.",
          "type": "float",
          "default": 60,
          "min": 5,
          "max": 90,
          "step": 1,
          "unit": "degrees"
        },
        {
          "id": "5-up-attack-angle",
          "key": "Up Attack Angle",
          "description": "Angle rule only. How many degrees either side of straight up still gives an up attack. 60 matches the game at full tilt.",
          "type": "float",
          "default": 60,
          "min": 5,
          "max": 90,
          "step": 1,
          "unit": "degrees"
        },
        {
          "id": "5-minimum-tilt",
          "key": "Minimum Tilt",
          "description": "Angle rule only. How far the stick has to be tilted, as a part of full tilt, before its direction counts for an attack. The game needs 0.55 straight down and more on a diagonal.",
          "type": "float",
          "default": 0.55,
          "min": 0.05,
          "max": 1,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "5-direction-memory",
          "key": "Direction Memory",
          "description": "Seconds that up or down keeps counting for an attack after the stick has left it. The game reads the stick at the moment the swing starts, so a quick flick can be gone by then. 0 is the game's. 0.1 to 0.15 forgives a flick. Works with either rule.",
          "type": "float",
          "default": 0,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        },
        {
          "id": "5-facing-memory",
          "key": "Facing Memory",
          "description": "Seconds that left or right keeps counting for which way an attack faces after the stick has left it. The game turns Hornet when the swing starts, and only if the stick is still over there. Some swings also block turning while they play, so a flick during one is lost. 0 is the game's.",
          "type": "float",
          "default": 0,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        }
      ]
    },
    {
      "name": "6. Button Buffers",
      "settings": [
        {
          "id": "6-attack",
          "key": "Attack",
          "description": "Seconds the game holds on to an attack press that came too early. The game uses 0.16. You still have to be holding attack when it goes off.",
          "type": "float",
          "default": 0.16,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        },
        {
          "id": "6-attack-without-holding",
          "key": "Attack Without Holding",
          "description": "The game only lets a held-on-to attack go off if attack is still held when the swing can start, so a quick tap during a swing is dropped however long the buffer is. On lets it go off anyway. One press gives one swing.",
          "type": "bool",
          "default": false
        },
        {
          "id": "6-jump",
          "key": "Jump",
          "description": "Seconds the game holds on to a jump press that came just before landing. The game uses 0.04.",
          "type": "float",
          "default": 0.04,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        },
        {
          "id": "6-double-jump",
          "key": "Double Jump",
          "description": "Seconds the game holds on to a double jump press that came too early. The game uses 0.2.",
          "type": "float",
          "default": 0.2,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        },
        {
          "id": "6-dash",
          "key": "Dash",
          "description": "Seconds the game holds on to a dash press that came too early. The game uses 0.2.",
          "type": "float",
          "default": 0.2,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        },
        {
          "id": "6-tool-throw",
          "key": "Tool Throw",
          "description": "Seconds the game holds on to a tool press that came too early. The game uses 0.1.",
          "type": "float",
          "default": 0.1,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        },
        {
          "id": "6-clawline",
          "key": "Clawline",
          "description": "Seconds the game holds on to a Clawline press that came too early. The game uses 0.16.",
          "type": "float",
          "default": 0.16,
          "min": 0,
          "max": 0.5,
          "step": 0.01,
          "unit": "seconds"
        }
      ]
    },
    {
      "name": "7. Snapback Guard",
      "settings": [
        {
          "id": "7-guard-time",
          "key": "Guard Time",
          "description": "A stick that is let go springs back past the middle for a moment. The game has nothing against that, so one frame of it is enough to turn Hornet around or send an attack or a dash the wrong way. For this many seconds after the stick leaves a side, the opposite side is ignored unless it's pushed past Guard Tilt. 0 is off, which is the game's. 0.1 covers most sticks.",
          "type": "float",
          "default": 0,
          "min": 0,
          "max": 0.3,
          "step": 0.01,
          "unit": "seconds"
        },
        {
          "id": "7-guard-tilt",
          "key": "Guard Tilt",
          "description": "How far the stick has to be pushed the other way, as a part of full tilt, to count right away while the guard is up. A real turn goes all the way over and passes this at once. A spring back doesn't reach it. Lower it if turning feels late, raise it if Hornet still flips.",
          "type": "float",
          "default": 0.8,
          "min": 0.3,
          "max": 1,
          "step": 0.01,
          "unit": ""
        },
        {
          "id": "7-guard-up-and-down",
          "key": "Guard Up And Down",
          "description": "Does the same for up and down, so letting go of down doesn't read as a moment of up.",
          "type": "bool",
          "default": true
        }
      ]
    }
  ],
  "presets": [
    {
      "name": "Vanilla",
      "values": {}
    },
    {
      "name": "SnapbackGuardOnly",
      "values": {
        "7-guard-time": 0.1
      }
    },
    {
      "name": "ForgivingVanilla",
      "values": {
        "4-down": 0.3,
        "4-up": 0.4,
        "4-right-stick-down": 0.3,
        "4-right-stick-up": 0.3,
        "5-direction-memory": 0.15,
        "5-facing-memory": 0.1,
        "6-attack": 0.3,
        "6-attack-without-holding": true,
        "6-jump": 0.1,
        "7-guard-time": 0.12,
        "7-guard-tilt": 0.85
      }
    },
    {
      "name": "EasierDownAttacks",
      "values": {
        "5-rule": "Angle",
        "5-down-attack-angle": 70,
        "5-minimum-tilt": 0.4,
        "5-direction-memory": 0.1,
        "6-attack": 0.24,
        "7-guard-time": 0.1
      }
    },
    {
      "name": "MostForgiving",
      "values": {
        "5-rule": "Angle",
        "5-down-attack-angle": 75,
        "5-up-attack-angle": 65,
        "5-minimum-tilt": 0.35,
        "5-direction-memory": 0.15,
        "5-facing-memory": 0.1,
        "6-attack": 0.3,
        "6-attack-without-holding": true,
        "6-jump": 0.1,
        "7-guard-time": 0.12,
        "7-guard-tilt": 0.85
      }
    }
  ]
};
