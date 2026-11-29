// Official /api/trade2/data/filters snapshot, 2026-09-17.
export type FilterDefinition = {
  id: string;
  text: string;
  group: string;
  fullSpan?: boolean;
  halfSpan?: boolean;
  minMax?: boolean;
  tip?: string;
  input?: { placeholder: string };
  option?: { options: { id: string | null; text: string }[] };
};
export const filterDefinitions: FilterDefinition[] = [
  {
    id: 'status',
    option: {
      options: [
        {
          id: 'available',
          text: 'Instant Buyout and In Person',
        },
        {
          id: 'securable',
          text: 'Instant Buyout',
        },
        {
          id: 'onlineleague',
          text: 'In Person (Online in League)',
        },
        {
          id: 'online',
          text: 'In Person (Online)',
        },
        {
          id: 'any',
          text: 'Any',
        },
      ],
    },
    group: 'status_filters',
    text: 'Seller Status',
  },
  {
    id: 'category',
    text: 'Item Category',
    fullSpan: true,
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'weapon',
          text: 'Any Weapon',
        },
        {
          id: 'weapon.onemelee',
          text: 'Any One-Handed Melee Weapon',
        },
        {
          id: 'weapon.unarmed',
          text: 'Unarmed',
        },
        {
          id: 'weapon.claw',
          text: 'Claw',
        },
        {
          id: 'weapon.dagger',
          text: 'Dagger',
        },
        {
          id: 'weapon.onesword',
          text: 'One-Handed Sword',
        },
        {
          id: 'weapon.oneaxe',
          text: 'One-Handed Axe',
        },
        {
          id: 'weapon.onemace',
          text: 'One-Handed Mace',
        },
        {
          id: 'weapon.spear',
          text: 'Spear',
        },
        {
          id: 'weapon.flail',
          text: 'Flail',
        },
        {
          id: 'weapon.twomelee',
          text: 'Any Two-Handed Melee Weapon',
        },
        {
          id: 'weapon.twosword',
          text: 'Two-Handed Sword',
        },
        {
          id: 'weapon.twoaxe',
          text: 'Two-Handed Axe',
        },
        {
          id: 'weapon.twomace',
          text: 'Two-Handed Mace',
        },
        {
          id: 'weapon.warstaff',
          text: 'Quarterstaff',
        },
        {
          id: 'weapon.talisman',
          text: 'Talisman',
        },
        {
          id: 'weapon.ranged',
          text: 'Any Ranged Weapon',
        },
        {
          id: 'weapon.bow',
          text: 'Bow',
        },
        {
          id: 'weapon.crossbow',
          text: 'Crossbow',
        },
        {
          id: 'weapon.caster',
          text: 'Any Caster Weapon',
        },
        {
          id: 'weapon.wand',
          text: 'Wand',
        },
        {
          id: 'weapon.sceptre',
          text: 'Sceptre',
        },
        {
          id: 'weapon.staff',
          text: 'Staff',
        },
        {
          id: 'weapon.rod',
          text: 'Fishing Rod',
        },
        {
          id: 'armour',
          text: 'Any Armour',
        },
        {
          id: 'armour.helmet',
          text: 'Helmet',
        },
        {
          id: 'armour.chest',
          text: 'Body Armour',
        },
        {
          id: 'armour.gloves',
          text: 'Gloves',
        },
        {
          id: 'armour.boots',
          text: 'Boots',
        },
        {
          id: 'armour.quiver',
          text: 'Quiver',
        },
        {
          id: 'armour.shield',
          text: 'Shield',
        },
        {
          id: 'armour.focus',
          text: 'Focus',
        },
        {
          id: 'armour.buckler',
          text: 'Buckler',
        },
        {
          id: 'accessory',
          text: 'Any Accessory',
        },
        {
          id: 'accessory.amulet',
          text: 'Amulet',
        },
        {
          id: 'accessory.belt',
          text: 'Belt',
        },
        {
          id: 'accessory.ring',
          text: 'Ring',
        },
        {
          id: 'gem',
          text: 'Any Gem',
        },
        {
          id: 'gem.activegem',
          text: 'Skill Gem',
        },
        {
          id: 'gem.supportgem',
          text: 'Support Gem',
        },
        {
          id: 'gem.metagem',
          text: 'Meta Gem',
        },
        {
          id: 'jewel',
          text: 'Any Jewel',
        },
        {
          id: 'flask',
          text: 'Any Flask',
        },
        {
          id: 'flask.life',
          text: 'Life Flask',
        },
        {
          id: 'flask.mana',
          text: 'Mana Flask',
        },
        {
          id: 'flask.charm',
          text: 'Charm',
        },
        {
          id: 'map',
          text: 'Any Endgame Item',
        },
        {
          id: 'map.waystone',
          text: 'Waystone',
        },
        {
          id: 'map.fragment',
          text: 'Map Fragment',
        },
        {
          id: 'map.logbook',
          text: 'Logbook',
        },
        {
          id: 'map.breachstone',
          text: 'Breachstone',
        },
        {
          id: 'map.barya',
          text: 'Barya',
        },
        {
          id: 'map.bosskey',
          text: 'Pinnacle Key',
        },
        {
          id: 'map.ultimatum',
          text: 'Ultimatum Key',
        },
        {
          id: 'map.tablet',
          text: 'Tablet',
        },
        {
          id: 'card',
          text: 'Divination Card',
        },
        {
          id: 'sanctum.relic',
          text: 'Relic',
        },
        {
          id: 'currency',
          text: 'Any Currency',
        },
        {
          id: 'currency.omen',
          text: 'Omen',
        },
        {
          id: 'currency.socketable',
          text: 'Any Augment',
        },
        {
          id: 'currency.rune',
          text: 'Rune',
        },
        {
          id: 'currency.soulcore',
          text: 'Soul Core',
        },
        {
          id: 'currency.idol',
          text: 'Idol',
        },
      ],
    },
    group: 'type_filters',
  },
  {
    id: 'rarity',
    text: 'Item Rarity',
    fullSpan: true,
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'normal',
          text: 'Normal',
        },
        {
          id: 'magic',
          text: 'Magic',
        },
        {
          id: 'rare',
          text: 'Rare',
        },
        {
          id: 'unique',
          text: 'Unique',
        },
        {
          id: 'uniquefoil',
          text: 'Unique (Foil)',
        },
        {
          id: 'nonunique',
          text: 'Any Non-Unique',
        },
      ],
    },
    group: 'type_filters',
  },
  {
    id: 'ilvl',
    text: 'Item Level',
    minMax: true,
    group: 'type_filters',
  },
  {
    id: 'quality',
    text: 'Item Quality',
    minMax: true,
    group: 'type_filters',
  },
  {
    id: 'damage',
    text: 'Damage',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'aps',
    text: 'Attacks per Second',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'crit',
    text: 'Critical Chance',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'dps',
    text: 'Damage per Second',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'pdps',
    text: 'Physical DPS',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'edps',
    text: 'Elemental DPS',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'reload_time',
    text: 'Reload Time',
    minMax: true,
    halfSpan: true,
    group: 'equipment_filters',
  },
  {
    id: 'ar',
    text: 'Armour',
    tip: 'Includes base value, local modifiers, and maximum quality',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'ev',
    text: 'Evasion',
    tip: 'Includes base value, local modifiers, and maximum quality',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'es',
    text: 'Energy Shield',
    tip: 'Includes base value, local modifiers, and maximum quality',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'ward',
    text: 'Runic Ward',
    tip: 'Includes base value, local modifiers, and maximum quality',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'block',
    text: 'Block',
    tip: 'Includes base value and local modifiers',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'spirit',
    text: 'Spirit',
    tip: 'Includes base value, local modifiers, and maximum quality',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'rune_sockets',
    text: 'Augmentable Sockets',
    minMax: true,
    group: 'equipment_filters',
  },
  {
    id: 'lvl',
    text: 'Level',
    minMax: true,
    group: 'req_filters',
  },
  {
    id: 'str',
    text: 'Strength',
    minMax: true,
    group: 'req_filters',
  },
  {
    id: 'dex',
    text: 'Dexterity',
    minMax: true,
    group: 'req_filters',
  },
  {
    id: 'int',
    text: 'Intelligence',
    minMax: true,
    group: 'req_filters',
  },
  {
    id: 'map_tier',
    text: 'Waystone Tier',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_packsize',
    text: 'Waystone Packsize',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_magic_monsters',
    text: 'Monster Effectiveness',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_iir',
    text: 'Waystone IIR',
    tip: 'Increased Item Rarity',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_rare_monsters',
    text: 'Monster Rarity',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_revives',
    text: 'Waystone Revives',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_bonus',
    text: 'Waystone Drop Chance',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_gold',
    text: 'Waystone Gold',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'map_experience',
    text: 'Waystone Experience',
    minMax: true,
    group: 'map_filters',
  },
  {
    id: 'ultimatum_hint',
    text: 'Ultimatum Trial Hint',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'Victorious',
          text: 'Victorious',
        },
        {
          id: 'Cowardly',
          text: 'Cowardly',
        },
        {
          id: 'Deadly',
          text: 'Deadly',
        },
      ],
    },
    group: 'map_filters',
  },
  {
    id: 'gem_level',
    text: 'Gem Level',
    minMax: true,
    group: 'misc_filters',
  },
  {
    id: 'gem_sockets',
    text: 'Gem Sockets',
    minMax: true,
    group: 'misc_filters',
  },
  {
    id: 'area_level',
    text: 'Area Level',
    minMax: true,
    group: 'misc_filters',
  },
  {
    id: 'stack_size',
    text: 'Stack Size',
    minMax: true,
    group: 'misc_filters',
  },
  {
    id: 'identified',
    text: 'Identified',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'fractured_item',
    text: 'Fractured',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'corrupted',
    text: 'Corrupted',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'sanctified',
    text: 'Sanctified',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'twice_corrupted',
    text: 'Twice Corrupted',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'mutated',
    text: 'Cultivated Vaal Unique',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'veiled',
    text: 'Unrevealed',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'desecrated',
    text: 'Desecrated',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'crafted',
    text: 'Crafted',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'foreseeing',
    text: 'Foreseeing',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'mirrored',
    text: 'Mirrored',
    option: {
      options: [
        {
          id: null,
          text: 'Any',
        },
        {
          id: 'true',
          text: 'Yes',
        },
        {
          id: 'false',
          text: 'No',
        },
      ],
    },
    group: 'misc_filters',
  },
  {
    id: 'sanctum_gold',
    text: 'Barya Sacred Water',
    minMax: true,
    group: 'misc_filters',
  },
  {
    id: 'unidentified_tier',
    text: 'Unidentified Tier',
    minMax: true,
    group: 'misc_filters',
  },
  {
    id: 'account',
    text: 'Seller Account',
    fullSpan: true,
    input: {
      placeholder: 'Enter account name...',
    },
    group: 'trade_filters',
  },
  {
    id: 'collapse',
    text: 'Collapse Listings by Account',
    fullSpan: true,
    option: {
      options: [
        {
          id: null,
          text: 'No',
        },
        {
          id: 'true',
          text: 'Yes',
        },
      ],
    },
    group: 'trade_filters',
  },
  {
    id: 'indexed',
    text: 'Listed',
    fullSpan: true,
    option: {
      options: [
        {
          id: null,
          text: 'Any Time',
        },
        {
          id: '1hour',
          text: 'Up to an Hour Ago',
        },
        {
          id: '3hours',
          text: 'Up to 3 Hours Ago',
        },
        {
          id: '12hours',
          text: 'Up to 12 Hours Ago',
        },
        {
          id: '1day',
          text: 'Up to a Day Ago',
        },
        {
          id: '3days',
          text: 'Up to 3 Days Ago',
        },
        {
          id: '1week',
          text: 'Up to a Week Ago',
        },
        {
          id: '2weeks',
          text: 'Up to 2 Weeks Ago',
        },
        {
          id: '1month',
          text: 'Up to 1 Month Ago',
        },
        {
          id: '2months',
          text: 'Up to 2 Months Ago',
        },
      ],
    },
    group: 'trade_filters',
  },
  {
    id: 'sale_type',
    text: 'Sale Type',
    fullSpan: true,
    option: {
      options: [
        {
          id: 'any',
          text: 'Any',
        },
        {
          id: null,
          text: 'Buyout or Fixed Price',
        },
        {
          id: 'priced_with_info',
          text: 'Price with Note',
        },
        {
          id: 'unpriced',
          text: 'No Listed Price',
        },
      ],
    },
    group: 'trade_filters',
  },
  {
    id: 'fee',
    text: 'Gold Fee',
    fullSpan: true,
    minMax: true,
    group: 'trade_filters',
  },
  {
    id: 'price',
    text: 'Buyout Price',
    fullSpan: true,
    option: {
      options: [
        {
          id: null,
          text: 'Exalted Orb Equivalent',
        },
        {
          id: 'exalted_divine',
          text: 'Exalted or Divine Orbs',
        },
        {
          id: 'aug',
          text: 'Orb of Augmentation',
        },
        {
          id: 'transmute',
          text: 'Orb of Transmutation',
        },
        {
          id: 'exalted',
          text: 'Exalted Orb',
        },
        {
          id: 'regal',
          text: 'Regal Orb',
        },
        {
          id: 'chaos',
          text: 'Chaos Orb',
        },
        {
          id: 'vaal',
          text: 'Vaal Orb',
        },
        {
          id: 'alch',
          text: 'Orb of Alchemy',
        },
        {
          id: 'divine',
          text: 'Divine Orb',
        },
        {
          id: 'annul',
          text: 'Orb of Annulment',
        },
        {
          id: 'mirror',
          text: 'Mirror of Kalandra',
        },
      ],
    },
    minMax: true,
    group: 'trade_filters',
  },
];
export const filterDefinition = (text: string) =>
  filterDefinitions.find(
    (f) => f.text === text || (text === 'Waystone Pack Size' && f.id === 'map_packsize'),
  );
