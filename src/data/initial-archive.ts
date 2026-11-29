import type { Archive, Group, Row } from '../lib/archive-data.ts';
let counter = 0;
const row = (text: string, min = '', enabled = true): Row => ({
  id: 'row-' + counter++,
  text,
  min,
  max: '',
  weight: '',
  enabled,
});
const group = (type: Group['type'], rows: Row[], min = ''): Group => ({
  id: 'group-' + counter++,
  type,
  rows,
  min,
  max: '',
  enabled: true,
});
export const initialArchive: Archive = {
  category: '碑牌',
  id: 'reference-forbidden-rites',
  title: '碑牌 · Forbidden Rites',
  league: 'PoE2 · Forbidden Rites',
  source:
    'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/H4sIAAAAAAAACp2U3W7bMAyF34XXxsBfkfKrDEHhJeomwE2C2N5aBH73IeuArY2z1bkV-eGcQ0o6wzB24zRAe4bDcayHPbQwlO106r70BebmV32A9vMZxpdjgRZ-lPr12wgNPNZ-LKfXWt1BC-X52NdtHT9dmAcl5WQSwjA3ix3iWcgMg2HeNPC966dyMfJU99Aazxfst2i33_1fkTGZITJlaGBXh0uEHbTjaSo3HKzzuNxhEUas4Vei7yO9Jlo0Tp6Cjena-Obvk8euH8rasZATMqKLfnQs7MwhJIjwPgP5rRDKlkwoMBZCrPUsycSzstlHPbvnnNQ0wR1qmswzOdE9cPZMoeR6B8ziRBji-O-hbQ_TfvHN1ac3O0ClMHFL14vDP4t7CzFTJs6qsgKS8IxEQqsg8STIJrEGopQQWWLhMt6EyEkjIsmqQUjKypTyGiVBMVVU00Xo6l-jed7MPwESjo0vdwUAAA',
  notes:
    '根据提供的截图整理。英文词条保留原文；截图中被截断的词条以 […] 标注，使用前请补全。灰色词条为未启用。此处仅保存条件，不执行市集搜索。',
  sections: [
    {
      name: 'TYPE FILTERS',
      rows: [
        row('Item Category', 'Any'),
        row('Item Rarity', 'Any'),
        row('Item Level'),
        row('Item Quality'),
      ],
    },
    {
      name: 'EQUIPMENT FILTERS',
      rows: [
        'Damage',
        'Attacks per Second',
        'Critical Chance',
        'Damage per Second',
        'Physical DPS',
        'Elemental DPS',
        'Reload Time',
        'Armour',
        'Evasion',
        'Energy Shield',
        'Runic Ward',
        'Block',
        'Spirit',
        'Augmentable Sockets',
      ].map((x) => row(x)),
    },
    {
      name: 'REQUIREMENTS',
      rows: ['Level', 'Strength', 'Dexterity', 'Intelligence'].map((x) => row(x)),
    },
    {
      name: 'ENDGAME FILTERS',
      rows: [
        'Waystone Tier',
        'Waystone Pack Size',
        'Monster Effectiveness',
        'Waystone IIR',
        'Monster Rarity',
        'Waystone Revives',
        'Waystone Drop Chance',
        'Waystone Gold',
        'Waystone Experience',
        'Ultimatum Trial Hint',
      ].map((x) => row(x)),
    },
    {
      name: 'MISCELLANEOUS',
      rows: [
        'Gem Level',
        'Gem Sockets',
        'Area Level',
        'Stack Size',
        'Identified',
        'Fractured',
        'Corrupted',
        'Sanctified',
        'Twice Corrupted',
        'Cultivated Vaal Unique',
        'Unrevealed',
        'Desecrated',
        'Crafted',
        'Foreseeing',
        'Mirrored',
        'Barya Sacred Water',
        'Unidentified Tier',
      ].map((x, i) => row(x, i > 3 && i < 15 ? 'Any' : '')),
    },
    {
      name: 'TRADE FILTERS',
      rows: [
        row('Seller Account'),
        row('Collapse Listings by Account', 'No'),
        row('Listed', 'Any Time'),
        row('Sale Type', 'Buyout or Fixed Price'),
        row('Gold Fee'),
        row('Buyout Price'),
      ],
    },
  ],
  groups: [
    group(
      'WEIGHTED SUM',
      [
        row('Map has #% increased Monster Rarity'),
        row('Map has #% increased number of Rare Monsters'),
      ],
      '52',
    ),
    group('AND', [
      row('Monsters have #% increased Effectiveness', '', false),
      row('Map has #% increased Monster Rarity'),
      row('Map has #% increased number of Rare Monsters'),
      row('Map has # additional Random Modifier', '2', false),
      row('#% increased Pack Size in Map', '', false),
    ]),
    group('AND', [
      row('#% increased Chance for Desecrated Currency from Abysses in Map', '', false),
      row('Abysses in Map have #% increased chance to lead to an Abyssal Depths', '17'),
      row('Abyss Pits in Map are twice as likely to have Rewards', '', false),
    ]),
    group('AND', [
      row(
        'Expeditions have +#% Surpassing chance to contain an additional Verisium […]',
        '',
        false,
      ),
      row('Expeditions have +#% Surpassing chance to duplicate Runic Monsters in M[…]'),
    ]),
    group('AND', [row('Delirium Monsters in Map have #% increased Pack Size')]),
    group('AND', [
      row('Revived Monsters from Ritual Altars in Map have #% increased chance to […]'),
    ]),
    {
      ...group('AND', [
        row(
          'If Map was not previously Irradiated, completing Map adds Irradiation inst[…]',
          '',
          false,
        ),
      ]),
      enabled: false,
    },
    group(
      'COUNT',
      [
        'Adds Irradiated to a Map',
        'Adds an Otherworldly Breach to a Map',
        'Adds a Mirror of Delirium to a Map',
        'Empowers the Map Boss of a Map',
        'Adds Ritual Altars to a Map',
        'Adds a Kalguuran Expedition to a Map',
        'Adds Abysses to a Map',
        'Adds Vaal Beacons to a Map',
      ].map((x) => row('Implicit: ' + x + ' # use remaining', '10')),
      '1',
    ),
  ],
};
