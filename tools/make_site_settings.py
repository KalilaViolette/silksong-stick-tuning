"""Reads the settings out of StickTuningPlugin.cs and writes docs/settings.js for the settings page.

Run it again after changing a setting, a default, a description or a preset in the mod, so the page
and the mod can't disagree.

    python tools/make_site_settings.py
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, '..', 'StickTuningPlugin.cs')
OUTPUT = os.path.join(HERE, '..', 'docs', 'settings.js')

STRING = r'"(?:[^"\\]|\\.)*"'


def text_of(literal):
    return json.loads(literal)


def value_of(code):
    code = code.strip()
    if code in ('true', 'false'):
        return code == 'true'
    number = re.fullmatch(r'(-?\d+(?:\.\d+)?)f?', code)
    if number:
        value = float(number.group(1))
        return int(value) if value.is_integer() else value
    enum = re.fullmatch(r'([A-Za-z_]\w*)\.(\w+)', code)
    if enum:
        return enum.group(2)
    sys.exit("Don't know how to read the value " + code)


def main():
    with open(SOURCE, encoding='utf-8-sig') as f:
        src = f.read()

    def const(name):
        found = re.search(r'const string ' + name + r' = (' + STRING + r');', src)
        if not found:
            sys.exit('No ' + name + ' in the source')
        return text_of(found.group(1))

    general = const('GeneralSection')
    enums = {name: re.findall(r'\w+', body) for name, body in re.findall(r'public enum (\w+)\s*\{([^}]*)\}', src)}

    bind = re.compile(
        r'(\w+) = Bind\(\s*(GeneralSection|' + STRING + r')\s*,\s*(' + STRING + r')\s*,\s*([^,]+?)\s*,\s*'
        r'(?:(-?[\d.]+)f\s*,\s*(-?[\d.]+)f\s*,\s*)?(' + STRING + r')\s*,\s*ref order(?:\s*,\s*\w+)?\)')

    sections = []
    by_variable = {}
    for variable, section, key, default, lowest, highest, description in bind.findall(src):
        section = general if section == 'GeneralSection' else text_of(section)
        key = text_of(key)
        number = section.split('.')[0]
        setting = {
            'id': number + '-' + re.sub(r'[^a-z0-9]+', '-', key.lower()).strip('-'),
            'key': key,
            'description': text_of(description),
        }
        enum = re.fullmatch(r'([A-Za-z_]\w*)\.(\w+)', default.strip())
        if enum:
            setting.update(type='enum', enumType=enum.group(1), values=enums[enum.group(1)], default=enum.group(2))
        elif default.strip() in ('true', 'false'):
            setting.update(type='bool', default=default.strip() == 'true')
        elif default.strip().startswith('"') or re.fullmatch(r'[A-Za-z_]\w*', default.strip()):
            # A row the mod draws for itself, like the Paste Settings button. The page leaves it out and the config keeps
            # its line. The text is written in place or kept in a named constant.
            written = default.strip()
            setting.update(type='text', default=text_of(written) if written.startswith('"') else const(written))
        else:
            if not lowest:
                sys.exit(key + ' is a number with no range')
            low, high = float(lowest), float(highest)
            setting.update(type='float', default=value_of(default), min=value_of(lowest), max=value_of(highest),
                           step=1 if high > 1.5 else 0.01)
            if 'Angle' in key:
                setting['unit'] = 'degrees'
            elif re.search(r'\bseconds\b', setting['description'], re.I):
                setting['unit'] = 'seconds'
            else:
                setting['unit'] = ''
        if not sections or sections[-1]['name'] != section:
            sections.append({'name': section, 'settings': []})
        sections[-1]['settings'].append(setting)
        by_variable[variable] = setting

    written = len(re.findall(r'\w+ = Bind\(', src))
    if written != len(by_variable):
        sys.exit('The source binds ' + str(written) + ' settings and ' + str(len(by_variable)) + ' were read')

    presets = []
    block = re.compile(r'presetValues\[Preset\.(\w+)\]\s*=\s*new Dictionary<ConfigEntryBase, object>\s*(?:\(\))?\s*(\{.*?\})?\s*;', re.S)
    for name, body in block.findall(src):
        values = {}
        for variable, value in re.findall(r'\{\s*(\w+)\s*,\s*([^{}]+?)\s*\}', body or ''):
            if variable not in by_variable:
                sys.exit('Preset ' + name + ' sets ' + variable + ', which is not a setting')
            values[by_variable[variable]['id']] = value_of(value)
        presets.append({'name': name, 'values': values})

    wanted = [name for name in enums['Preset'] if name != 'Custom']
    if [p['name'] for p in presets] != wanted:
        sys.exit('Presets read: ' + ', '.join(p['name'] for p in presets) + '. Expected: ' + ', '.join(wanted))

    engage = re.search(r'const float GuardEngageTilt = ([\d.]+)f;', src)
    if not engage:
        sys.exit('No GuardEngageTilt in the source')

    data = {
        'pluginName': const('PluginName'),
        'pluginGuid': const('PluginGuid'),
        'pluginVersion': const('PluginVersion'),
        'generalSection': general,
        'guardEngageTilt': float(engage.group(1)),
        'sections': sections,
        'presets': presets,
    }

    with open(OUTPUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Made by tools/make_site_settings.py from StickTuningPlugin.cs. Change the mod and run that again.\n')
        f.write('window.STICK_TUNING_SETTINGS = ' + json.dumps(data, indent=2) + ';\n')

    print(str(len(by_variable)) + ' settings in ' + str(len(sections)) + ' sections, ' + str(len(presets)) + ' presets, version ' + data['pluginVersion'])


if __name__ == '__main__':
    main()
