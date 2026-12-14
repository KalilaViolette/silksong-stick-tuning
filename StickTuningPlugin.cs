using System;
using System.Collections.Generic;
using System.Reflection;
using System.Reflection.Emit;
using BepInEx;
using BepInEx.Configuration;
using HarmonyLib;
using InControl;
using UnityEngine;

namespace SilksongStickTuning
{
    public enum DeadZoneShape
    {
        Round,
        PerAxis
    }

    public enum AttackRule
    {
        Game,
        Angle
    }

    public enum Preset
    {
        Custom,
        Vanilla,
        SnapbackGuardOnly,
        ForgivingVanilla,
        EasierDownAttacks,
        MostForgiving
    }

    [BepInPlugin(PluginGuid, PluginName, PluginVersion)]
    public class StickTuningPlugin : BaseUnityPlugin
    {
        public const string PluginGuid = "silksong.sticktuning";
        public const string PluginName = "Silksong Stick Tuning";
        public const string PluginVersion = "1.1.0";

        private const int DirectionSide = 0;
        private const int DirectionUp = 1;
        private const int DirectionDown = 2;

        private static StickTuningPlugin instance;

        private const string GeneralSection = "1. General";

        private ConfigEntry<bool> modEnabled;
        private ConfigEntry<Preset> preset;
        // Where the settings page lives. The buttons only ever use this address, never one read from a file.
        private const string SettingsPageAddress = "https://kalilaviolette.github.io/silksong-stick-tuning/";

        private ConfigEntry<string> settingsPage;
        private string pageResult = "";
        private float pageResultTime = -100f;
        private ConfigEntry<string> pasteSettings;
        private ConfigEntry<bool> showReadout;
        private ConfigEntry<bool> logDetails;

        // Every setting under the short name a link from the settings page gives it, and under its section and name
        // the way the settings file has it.
        private readonly Dictionary<string, ConfigEntryBase> settingsByLinkName = new Dictionary<string, ConfigEntryBase>();
        private readonly Dictionary<string, ConfigEntryBase> settingsByFileName = new Dictionary<string, ConfigEntryBase>();

        // Text taken from the clipboard waits here for the next Update, the same as a preset does.
        private string pastedText;
        private bool pasteWaiting;
        private string pasteResult = "";
        private float pasteResultTime = -100f;

        // Picking a preset or moving a setting happens while the settings window is being drawn. Changing other
        // settings in that same moment upsets the window, so both wait for the next Update.
        private bool presetWaiting;
        private bool labelWaiting;
        private bool reportedRanOut;
        private int lastQueueState = -1;

        // Every setting a preset sets, which is all of them outside General.
        private readonly List<ConfigEntryBase> tunedSettings = new List<ConfigEntryBase>();
        private readonly Dictionary<Preset, Dictionary<ConfigEntryBase, object>> presetValues = new Dictionary<Preset, Dictionary<ConfigEntryBase, object>>();
        private bool applyingPreset;

        private ConfigEntry<float> leftInner;
        private ConfigEntry<float> leftOuter;
        private ConfigEntry<DeadZoneShape> leftShape;
        private ConfigEntry<float> rightInner;
        private ConfigEntry<float> rightOuter;
        private ConfigEntry<DeadZoneShape> rightShape;

        private ConfigEntry<float> upThreshold;
        private ConfigEntry<float> downThreshold;
        private ConfigEntry<float> leftThreshold;
        private ConfigEntry<float> rightThreshold;
        private ConfigEntry<float> rightStickUpThreshold;
        private ConfigEntry<float> rightStickDownThreshold;
        private ConfigEntry<float> rightStickLeftThreshold;
        private ConfigEntry<float> rightStickRightThreshold;

        private ConfigEntry<AttackRule> attackRule;
        private ConfigEntry<float> downAttackAngle;
        private ConfigEntry<float> upAttackAngle;
        private ConfigEntry<float> attackMinimumTilt;
        private ConfigEntry<float> directionMemory;
        private ConfigEntry<float> facingMemory;

        private ConfigEntry<float> guardTime;
        private ConfigEntry<float> guardTilt;
        private ConfigEntry<bool> guardUpAndDown;

        private ConfigEntry<float> attackBuffer;
        private ConfigEntry<bool> attackWithoutHolding;
        private ConfigEntry<float> jumpBuffer;
        private ConfigEntry<float> doubleJumpBuffer;
        private ConfigEntry<float> dashBuffer;
        private ConfigEntry<float> toolBuffer;
        private ConfigEntry<float> harpoonBuffer;

        private Harmony harmony;
        private StickReadout readout;

        private static readonly DeadZoneFunc roundDeadZone = DeadZone.Circular;
        private static readonly DeadZoneFunc perAxisDeadZone = DeadZone.SeparateNotNormalized;

        // What each controller and each set of actions had before this mod touched it, so turning the mod off puts it back.
        private readonly Dictionary<InputDevice, DeviceValues> deviceValuesBefore = new Dictionary<InputDevice, DeviceValues>();
        private HeroActions actionsSeen;
        private float[] thresholdsBefore;
        private static int[] buffersBefore;

        private bool settingsChanged = true;
        private float nextApplyTime;

        // The stick as it was last read. Refreshed once a frame, and again by an attack if it comes first.
        private int sampledFrame = -1;
        private Vector2 stickRaw;
        private Vector2 stickAfterDeadZone;
        private bool stickIsRaw;
        private bool upHeldNow;
        private bool downHeldNow;
        private float upHeldTime = -100f;
        private float downHeldTime = -100f;
        private int attackDirection;
        private string deviceName = "";

        // When left and right were last held, for Facing Memory.
        private float leftHeldTime = -100f;
        private float rightHeldTime = -100f;

        // The snapback guard's memory for each controller, and what it last did, for the readout.
        private readonly Dictionary<InputDevice, GuardState> guardStates = new Dictionary<InputDevice, GuardState>();
        private InputDevice guardedDevice;
        private Vector2 guardedStick;
        private int guardedFrame = -1;
        private string guardIgnoring = "";

        // How far the stick has to be pushed on an axis before the guard treats that side as the one just held.
        private const float GuardEngageTilt = 0.4f;

        private sealed class GuardState
        {
            public int signX;
            public int signY;
            public float timeX = -100f;
            public float timeY = -100f;
        }

        private GUIStyle readoutStyle;

        private sealed class DeviceValues
        {
            public float[] leftLower = new float[4];
            public float[] leftUpper = new float[4];
            public float[] rightLower = new float[4];
            public float[] rightUpper = new float[4];
            public DeadZoneFunc leftShape;
            public DeadZoneFunc rightShape;
        }

