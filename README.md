# Silksong Stick Tuning

Settings for how Silksong reads the left stick: the dead zones, how far counts as up, down, left and right, where an attack goes, how long an early button press is kept, and a guard for the stick springing back when it's let go. Every default is the game's own value, so nothing changes until a setting is moved or a preset is picked.

## What it's for

Down attacks on the stick. The game wants the stick more than 30 degrees below level at full tilt, 55% tilt straight down and about 70% on a diagonal. It also reads the stick when the swing starts, so a quick flick down can be gone by then. A light diagonal while running gives a side attack.

Hornet turning around when the stick is let go. The stick springs back past the middle for a moment, and one frame of the other side is enough for the game to turn her. A swing faces wherever the stick says on the frame it starts, and a dash does the same.

`images\` has a picture for each group of settings.

The settings page at https://kalilaviolette.github.io/silksong-stick-tuning/ has every setting next to a picture of the stick that changes as you move them. It copies a config to paste into the game.

## Presets

`Preset` sets everything below it in one go.

- `Vanilla`. The game's values, so the mod changes nothing.
- `SnapbackGuardOnly`. The game's values with the snapback guard on.
- `ForgivingVanilla`. The game's own rule and the shape of its zones, with Up and Down lowered on both sticks so they're easier to reach. The memory, buffers and guard are the same as MostForgiving.
- `EasierDownAttacks`. Attacks go by where the stick points, with a wider down zone, a lighter push, a short memory for a flick, a longer attack buffer, and the guard on.
- `MostForgiving`. Further on all of those, plus Facing Memory, Attack Without Holding and a longer jump buffer.

Change any setting by hand and it shows `Custom`.

## Settings

`BepInEx\config\silksong.sticktuning.cfg`

General

- `Enabled`. Off puts every value back to the game's.
- `Settings Page`. Buttons in the Configuration Manager that open the settings page in your browser or copy its address.
- `Paste Settings`. A button in the Configuration Manager that takes settings from the clipboard and applies them while the game runs. It reads a whole config or a link copied from the settings page, and leaves the three other General settings as they are.
- `Show Stick Readout`. Shows in the corner where the stick points, how far it's tilted, which directions count as held, where an attack would go, and what the guard is doing. For tuning the rest.
- `Log Details`. Writes a line to the BepInEx log each time an attack press that came too early is kept, goes off or runs out. Only for tracking down a problem.

Left Stick Dead Zone and Right Stick Dead Zone

- `Inner Dead Zone` (0.2 in the game). How far the stick moves before anything counts.
- `Outer Dead Zone` (0.9). The tilt that counts as pushed all the way.
- `Shape`. `Round` is the game's. `PerAxis` judges up and down apart from left and right.

Direction Thresholds

- `Up` and `Down` (0.5), `Left` and `Right` (0.3), and the same four for the right stick. How strongly the stick has to point that way, after the dead zone, before it counts. Lower makes the zone bigger. Left and Right are what start Hornet walking.

Attack Direction

- `Rule`. `Game` uses the Up and Down thresholds. `Angle` goes by where the stick points and leaves the thresholds for everything else.
- `Down Attack Angle` and `Up Attack Angle` (Angle rule). Degrees either side of straight down or up that still count. 60 matches the game at full tilt.
- `Minimum Tilt` (Angle rule). How far the stick has to be tilted before its direction counts.
- `Direction Memory`. Seconds that up or down keeps counting for an attack after the stick has left it.
- `Facing Memory`. The same for left and right, for which way an attack faces. Some swings block turning while they play, so a flick during one is lost without this.

Button Buffers

- `Attack` (0.16 seconds in the game), `Jump` (0.04), `Double Jump` (0.2), `Dash` (0.2), `Tool Throw` (0.1), `Clawline` (0.16). How long the game holds on to a press that came too early.
- `Attack Without Holding`. The game drops a held-on-to attack if the button isn't still down when the swing can start. On lets it go off anyway, one swing for one press.

Snapback Guard

- `Guard Time`. For this long after the stick leaves a side, the opposite side is ignored unless it's pushed past Guard Tilt. 0 is off.
- `Guard Tilt`. How far the other way counts right away. A real turn passes it at once.
- `Guard Up And Down`. The same for up and down.

Changed from an in-game settings menu they apply right away. Edited in the file they apply on the next launch.

## What stays the game's

- On the ground, down plus attack is a side attack.
- The d-pad and keyboard. Under the Angle rule they pick an attack's direction the same way they always did.
- No hotkeys.

## After a game update

Each part hooks one piece of the game by name. If a piece is gone or doesn't look the way it did, that part turns itself off and says so in the BepInEx log, and the rest keeps working.

## Build

`dotnet build -c Release`. The DLL comes out in `bin\Release\net472` and goes in `BepInEx\plugins\SilksongStickTuning`.

## Limits

- Left stick only for the attack rules and the guard. The right stick has dead zone and threshold settings and nothing else.
- Tried with a DualSense Edge through Steam Input. Other controllers, the d-pad and the keyboard haven't been tried yet.
- The Angle rule and the guard read the stick before the dead zone. That reading comes from the kind of controller the game uses on PC. On any other kind the Angle rule falls back to the stick after the dead zone, and the guard may not do anything.