        private void Awake()
        {
            instance = this;
            BindSettings();
            BuildPresets();
            ShowMatchingPreset();
            Config.SettingChanged += OnSettingChanged;

            harmony = new Harmony(PluginGuid);
            Patch(typeof(HeroController), "DoAttack", null, null, nameof(DoAttackTranspiler), "attack direction settings");
            Patch(typeof(HeroController), "FilterInput", nameof(FilterInputPrefix), null, null, "walking and looking thresholds");
            Patch(typeof(HeroController), "LookForQueueInput", nameof(LookForQueueInputPrefix), null, null, "button buffer settings");
            Patch(typeof(HeroController), "Attack", nameof(AttackPrefix), null, null, "Facing Memory setting");
            Patch(typeof(HeroController), "LookForInput", null, null, nameof(AttackHeldTranspiler), "Attack Without Holding setting");
            Patch(typeof(HeroController), "LookForQueueInput", null, null, nameof(AttackHeldTranspiler), "Attack Without Holding setting");
            Patch(typeof(HeroController), "DoAttack", nameof(DoAttackPrefix), null, null, "Attack Without Holding setting");
            Patch(typeof(HeroController), "CanAttackAction", null, null, nameof(CanAttackDownTranspiler), "attack direction settings");
            Patch(typeof(HeroController), "LookForQueueInput", nameof(QueueLogPrefix), nameof(QueueLogPostfix), null, "Log Details setting");
            Patch(typeof(InputDevice), "UpdateLeftStickWithValue", nameof(LeftStickPrefix), null, null, "snapback guard");

            readout = gameObject.AddComponent<StickReadout>();
            readout.owner = this;
            readout.enabled = modEnabled.Value && showReadout.Value;

            Logger.LogInfo("Stick settings are ready. Change them in the Configuration Manager or in BepInEx\\config\\" + PluginGuid + ".cfg.");
        }

        private void OnDestroy()
        {
            Config.SettingChanged -= OnSettingChanged;
            ApplyToGame(false);
            if (harmony != null)
                harmony.UnpatchSelf();
            if (instance == this)
                instance = null;
        }

        private void OnSettingChanged(object sender, SettingChangedEventArgs e)
        {
            settingsChanged = true;
            if (e.ChangedSetting == pasteSettings)
            {
                // An editor with a text box and no button puts the pasted text in the setting itself.
                if (!string.IsNullOrEmpty(pasteSettings.Value))
                {
                    pastedText = pasteSettings.Value;
                    pasteWaiting = true;
                }
                return;
            }
            if (applyingPreset)
                return;

            if (e.ChangedSetting == preset)
            {
                if (preset.Value != Preset.Custom)
                    presetWaiting = true;
            }
            else if (tunedSettings.Contains(e.ChangedSetting))
                labelWaiting = true;
        }

        // A preset is the game's values with a few changed. Anything not listed here stays the game's.
        private void BuildPresets()
        {
            presetValues[Preset.Vanilla] = new Dictionary<ConfigEntryBase, object>();

            presetValues[Preset.SnapbackGuardOnly] = new Dictionary<ConfigEntryBase, object>
            {
                { guardTime, 0.1f }
            };

            // The game's own rule and the shape of its zones, only easier to reach. Up comes down less than Down
            // because up attacks happen on the ground, and up also picks a tool and sets off an interact.
            presetValues[Preset.ForgivingVanilla] = new Dictionary<ConfigEntryBase, object>
            {
                { downThreshold, 0.3f },
                { upThreshold, 0.4f },
                { rightStickDownThreshold, 0.3f },
                { rightStickUpThreshold, 0.3f },
                { directionMemory, 0.15f },
                { facingMemory, 0.1f },
                { attackBuffer, 0.3f },
                { attackWithoutHolding, true },
                { jumpBuffer, 0.1f },
                { guardTime, 0.12f },
                { guardTilt, 0.85f }
            };

            presetValues[Preset.EasierDownAttacks] = new Dictionary<ConfigEntryBase, object>
            {
                { attackRule, AttackRule.Angle },
                { downAttackAngle, 70f },
                { attackMinimumTilt, 0.4f },
                { directionMemory, 0.1f },
                { attackBuffer, 0.24f },
                { guardTime, 0.1f }
            };

            presetValues[Preset.MostForgiving] = new Dictionary<ConfigEntryBase, object>
            {
                { attackRule, AttackRule.Angle },
                { downAttackAngle, 75f },
                { upAttackAngle, 65f },
                { attackMinimumTilt, 0.35f },
                { directionMemory, 0.15f },
                { facingMemory, 0.1f },
                { attackBuffer, 0.3f },
                { attackWithoutHolding, true },
                { jumpBuffer, 0.1f },
                { guardTime, 0.12f },
                { guardTilt, 0.85f }
            };
        }

        private object PresetValue(Preset which, ConfigEntryBase setting)
        {
            object value;
            return presetValues[which].TryGetValue(setting, out value) ? value : setting.DefaultValue;
        }

        private void ApplyPreset(Preset which)
        {
            if (!presetValues.ContainsKey(which))
                return;

            // One save at the end, not one for every setting.
            bool saveEach = Config.SaveOnConfigSet;
            applyingPreset = true;
            Config.SaveOnConfigSet = false;
            try
            {
                foreach (ConfigEntryBase setting in tunedSettings)
                {
                    object value = PresetValue(which, setting);
                    if (!SameValue(setting.BoxedValue, value))
                        setting.BoxedValue = value;
                }
            }
            finally
            {
                Config.SaveOnConfigSet = saveEach;
                applyingPreset = false;
            }
            Config.Save();
            settingsChanged = true;
        }

        // Keeps the Preset setting honest: it shows a preset's name only while every setting matches it.
        private void ShowMatchingPreset()
        {
            Preset match = Preset.Custom;
            foreach (KeyValuePair<Preset, Dictionary<ConfigEntryBase, object>> pair in presetValues)
            {
                bool same = true;
                foreach (ConfigEntryBase setting in tunedSettings)
                {
                    if (!SameValue(setting.BoxedValue, PresetValue(pair.Key, setting)))
                    {
                        same = false;
                        break;
                    }
                }
                if (same)
                {
                    match = pair.Key;
                    break;
                }
            }

            if (preset.Value == match)
                return;
            applyingPreset = true;
            try
            {
                preset.Value = match;
            }
            finally
            {
                applyingPreset = false;
            }
        }

        private static bool SameValue(object a, object b)
        {
            if (a is float && b is float)
                return Mathf.Abs((float)a - (float)b) < 0.0005f;
            return Equals(a, b);
        }

        private void BindSettings()
        {
            int order = 100;

            modEnabled = Bind(GeneralSection, "Enabled", true,
                "Turn the whole mod on or off. Off puts every value back to the game's own.", ref order);
            preset = Bind(GeneralSection, "Preset", Preset.Custom,
                "Sets every setting below in one go. Vanilla is the game's own values, so the mod changes nothing. SnapbackGuardOnly is the game with the snapback guard on. ForgivingVanilla keeps the game's rule and the shape of its zones, with Up and Down lowered on both sticks so they're easier to reach, and the same memory, buffers and guard as MostForgiving. EasierDownAttacks adds the Angle rule with a wider down zone, a lighter push, a short direction memory and a longer attack buffer. MostForgiving goes further on all of those and adds Facing Memory and a longer jump buffer. Change any setting by hand and this shows Custom.", ref order);
            settingsPage = Bind(GeneralSection, "Settings Page", SettingsPageAddress,
                "Opens the settings page in your browser, or copies its address. The page has every setting next to a picture of the stick that changes as you move them, and its Copy config button makes what Paste Settings reads. In an editor that shows a text box here and no buttons, the address is in the box.", ref order, DrawSettingsPage);
            pasteSettings = Bind(GeneralSection, "Paste Settings", "",
                "Press the button to take settings from the clipboard and apply them right away. It reads a whole config from the settings page's Copy config button, or a link from its Copy link button. Enabled, Show Stick Readout and Log Details are left as they are. In an editor that shows a text box here and no button, paste a link into the box.", ref order, DrawPasteSettings);
            showReadout = Bind(GeneralSection, "Show Stick Readout", false,
                "Shows what the game sees from the left stick in the corner of the screen: where it points, how far it's tilted, which directions count as held, and where an attack would go right now. Use it while tuning the other settings.", ref order);

            logDetails = Bind(GeneralSection, "Log Details", false,
                "Writes a line to the BepInEx log each time an attack press that came too early is kept, goes off or runs out, with the timing. Only for tracking down a problem.", ref order);

            leftInner = Bind("2. Left Stick Dead Zone", "Inner Dead Zone", 0.2f, 0f, 0.8f,
                "How far the stick has to move before the game notices it, as a part of full tilt. The game uses 0.2. Lower makes small pushes count, too low and a worn stick drifts.", ref order);
            leftOuter = Bind("2. Left Stick Dead Zone", "Outer Dead Zone", 0.9f, 0.2f, 1f,
                "The tilt that counts as pushed all the way. The game uses 0.9. Lower means you reach full strength with less tilt.", ref order);
            leftShape = Bind("2. Left Stick Dead Zone", "Shape", DeadZoneShape.Round,
                "Round is the game's. The direction you point is kept and only the amount of tilt is judged. PerAxis judges up and down apart from left and right, so a small sideways lean while pushing down is ignored and a small downward lean while pushing sideways is too.", ref order);

            rightInner = Bind("3. Right Stick Dead Zone", "Inner Dead Zone", 0.2f, 0f, 0.8f,
                "Same as the left stick's, for the right stick. The game uses 0.2.", ref order);
            rightOuter = Bind("3. Right Stick Dead Zone", "Outer Dead Zone", 0.9f, 0.2f, 1f,
                "Same as the left stick's, for the right stick. The game uses 0.9.", ref order);
            rightShape = Bind("3. Right Stick Dead Zone", "Shape", DeadZoneShape.Round,
                "Same as the left stick's, for the right stick. The game uses Round.", ref order);

            downThreshold = Bind("4. Direction Thresholds", "Down", 0.5f, 0.05f, 0.95f,
                "How strongly the stick has to point down, after the dead zone, before down counts as held. The game uses 0.5, which at full tilt is 30 degrees below level. 0.35 is about 20 degrees. This is used for down attacks, looking down, and anything else that asks for down.", ref order);
            upThreshold = Bind("4. Direction Thresholds", "Up", 0.5f, 0.05f, 0.95f,
                "The same for up. The game uses 0.5. Used for up attacks, looking up, and anything else that asks for up.", ref order);
            leftThreshold = Bind("4. Direction Thresholds", "Left", 0.3f, 0.05f, 0.95f,
                "The same for left. The game uses 0.3. This is what starts Hornet walking left.", ref order);
            rightThreshold = Bind("4. Direction Thresholds", "Right", 0.3f, 0.05f, 0.95f,
                "The same for right. The game uses 0.3.", ref order);
            rightStickDownThreshold = Bind("4. Direction Thresholds", "Right Stick Down", 0.5f, 0.05f, 0.95f,
                "Down on the right stick. The game uses 0.5.", ref order);
            rightStickUpThreshold = Bind("4. Direction Thresholds", "Right Stick Up", 0.5f, 0.05f, 0.95f,
                "Up on the right stick. The game uses 0.5.", ref order);
            rightStickLeftThreshold = Bind("4. Direction Thresholds", "Right Stick Left", 0.3f, 0.05f, 0.95f,
                "Left on the right stick. The game uses 0.3.", ref order);
            rightStickRightThreshold = Bind("4. Direction Thresholds", "Right Stick Right", 0.3f, 0.05f, 0.95f,
                "Right on the right stick. The game uses 0.3.", ref order);

            attackRule = Bind("5. Attack Direction", "Rule", AttackRule.Game,
                "How an attack picks up, down or sideways. Game uses the Up and Down thresholds above. Angle ignores them for attacks and goes by where the stick points, using the three settings below. The d-pad and keyboard work the same either way.", ref order);
            downAttackAngle = Bind("5. Attack Direction", "Down Attack Angle", 60f, 5f, 90f,
                "Angle rule only. How many degrees either side of straight down still gives a down attack. 60 matches the game at full tilt. 75 reaches almost to level.", ref order);
            upAttackAngle = Bind("5. Attack Direction", "Up Attack Angle", 60f, 5f, 90f,
                "Angle rule only. How many degrees either side of straight up still gives an up attack. 60 matches the game at full tilt.", ref order);
            attackMinimumTilt = Bind("5. Attack Direction", "Minimum Tilt", 0.55f, 0.05f, 1f,
                "Angle rule only. How far the stick has to be tilted, as a part of full tilt, before its direction counts for an attack. The game needs 0.55 straight down and more on a diagonal.", ref order);
            directionMemory = Bind("5. Attack Direction", "Direction Memory", 0f, 0f, 0.5f,
                "Seconds that up or down keeps counting for an attack after the stick has left it. The game reads the stick at the moment the swing starts, so a quick flick can be gone by then. 0 is the game's. 0.1 to 0.15 forgives a flick. Works with either rule.", ref order);
            facingMemory = Bind("5. Attack Direction", "Facing Memory", 0f, 0f, 0.5f,
                "Seconds that left or right keeps counting for which way an attack faces after the stick has left it. The game turns Hornet when the swing starts, and only if the stick is still over there. Some swings also block turning while they play, so a flick during one is lost. 0 is the game's.", ref order);

            attackBuffer = Bind("6. Button Buffers", "Attack", 0.16f, 0f, 0.5f,
                "Seconds the game holds on to an attack press that came too early. The game uses 0.16. You still have to be holding attack when it goes off.", ref order);
            attackWithoutHolding = Bind("6. Button Buffers", "Attack Without Holding", false,
                "The game only lets a held-on-to attack go off if attack is still held when the swing can start, so a quick tap during a swing is dropped however long the buffer is. On lets it go off anyway. One press gives one swing.", ref order);
            jumpBuffer = Bind("6. Button Buffers", "Jump", 0.04f, 0f, 0.5f,
                "Seconds the game holds on to a jump press that came just before landing. The game uses 0.04.", ref order);
            doubleJumpBuffer = Bind("6. Button Buffers", "Double Jump", 0.2f, 0f, 0.5f,
                "Seconds the game holds on to a double jump press that came too early. The game uses 0.2.", ref order);
            dashBuffer = Bind("6. Button Buffers", "Dash", 0.2f, 0f, 0.5f,
                "Seconds the game holds on to a dash press that came too early. The game uses 0.2.", ref order);
            toolBuffer = Bind("6. Button Buffers", "Tool Throw", 0.1f, 0f, 0.5f,
                "Seconds the game holds on to a tool press that came too early. The game uses 0.1.", ref order);
            harpoonBuffer = Bind("6. Button Buffers", "Clawline", 0.16f, 0f, 0.5f,
                "Seconds the game holds on to a Clawline press that came too early. The game uses 0.16.", ref order);

            guardTime = Bind("7. Snapback Guard", "Guard Time", 0f, 0f, 0.3f,
                "A stick that is let go springs back past the middle for a moment. The game has nothing against that, so one frame of it is enough to turn Hornet around or send an attack or a dash the wrong way. For this many seconds after the stick leaves a side, the opposite side is ignored unless it's pushed past Guard Tilt. 0 is off, which is the game's. 0.1 covers most sticks.", ref order);
            guardTilt = Bind("7. Snapback Guard", "Guard Tilt", 0.8f, 0.3f, 1f,
                "How far the stick has to be pushed the other way, as a part of full tilt, to count right away while the guard is up. A real turn goes all the way over and passes this at once. A spring back doesn't reach it. Lower it if turning feels late, raise it if Hornet still flips.", ref order);
            guardUpAndDown = Bind("7. Snapback Guard", "Guard Up And Down", true,
                "Does the same for up and down, so letting go of down doesn't read as a moment of up.", ref order);
        }

        private ConfigEntry<T> Bind<T>(string section, string key, T value, string description, ref int order, Action<ConfigEntryBase> drawer = null)
        {
            order--;
            var look = new ConfigurationManagerAttributes { Order = order };
            if (drawer != null)
            {
                look.CustomDrawer = drawer;
                look.HideDefaultButton = true;
            }
            ConfigEntry<T> entry = Config.Bind(section, key, value, new ConfigDescription(description, null, look));
            if (section != GeneralSection)
                tunedSettings.Add(entry);
            Remember(entry);
            return entry;
        }

        private ConfigEntry<float> Bind(string section, string key, float value, float lowest, float highest, string description, ref int order)
        {
            order--;
            ConfigEntry<float> entry = Config.Bind(section, key, value, new ConfigDescription(description, new AcceptableValueRange<float>(lowest, highest), new ConfigurationManagerAttributes { Order = order }));
            if (section != GeneralSection)
                tunedSettings.Add(entry);
            Remember(entry);
            return entry;
        }

        private void Remember(ConfigEntryBase entry)
        {
            settingsByFileName[entry.Definition.Section + "\n" + entry.Definition.Key] = entry;
            settingsByLinkName[LinkName(entry.Definition.Section, entry.Definition.Key)] = entry;
        }

        // "5. Attack Direction" and "Down Attack Angle" make "5-down-attack-angle", the same way the settings page does it.
        private static string LinkName(string section, string key)
        {
            int dot = section.IndexOf('.');
            var name = new System.Text.StringBuilder(dot > 0 ? section.Substring(0, dot) : section);
            name.Append('-');
            bool gap = false;
            bool started = false;
            foreach (char c in key.ToLowerInvariant())
            {
                if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9'))
                {
                    if (gap && started)
                        name.Append('-');
                    name.Append(c);
                    gap = false;
                    started = true;
                }
                else
                    gap = true;
            }
            return name.ToString();
        }

        // The Configuration Manager draws this in the Settings Page row. Unity opens the address in whatever browser
        // the computer uses, so nothing is started from here.
        private static void DrawSettingsPage(ConfigEntryBase entry)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null)
                return;

            if (GUILayout.Button("Open in browser", GUILayout.ExpandWidth(false)))
            {
                Application.OpenURL(SettingsPageAddress);
                plugin.pageResult = "Opened in your browser.";
                plugin.pageResultTime = Time.unscaledTime;
            }
            if (GUILayout.Button("Copy link", GUILayout.ExpandWidth(false)))
            {
                GUIUtility.systemCopyBuffer = SettingsPageAddress;
                plugin.pageResult = "Link copied.";
                plugin.pageResultTime = Time.unscaledTime;
            }

            bool recent = Time.unscaledTime - plugin.pageResultTime < 4f;
            GUILayout.Label(recent ? plugin.pageResult : "", GUILayout.ExpandWidth(true));
        }

        // The Configuration Manager draws this in the Paste Settings row. Its text boxes hold one line and a config
        // is a couple hundred, so the row is a button that reads the clipboard itself.
        private static void DrawPasteSettings(ConfigEntryBase entry)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null)
                return;

            if (GUILayout.Button("Paste from clipboard", GUILayout.ExpandWidth(false)))
            {
                plugin.pastedText = GUIUtility.systemCopyBuffer ?? "";
                plugin.pasteWaiting = true;
            }

            bool recent = Time.unscaledTime - plugin.pasteResultTime < 8f;
            GUILayout.Label(recent ? plugin.pasteResult : "", GUILayout.ExpandWidth(true));
        }

        // Takes what the settings page copies: a whole config, or a link that lists what differs from the game.
        // Nothing from the text goes in the log, since a clipboard can hold anything.
        private string ApplyPastedSettings(string text)
        {
            const string notSettings = "The clipboard doesn't hold Stick Tuning settings. Copy them from the settings page first.";
            if (string.IsNullOrEmpty(text) || text.Length > 100000)
                return notSettings;

            var wanted = new Dictionary<ConfigEntryBase, object>();
            int unreadable = 0;
            bool found = text.IndexOf('\n') >= 0 ? ReadPastedConfig(text, wanted, ref unreadable) : ReadPastedLink(text, wanted, ref unreadable);
            if (!found)
                return notSettings;

            // One save at the end, not one for every setting.
            int changed = 0;
            bool saveEach = Config.SaveOnConfigSet;
            applyingPreset = true;
            Config.SaveOnConfigSet = false;
            try
            {
                foreach (KeyValuePair<ConfigEntryBase, object> pair in wanted)
                {
                    object before = pair.Key.BoxedValue;
                    if (SameValue(before, pair.Value))
                        continue;
                    pair.Key.BoxedValue = pair.Value;
                    if (!SameValue(before, pair.Key.BoxedValue))
                        changed++;
                }
            }
            finally
            {
                Config.SaveOnConfigSet = saveEach;
                applyingPreset = false;
            }
            Config.Save();
            settingsChanged = true;
            ShowMatchingPreset();

            string result = changed == 0
                ? "The pasted settings are the ones already in use."
                : "Pasted settings applied. " + changed + (changed == 1 ? " setting changed." : " settings changed.");
            if (unreadable > 0)
                result += " " + unreadable + (unreadable == 1 ? " value couldn't be read and was left alone." : " values couldn't be read and were left alone.");
            return result;
        }

        // A whole settings file. Only the settings a preset would set are taken, so General stays as it is.
        private bool ReadPastedConfig(string text, Dictionary<ConfigEntryBase, object> wanted, ref int unreadable)
        {
            bool found = false;
            string section = "";
            foreach (string rawLine in text.Split('\n'))
            {
                string line = rawLine.Trim();
                if (line.Length == 0 || line[0] == '#')
                    continue;
                if (line[0] == '[' && line[line.Length - 1] == ']')
                {
                    section = line.Substring(1, line.Length - 2).Trim();
                    continue;
                }

                int equals = line.IndexOf('=');
                ConfigEntryBase setting;
                if (equals <= 0 || !settingsByFileName.TryGetValue(section + "\n" + line.Substring(0, equals).Trim(), out setting))
                    continue;

                found = true;
                if (!tunedSettings.Contains(setting))
                    continue;

                object value;
                if (ReadValue(setting, line.Substring(equals + 1).Trim(), out value))
                    wanted[setting] = value;
                else
                    unreadable++;
            }
            return found;
        }

        // A link from the settings page, or only the part of it after the #.
        private bool ReadPastedLink(string text, Dictionary<ConfigEntryBase, object> wanted, ref int unreadable)
        {
            text = text.Trim();
            int hash = text.LastIndexOf('#');
            if (hash >= 0)
                text = text.Substring(hash + 1);

            bool found = false;
            var listed = new Dictionary<ConfigEntryBase, object>();
            var leftAlone = new HashSet<ConfigEntryBase>();
            foreach (string part in text.Split('&'))
            {
                int equals = part.IndexOf('=');
                ConfigEntryBase setting;
                if (equals <= 0 || !settingsByLinkName.TryGetValue(part.Substring(0, equals).Trim(), out setting))
                    continue;

                found = true;
                if (!tunedSettings.Contains(setting))
                    continue;

                object value = null;
                bool readable;
                try
                {
                    readable = ReadValue(setting, Uri.UnescapeDataString(part.Substring(equals + 1)).Trim(), out value);
                }
                catch (Exception)
                {
                    readable = false;
                }

                if (readable)
                    listed[setting] = value;
                else
                {
                    leftAlone.Add(setting);
                    unreadable++;
                }
            }
            if (!found)
                return false;

            // A link only lists what differs from the game, so everything it doesn't list goes back to the game's value.
            foreach (ConfigEntryBase setting in tunedSettings)
            {
                if (leftAlone.Contains(setting))
                    continue;
                object value;
                wanted[setting] = listed.TryGetValue(setting, out value) ? value : setting.DefaultValue;
            }
            return true;
        }

        private static bool ReadValue(ConfigEntryBase setting, string written, out object value)
        {
            value = null;
            try
            {
                value = TomlTypeConverter.ConvertToValue(written, setting.SettingType);
            }
            catch (Exception)
            {
                return false;
            }

            if (value == null)
                return false;
            if (value is float && (float.IsNaN((float)value) || float.IsInfinity((float)value)))
                return false;
            if (setting.SettingType.IsEnum && !Enum.IsDefined(setting.SettingType, value))
                return false;
            return true;
        }

        private void Patch(Type type, string methodName, string prefixName, string postfixName, string transpilerName, string whatItIsFor)
        {
            try
            {
                MethodInfo target = AccessTools.Method(type, methodName);
                if (target == null)
                {
                    Logger.LogWarning("This game version has no " + type.Name + "." + methodName + ", so the " + whatItIsFor + " won't do anything.");
                    return;
                }

                HarmonyMethod prefix = prefixName == null ? null : new HarmonyMethod(typeof(StickTuningPlugin), prefixName);
                HarmonyMethod postfix = postfixName == null ? null : new HarmonyMethod(typeof(StickTuningPlugin), postfixName);
                HarmonyMethod transpiler = transpilerName == null ? null : new HarmonyMethod(typeof(StickTuningPlugin), transpilerName);
                harmony.Patch(target, prefix, postfix, transpiler);
            }
            catch (Exception e)
            {
                Logger.LogWarning("Couldn't hook " + type.Name + "." + methodName + ", so the " + whatItIsFor + " won't do anything. " + e.GetType().Name + ": " + e.Message);
            }
        }

        private void Update()
        {
            if (pasteWaiting)
            {
                pasteWaiting = false;
                presetWaiting = false;
                labelWaiting = false;
                pasteResult = ApplyPastedSettings(pastedText);
                pasteResultTime = Time.unscaledTime;
                pastedText = null;
                if (!string.IsNullOrEmpty(pasteSettings.Value))
                    pasteSettings.Value = "";
                Logger.LogInfo(pasteResult);
            }

            if (presetWaiting)
            {
                presetWaiting = false;
                labelWaiting = false;
                if (preset.Value != Preset.Custom)
                    ApplyPreset(preset.Value);
            }
            else if (labelWaiting)
            {
                labelWaiting = false;
                ShowMatchingPreset();
            }

            if (settingsChanged || Time.unscaledTime >= nextApplyTime)
            {
                settingsChanged = false;
                nextApplyTime = Time.unscaledTime + 1f;
                ApplyToGame(modEnabled.Value);
                bool wantReadout = modEnabled.Value && showReadout.Value;
                if (readout != null && readout.enabled != wantReadout)
                    readout.enabled = wantReadout;
            }

            if (modEnabled.Value)
                SampleStick();
        }

        // Dead zones live on each controller and thresholds on the game's set of actions. Both can be replaced
        // while the game runs (a controller plugged in, bindings reset), so this runs again every second.
        private void ApplyToGame(bool on)
        {
            if (InputManager.IsSetup && InputManager.Devices != null)
            {
                var devices = InputManager.Devices;
                for (int i = 0; i < devices.Count; i++)
                    ApplyDeadZones(devices[i], on);

                if (deviceValuesBefore.Count > devices.Count + 4)
                    deviceValuesBefore.Clear();
            }

            HeroActions actions = FindActions();
            if (actions != null)
                ApplyThresholds(actions, on);
        }

        private void ApplyDeadZones(InputDevice device, bool on)
        {
            if (device == null || device.LeftStick == null || device.RightStick == null)
                return;

            OneAxisInputControl[] left = { device.LeftStickLeft, device.LeftStickRight, device.LeftStickUp, device.LeftStickDown };
            OneAxisInputControl[] right = { device.RightStickLeft, device.RightStickRight, device.RightStickUp, device.RightStickDown };

            DeviceValues before;
            if (!deviceValuesBefore.TryGetValue(device, out before))
            {
                before = new DeviceValues();
                for (int i = 0; i < 4; i++)
                {
                    before.leftLower[i] = left[i].LowerDeadZone;
                    before.leftUpper[i] = left[i].UpperDeadZone;
                    before.rightLower[i] = right[i].LowerDeadZone;
                    before.rightUpper[i] = right[i].UpperDeadZone;
                }
                before.leftShape = device.LeftStick.DeadZoneFunc;
                before.rightShape = device.RightStick.DeadZoneFunc;
                deviceValuesBefore[device] = before;
            }

            float leftIn = leftInner.Value;
            float leftOut = Mathf.Max(leftOuter.Value, leftIn + 0.05f);
            float rightIn = rightInner.Value;
            float rightOut = Mathf.Max(rightOuter.Value, rightIn + 0.05f);

            for (int i = 0; i < 4; i++)
            {
                left[i].LowerDeadZone = on ? leftIn : before.leftLower[i];
                left[i].UpperDeadZone = on ? leftOut : before.leftUpper[i];
                right[i].LowerDeadZone = on ? rightIn : before.rightLower[i];
                right[i].UpperDeadZone = on ? rightOut : before.rightUpper[i];
            }

            device.LeftStick.DeadZoneFunc = on ? ShapeFor(leftShape.Value) : before.leftShape;
            device.RightStick.DeadZoneFunc = on ? ShapeFor(rightShape.Value) : before.rightShape;
        }

        private static DeadZoneFunc ShapeFor(DeadZoneShape shape)
        {
            return shape == DeadZoneShape.PerAxis ? perAxisDeadZone : roundDeadZone;
        }

        private void ApplyThresholds(HeroActions actions, bool on)
        {
            PlayerAction[] list = { actions.Up, actions.Down, actions.Left, actions.Right, actions.RsUp, actions.RsDown, actions.RsLeft, actions.RsRight };

            if (actionsSeen != actions || thresholdsBefore == null)
            {
                actionsSeen = actions;
                thresholdsBefore = new float[list.Length];
                for (int i = 0; i < list.Length; i++)
                    thresholdsBefore[i] = list[i] != null ? list[i].StateThreshold : 0f;
            }

            float[] wanted =
            {
                upThreshold.Value, downThreshold.Value, leftThreshold.Value, rightThreshold.Value,
                rightStickUpThreshold.Value, rightStickDownThreshold.Value, rightStickLeftThreshold.Value, rightStickRightThreshold.Value
            };

            for (int i = 0; i < list.Length; i++)
            {
                if (list[i] != null)
                    list[i].StateThreshold = on ? wanted[i] : thresholdsBefore[i];
            }
        }

        private static HeroActions FindActions()
        {
            GameManager manager = GameManager._instance;
            if (manager == null)
                return null;

            InputHandler handler = manager.inputHandler;
            if (handler == null)
                return null;

            return handler.inputActions;
        }

        // Reads the stick once a frame and works out where an attack would go.
        private void SampleStick()
        {
            if (sampledFrame == Time.frameCount)
                return;
            sampledFrame = Time.frameCount;

            HeroActions actions = FindActions();
            InputDevice device = InputManager.IsSetup ? InputManager.ActiveDevice : null;

            stickRaw = Vector2.zero;
            stickAfterDeadZone = Vector2.zero;
            stickIsRaw = false;
            deviceName = "";

            if (device != null && device.LeftStick != null)
            {
                deviceName = device.Name ?? "";
                stickAfterDeadZone = device.LeftStick.Vector;
                stickRaw = stickAfterDeadZone;

                // The untouched stick comes from Unity's own gamepad. Other kinds of controller only give the
                // value after the dead zone, which is close enough for the angle.
                NewUnityInputDevice unityDevice = device as NewUnityInputDevice;
                if (guardedDevice == device && Time.frameCount - guardedFrame <= 1)
                {
                    stickRaw = guardedStick;
                    stickIsRaw = true;
                }
                else if (unityDevice != null && unityDevice.UnityGamepad != null)
                {
                    stickRaw = unityDevice.UnityGamepad.leftStick.ReadUnprocessedValue();
                    stickIsRaw = true;
                }
            }

            upHeldNow = false;
            downHeldNow = false;
            if (actions != null)
            {
                if (attackRule.Value == AttackRule.Angle)
                {
                    float tilt = Mathf.Min(1f, stickRaw.magnitude);
                    bool tilted = tilt >= attackMinimumTilt.Value;
                    upHeldNow = (tilted && Vector2.Angle(Vector2.up, stickRaw) <= upAttackAngle.Value)
                        || HeldWithoutStick(actions.Up, device != null ? device.LeftStickUp : null);
                    downHeldNow = (tilted && Vector2.Angle(Vector2.down, stickRaw) <= downAttackAngle.Value)
                        || HeldWithoutStick(actions.Down, device != null ? device.LeftStickDown : null);
                }
                else
                {
                    upHeldNow = actions.Up.IsPressed;
                    downHeldNow = actions.Down.IsPressed;
                }
            }

            float now = Time.unscaledTime;
            if (upHeldNow)
                upHeldTime = now;
            if (downHeldNow)
                downHeldTime = now;

            // Up wins over down when both count, the same as the game.
            attackDirection = DirectionSide;
            if (upHeldNow)
                attackDirection = DirectionUp;
            else if (downHeldNow)
                attackDirection = DirectionDown;
            else if (directionMemory.Value > 0f)
            {
                bool upRemembered = now - upHeldTime <= directionMemory.Value;
                bool downRemembered = now - downHeldTime <= directionMemory.Value;
                if (upRemembered && (!downRemembered || upHeldTime >= downHeldTime))
                    attackDirection = DirectionUp;
                else if (downRemembered)
                    attackDirection = DirectionDown;
            }
        }

        // True when the direction is held by something other than the left stick: the d-pad, a key, a rebound button.
        private static bool HeldWithoutStick(PlayerAction action, OneAxisInputControl stickSide)
        {
            if (action == null || !action.IsPressed)
                return false;
            if (stickSide == null)
                return true;
            return stickSide.Value <= action.StateThreshold;
        }

        private bool UsesOwnAttackRule()
        {
            return modEnabled.Value && (attackRule.Value == AttackRule.Angle || directionMemory.Value > 0f);
        }

        // DoAttack asks "is up held" and then "is down held". These two answer in its place.
        public static bool UpHeldForAttack(OneAxisInputControl up)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null || !plugin.UsesOwnAttackRule())
                return up.IsPressed;

            plugin.SampleStick();
            return plugin.attackDirection == DirectionUp;
        }

        public static bool DownHeldForAttack(OneAxisInputControl down)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null || !plugin.UsesOwnAttackRule())
                return down.IsPressed;

            plugin.SampleStick();
            return plugin.attackDirection == DirectionDown;
        }

        private static IEnumerable<CodeInstruction> DoAttackTranspiler(IEnumerable<CodeInstruction> instructions)
        {
            MethodInfo isPressed = AccessTools.PropertyGetter(typeof(OneAxisInputControl), "IsPressed");
            MethodInfo upHeld = AccessTools.Method(typeof(StickTuningPlugin), nameof(UpHeldForAttack));
            MethodInfo downHeld = AccessTools.Method(typeof(StickTuningPlugin), nameof(DownHeldForAttack));

            var list = new List<CodeInstruction>(instructions);
            var found = new List<int>();
            for (int i = 0; i < list.Count; i++)
            {
                if (isPressed != null && list[i].Calls(isPressed))
                    found.Add(i);
            }

            // The game checks up first and down second. Anything else means the method changed, so it's left alone.
            if (found.Count != 2)
            {
                if (instance != null)
                    instance.Logger.LogWarning("HeroController.DoAttack doesn't look the way it did (" + found.Count + " direction checks, expected 2). The attack direction settings won't do anything. The thresholds still work.");
                return list;
            }

            list[found[0]].opcode = OpCodes.Call;
            list[found[0]].operand = upHeld;
            list[found[1]].opcode = OpCodes.Call;
            list[found[1]].operand = downHeld;
            return list;
        }

        // The game asks "is attack held" in two places for a held-on-to press: once to throw the press away when
        // the button is let go, and once to let the swing go off. This answers both.
        public static bool AttackHeldForBuffer(OneAxisInputControl attack)
        {
            StickTuningPlugin plugin = instance;
            if (plugin != null && plugin.modEnabled.Value && plugin.attackWithoutHolding.Value)
                return true;
            return attack.IsPressed;
        }

        private static IEnumerable<CodeInstruction> AttackHeldTranspiler(IEnumerable<CodeInstruction> instructions, MethodBase original)
        {
            MethodInfo isPressed = AccessTools.PropertyGetter(typeof(OneAxisInputControl), "IsPressed");
            FieldInfo attackAction = AccessTools.Field(typeof(HeroActions), "Attack");
            MethodInfo held = AccessTools.Method(typeof(StickTuningPlugin), nameof(AttackHeldForBuffer));

            var list = new List<CodeInstruction>(instructions);
            var found = new List<int>();
            for (int i = 0; i + 1 < list.Count; i++)
            {
                if (attackAction != null && isPressed != null && list[i].LoadsField(attackAction) && list[i + 1].Calls(isPressed))
                    found.Add(i + 1);
            }

            // One check in each of the two methods. Anything else means the method changed, so it's left alone.
            if (found.Count != 1)
            {
                if (instance != null)
                    instance.Logger.LogWarning("HeroController." + (original != null ? original.Name : "?") + " doesn't look the way it did (" + found.Count + " attack held checks, expected 1). Attack Without Holding won't do anything.");
                return list;
            }

            list[found[0]].opcode = OpCodes.Call;
            list[found[0]].operand = held;
            return list;
        }

        // With the button not held nothing else clears a press once its swing has gone off, so this does.
        // Without it one tap could give a second swing if the buffer is longer than the swing.
        private static void DoAttackPrefix(ref bool ___attackQueuing, int ___attackQueueSteps, int ___ATTACK_QUEUE_STEPS)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null || !plugin.modEnabled.Value)
                return;

            if (plugin.logDetails.Value && ___attackQueuing && ___attackQueueSteps <= ___ATTACK_QUEUE_STEPS)
            {
                HeroActions actions = FindActions();
                bool held = actions != null && actions.Attack.IsPressed;
                plugin.Logger.LogInfo("The kept attack went off " + (___attackQueueSteps * StepSeconds()).ToString("0.00") + " seconds after the press. Attack still held: " + (held ? "yes" : "no") + ".");
            }

            if (plugin.attackWithoutHolding.Value)
                ___attackQueuing = false;
        }

        // The game won't start any attack while down is held and a down attack isn't allowed yet (right after a
        // down spike). It asks the Down threshold, so this makes it ask the same thing the attack itself will.
        private static IEnumerable<CodeInstruction> CanAttackDownTranspiler(IEnumerable<CodeInstruction> instructions)
        {
            MethodInfo isPressed = AccessTools.PropertyGetter(typeof(OneAxisInputControl), "IsPressed");
            FieldInfo downAction = AccessTools.Field(typeof(HeroActions), "Down");
            MethodInfo downHeld = AccessTools.Method(typeof(StickTuningPlugin), nameof(DownHeldForAttack));

            var list = new List<CodeInstruction>(instructions);
            var found = new List<int>();
            for (int i = 0; i + 1 < list.Count; i++)
            {
                if (downAction != null && isPressed != null && list[i].LoadsField(downAction) && list[i + 1].Calls(isPressed))
                    found.Add(i + 1);
            }

            if (found.Count != 1)
            {
                if (instance != null)
                    instance.Logger.LogWarning("HeroController.CanAttackAction doesn't look the way it did (" + found.Count + " down checks, expected 1). Under the Angle rule a down attack right after a down spike may come out when the game would have waited.");
                return list;
            }

            list[found[0]].opcode = OpCodes.Call;
            list[found[0]].operand = downHeld;
            return list;
        }

        // For Log Details: what the kept attack press looked like before and after the game went through its buttons.
        private static void QueueLogPrefix(bool ___attackQueuing, int ___attackQueueSteps, int ___ATTACK_QUEUE_STEPS, out int __state)
        {
            __state = ___attackQueuing ? ___attackQueueSteps : -1;

            // Kept a moment ago and gone now means the game threw it away. Letting go of attack does that, and with
            // Attack Without Holding on the only thing left that does is the game clearing all of its held presses.
            StickTuningPlugin plugin = instance;
            if (plugin != null && plugin.modEnabled.Value && plugin.logDetails.Value
                && __state < 0 && plugin.lastQueueState >= 0 && plugin.lastQueueState <= ___ATTACK_QUEUE_STEPS)
                plugin.Logger.LogInfo("The kept attack was thrown away " + (plugin.lastQueueState * StepSeconds()).ToString("0.00") + " seconds after the press, "
                    + (plugin.attackWithoutHolding.Value ? "by the game clearing its held presses (a jump out of water or off a slide does that)." : "because attack was let go."));
        }

        private static void QueueLogPostfix(bool ___attackQueuing, int ___attackQueueSteps, int ___ATTACK_QUEUE_STEPS, int __state)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null || !plugin.modEnabled.Value || !plugin.logDetails.Value)
                return;

            int now = ___attackQueuing ? ___attackQueueSteps : -1;
            if (now >= 0 && (__state < 0 || now < __state))
            {
                plugin.reportedRanOut = false;
                plugin.Logger.LogInfo("Attack was pressed too early. Keeping it for up to " + (___ATTACK_QUEUE_STEPS * StepSeconds()).ToString("0.00") + " seconds.");
            }
            else if (now > ___ATTACK_QUEUE_STEPS && !plugin.reportedRanOut)
            {
                plugin.reportedRanOut = true;
                plugin.Logger.LogInfo("The kept attack ran out before a swing could start. No swing.");
            }

            plugin.lastQueueState = now;
        }

        private static float StepSeconds()
        {
            return Time.fixedDeltaTime > 0f ? Time.fixedDeltaTime : 0.02f;
        }

        // The game turns the stick into -1, 0 or 1 for walking and for looking with 0.3 and 0.5 written into the code.
        // This does the same with the thresholds from the settings.
        private static bool FilterInputPrefix(ref float ___move_input, ref float ___vertical_input)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null || !plugin.modEnabled.Value)
                return true;

            float move = ___move_input;
            if (move > plugin.rightThreshold.Value)
            {
                ___move_input = 1f;
                plugin.rightHeldTime = Time.unscaledTime;
            }
            else if (move < -plugin.leftThreshold.Value)
            {
                ___move_input = -1f;
                plugin.leftHeldTime = Time.unscaledTime;
            }
            else
                ___move_input = 0f;

            float vertical = ___vertical_input;
            if (vertical > plugin.upThreshold.Value)
                ___vertical_input = 1f;
            else if (vertical < -plugin.downThreshold.Value)
                ___vertical_input = -1f;
            else
                ___vertical_input = 0f;

            return false;
        }

        // The game faces Hornet toward the stick as a swing starts. With the stick back in the middle it leaves her as she is,
        // so this turns her toward the side that was held a moment ago.
        private static void AttackPrefix(HeroController __instance)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null || !plugin.modEnabled.Value || plugin.facingMemory.Value <= 0f)
                return;
            if (__instance == null || __instance.cState == null || __instance.move_input != 0f)
                return;
            if (__instance.cState.wallSliding || __instance.cState.wallScrambling)
                return;

            float now = Time.unscaledTime;
            bool leftRemembered = now - plugin.leftHeldTime <= plugin.facingMemory.Value;
            bool rightRemembered = now - plugin.rightHeldTime <= plugin.facingMemory.Value;
            if (rightRemembered && (!leftRemembered || plugin.rightHeldTime >= plugin.leftHeldTime))
            {
                if (!__instance.cState.facingRight)
                    __instance.FaceRight();
            }
            else if (leftRemembered)
            {
                if (__instance.cState.facingRight)
                    __instance.FaceLeft();
            }
        }

        // Runs on the stick's reading before the game does anything with it, so walking, facing, dashing and
        // attacks all get the guarded value.
        private static void LeftStickPrefix(InputDevice __instance, ref Vector2 value)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null)
                return;

            string ignoring = "";
            if (plugin.modEnabled.Value && plugin.guardTime.Value > 0f)
            {
                GuardState state;
                if (!plugin.guardStates.TryGetValue(__instance, out state))
                {
                    if (plugin.guardStates.Count > 8)
                        plugin.guardStates.Clear();
                    state = new GuardState();
                    plugin.guardStates[__instance] = state;
                }

                float now = Time.unscaledTime;
                float x = value.x;
                float y = value.y;
                if (plugin.GuardAxis(ref x, ref state.signX, ref state.timeX, now))
                    ignoring = value.x > 0f ? "right" : "left";
                if (plugin.guardUpAndDown.Value && plugin.GuardAxis(ref y, ref state.signY, ref state.timeY, now))
                    ignoring = (ignoring.Length > 0 ? ignoring + " and " : "") + (value.y > 0f ? "up" : "down");
                value = new Vector2(x, y);
            }

            if (InputManager.ActiveDevice == __instance)
            {
                plugin.guardedDevice = __instance;
                plugin.guardedStick = value;
                plugin.guardedFrame = Time.frameCount;
                plugin.guardIgnoring = ignoring;
            }
        }

        // One axis of the stick. Returns true when it threw the reading away.
        private bool GuardAxis(ref float value, ref int heldSign, ref float heldTime, float now)
        {
            float amount = Mathf.Abs(value);
            int sign = value > 0f ? 1 : (value < 0f ? -1 : 0);

            if (heldSign != 0 && sign == -heldSign && now - heldTime <= guardTime.Value && amount < guardTilt.Value)
            {
                value = 0f;
                return true;
            }

            if (amount >= GuardEngageTilt)
            {
                heldSign = sign;
                heldTime = now;
            }
            return false;
        }

        private static void LookForQueueInputPrefix(ref int ___ATTACK_QUEUE_STEPS, ref int ___JUMP_QUEUE_STEPS, ref int ___DOUBLE_JUMP_QUEUE_STEPS,
            ref int ___DASH_QUEUE_STEPS, ref int ___TOOLTHROW_QUEUE_STEPS, ref int ___HARPOON_QUEUE_STEPS)
        {
            StickTuningPlugin plugin = instance;
            if (plugin == null)
                return;

            if (buffersBefore == null)
                buffersBefore = new[] { ___ATTACK_QUEUE_STEPS, ___JUMP_QUEUE_STEPS, ___DOUBLE_JUMP_QUEUE_STEPS, ___DASH_QUEUE_STEPS, ___TOOLTHROW_QUEUE_STEPS, ___HARPOON_QUEUE_STEPS };

            bool on = plugin.modEnabled.Value;
            ___ATTACK_QUEUE_STEPS = on ? Steps(plugin.attackBuffer.Value) : buffersBefore[0];
            ___JUMP_QUEUE_STEPS = on ? Steps(plugin.jumpBuffer.Value) : buffersBefore[1];
            ___DOUBLE_JUMP_QUEUE_STEPS = on ? Steps(plugin.doubleJumpBuffer.Value) : buffersBefore[2];
            ___DASH_QUEUE_STEPS = on ? Steps(plugin.dashBuffer.Value) : buffersBefore[3];
            ___TOOLTHROW_QUEUE_STEPS = on ? Steps(plugin.toolBuffer.Value) : buffersBefore[4];
            ___HARPOON_QUEUE_STEPS = on ? Steps(plugin.harpoonBuffer.Value) : buffersBefore[5];
        }

        // The game counts these buffers in physics steps, 50 a second.
        private static int Steps(float seconds)
        {
            float step = Time.fixedDeltaTime > 0f ? Time.fixedDeltaTime : 0.02f;
            return Mathf.RoundToInt(seconds / step);
        }

        internal void DrawReadout()
        {
            if (Event.current == null || Event.current.type != EventType.Repaint)
                return;

            SampleStick();

            if (readoutStyle == null)
            {
                readoutStyle = new GUIStyle(GUI.skin.label);
                readoutStyle.fontSize = 18;
                readoutStyle.normal.textColor = Color.white;
                readoutStyle.wordWrap = false;
            }

            float tilt = Mathf.Min(1f, stickRaw.magnitude);
            string pointing = "centered";
            if (tilt >= 0.05f)
            {
                float offDown = Vector2.Angle(Vector2.down, stickRaw);
                pointing = offDown <= 90f
                    ? Mathf.RoundToInt(offDown) + " degrees off straight down"
                    : Mathf.RoundToInt(180f - offDown) + " degrees off straight up";
            }

            HeroActions actions = FindActions();
            string held = "";
            if (actions != null)
            {
                if (actions.Left.IsPressed) held += "Left ";
                if (actions.Right.IsPressed) held += "Right ";
                if (actions.Up.IsPressed) held += "Up ";
                if (actions.Down.IsPressed) held += "Down ";
            }
            if (held.Length == 0)
                held = "nothing";

            string attack = attackDirection == DirectionUp ? "Up" : attackDirection == DirectionDown ? "Down" : "Sideways";

            string text =
                "Stick Tuning" + (deviceName.Length > 0 ? "  (" + deviceName + ")" : "  (no controller)") + "\n" +
                (stickIsRaw ? "Stick: " : "Stick after dead zone: ") + "x " + stickRaw.x.ToString("+0.00;-0.00") + ", y " + stickRaw.y.ToString("+0.00;-0.00") + ", tilt " + Mathf.RoundToInt(tilt * 100f) + "%\n" +
                "Pointing: " + pointing + "\n" +
                "After dead zone: x " + stickAfterDeadZone.x.ToString("+0.00;-0.00") + ", y " + stickAfterDeadZone.y.ToString("+0.00;-0.00") + "\n" +
                "Held: " + held + "\n" +
                "Attack would go: " + attack + " (down attacks only happen in the air)\n" +
                "Snapback guard: " + (guardTime.Value <= 0f ? "off" : (guardIgnoring.Length > 0 && Time.frameCount - guardedFrame <= 1 ? "ignoring " + guardIgnoring : "watching"));

            Rect area = new Rect(20f, 20f, 620f, 174f);
            Color before = GUI.color;
            GUI.color = new Color(0f, 0f, 0f, 0.75f);
            GUI.DrawTexture(area, Texture2D.whiteTexture);
            GUI.color = before;
            GUI.Label(new Rect(area.x + 10f, area.y + 6f, area.width - 20f, area.height - 12f), text, readoutStyle);
        }
    }

    // On its own component so the game only does on-screen drawing work for this mod while the readout is on.
    public class StickReadout : MonoBehaviour
    {
        public StickTuningPlugin owner;

        private void OnGUI()
        {
            if (owner != null)
                owner.DrawReadout();
        }
    }

    // The Configuration Manager reads these by name: the order of the settings, and the button it draws in the
    // Paste Settings row. They only need to exist.
#pragma warning disable 0649
    internal sealed class ConfigurationManagerAttributes
    {
        public int? Order;
        public Action<ConfigEntryBase> CustomDrawer;
        public bool? HideDefaultButton;
    }
#pragma warning restore 0649
}
