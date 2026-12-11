// pbl-released-companions (PRD #251): the keys of the companion,
// companion-feature, Item Ability and natural-attack batches (501, 505 to
// 508), as committed data, for the released companion tests
// (released-companions.test.ts and its integration file). For each batch:
//
// - `every`: each entry or resource the batch preview held, by name, in the
//   preview's order. The released tests import all of them, because each
//   batch unit compared every one with its preview and ran the gate on all of
//   them; a case that looks an entry up by name does so here, with the name
//   check (`batchKey` in released-companion-sheet.ts);
// - `references`: the other keys those entries' imported fields name that a
//   case depends on (the feat and spell two familiar features link, whose
//   presence decides the gate's class for them);
// - `context`: records no imported field names whose presence changes a
//   rule-bearing field or the gate's class of an imported entry, each with
//   its reason, materialised for reference (`importReleasedEntries`'
//   `context`);
// - `map`: where the importer emits the batch's rows: `entries` (Item
//   Abilities, natural attacks) or `resources` (companion features,
//   companions); a lookup refuses a row emitted in the other map;
// - `pack` and `uniqueName`: the batch's pack and, where the batch adapter
//   required exactly one row of a name (companion-features-505 and
//   pf-companion-features-507), that a lookup by name refuses a second row
//   of that name in the pack;
// - `group`: the import the batch's keys belong to. The companions import
//   apart, because the record their context names would change the gate's
//   class for Animal Companion Feats (507) from the whole store's.
//
// Nothing here reads a batch directory.

export const companionBatches = {
  // 98 Item Abilities
  'pf-special-qualities-501': {
    group: 'features',
    map: 'entries',
    pack: 'pf-special-qualities',
    uniqueName: false,
    every: {
      Merging: 'pf1-content/0RRzAISUevCLqcrZ',
      Underwater: 'pf1-content/0VOzNrORXJjHEEHe',
      Smashing: 'pf1-content/0sY03JuSvzQcMHja',
      'Designating (greater)': 'pf1-content/0wTHpOq0DwKVzpdr',
      'Dread Wing': 'pf1-content/17dPLHjA3j6BKfIH',
      'Corrosive Burst': 'pf1-content/18qjMjleexi1wO7R',
      Seeking: 'pf1-content/1TO09L6Wa8VasAVe',
      'Buoyant (shield)': 'pf1-content/1ZKtmktEk4za36nm',
      Clangorous: 'pf1-content/1ywyc84me8yK0Bau',
      Delving: 'pf1-content/1z9eTs6uxIAjoQHC',
      Singing: 'pf1-content/28McsVsX40Cyt0qN',
      Harvesting: 'pf1-content/28mZaOq3CfDqL9O4',
      'Slick, Greater': 'pf1-content/2vmaLzoKk7Ri4Lkl',
      'Undead Controlling': 'pf1-content/3Vz0BnUvfPxl0g6q',
      Denying: 'pf1-content/3lGeXAtaPAMM1QYP',
      'Concealed, Lesser': 'pf1-content/3mtia22foEU8CA8y',
      'Spell Resistance (19)': 'pf1-content/3pGnFgpDimSEwHhs',
      'Energy Resistance, Improved': 'pf1-content/44AmrK1t4uDywex6',
      'Endless Ammunition': 'pf1-content/47R7dzs488PktZ0N',
      'Shadow, Greater': 'pf1-content/4FpsrdOdZN2Guv6H',
      'Energy Resistance, Greater': 'pf1-content/4OyCfYX4wp02wesU',
      Cotraveling: 'pf1-content/4XqrcCdeUcqQSqKp',
      Agile: 'pf1-content/5BDDxVM0QS9zJMkR',
      Fervent: 'pf1-content/5RwAF7SPxLZSkU9I',
      Ramming: 'pf1-content/5ZfByFMfpQ2xsJsE',
      'Dry Load': 'pf1-content/5t22SvLyN9ou1TlC',
      'Phase Lurching': 'pf1-content/5wxzZrLbI7VXiGgN',
      Rusting: 'pf1-content/5yzou4GrccvAA3sb',
      'Blood-Hunting': 'pf1-content/6jpkHSPYLaGhgOw6',
      Huntsman: 'pf1-content/6moCHpaNcqmJbQSs',
      Glitterwake: 'pf1-content/6tQ7vviaExYHUJAe',
      'Poison-Resistant': 'pf1-content/6vSSaXW9jhdn976n',
      Restful: 'pf1-content/73KsLBovvqUtczcP',
      Runeforged: 'pf1-content/78XqKvmqNkAImdK0',
      Brawling: 'pf1-content/7RZHBGxdecIbAqbz',
      Driving: 'pf1-content/7YygZ0xtPXaE3WUz',
      'Sniping (greater)': 'pf1-content/7fHKRzJYYwizpUMo',
      Righteous: 'pf1-content/88ERXWXRioVhUKWK',
      Bastion: 'pf1-content/8VA336eJRW3B8GhW',
      'Defiant (Armor)': 'pf1-content/8XFHtmGIuSTSGsS1',
      'Designating (lesser)': 'pf1-content/8eEuMLcS3IX2WkI7',
      Expeditious: 'pf1-content/90I0SDekCD84WpH6',
      Flamboyant: 'pf1-content/93qmS50ukqnnzrAL',
      Heartseeker: 'pf1-content/9CcdDASLZSOQm5Y3',
      Bloodsong: 'pf1-content/9LhCuuEOtw3z0ZkL',
      Sacrosanct: 'pf1-content/9bXtjuH2QvRblIkH',
      Exhausting: 'pf1-content/9eJlwjX0CSpGSSNI',
      Vigilant: 'pf1-content/9fivEFrDK7Cmq1AC',
      Potent: 'pf1-content/9hXZpZlWsV5ejf4e',
      Sniping: 'pf1-content/9yJWvdUkS0fVUG84',
      'Mind Buttressing': 'pf1-content/A8j4ZpDkqgl8e2yb',
      'Slick, Improved': 'pf1-content/ACzoYPDdehPgL2Fk',
      'Arrow Catching': 'pf1-content/AbviDKQpdEJkzRH3',
      Fitting: 'pf1-content/B2KAHgk7GdtzAU5R',
      Calming: 'pf1-content/B93hPhBUnXDXKNBt',
      Plummeting: 'pf1-content/Bd0lZDCWLWjgEJzv',
      Growing: 'pf1-content/BiquORGSwwA0ZzMK',
      Mastering: 'pf1-content/Bpy6935X1nKbZ2pS',
      'Greater Aquadynamic': 'pf1-content/BvL8j0FzVJuGJrjZ',
      Bashing: 'pf1-content/C1QoYqp2W4lIoWJs',
      Valiant: 'pf1-content/C5npQL4wTJI5x2Ts',
      Creeping: 'pf1-content/C6AUebRJctWVhZI4',
      Injecting: 'pf1-content/CLpsUU5y1nKMJOqH',
      'Guarding, Greater': 'pf1-content/CM8GyE1jGgZG196v',
      Burdenless: 'pf1-content/Cnr3KLmajjgLo22f',
      Impact: 'pf1-content/CooESOIAcPJ1Q5s6',
      Unaligned: 'pf1-content/D15nrpSqMUZMb076',
      Flying: 'pf1-content/DAlEgkoi3Ar16Sbs',
      Repositioning: 'pf1-content/DR161atTx3xeLuR3',
      'Advancing (Armor)': 'pf1-content/DaZMtTHcqd5colrz',
      Malevolent: 'pf1-content/DkboXHWEmWAKrS1O',
      Speed: 'pf1-content/E5jfgma2vpopfrkr',
      Limning: 'pf1-content/EPlL3UMiOp0ayBU4',
      'Fortification (light)': 'pf1-content/ESa4zBfizx2LWPGx',
      Clustershot: 'pf1-content/EbMvtdTfBOUGczcy',
      Neutralizing: 'pf1-content/EbYg8o7SI2E7Dwcm',
      Planestriking: 'pf1-content/EgBFCQmcAkuF2Xmq',
      'Second Chance': 'pf1-content/EiB85MCGNZYd1uQG',
      Deceiving: 'pf1-content/ErHgYTMtC7fVFUTN',
      Blinding: 'pf1-content/FEykXTn6oR0PWKn2',
      Sapping: 'pf1-content/FsOY4SRWAqWVf6WB',
      Locksmith: 'pf1-content/GT0akONArUpmFmPy',
      Adaptive: 'pf1-content/GWEmWfngvQvEqjkY',
      Courageous: 'pf1-content/GeB93KLI83vfW64j',
      Adhesive: 'pf1-content/GelmnVEp62GQJRiK',
      'Phantom Ammunition': 'pf1-content/GsUGX1vNeH8t0bls',
      Jarring: 'pf1-content/HdND5N1lvTdJPZhT',
      Resizing: 'pf1-content/HnjpvtpaVj6KSX9N',
      Advancing: 'pf1-content/HpBIIDCEuBanx6OI',
      Vorpal: 'pf1-content/I2hjMefCiSOzrj3D',
      Corsair: 'pf1-content/IG36xYuXJzzvobjM',
      Sticky: 'pf1-content/Ib74ZPp13bNo6K38',
      'Ki Intensifying': 'pf1-content/IfHEHbLRBFpC85Dp',
      'Dazzling Radiance': 'pf1-content/Ii2yw8yoj7FFtOJj',
      Exclusionary: 'pf1-content/IiBaJz4vhmuKk6y4',
      Deceptive: 'pf1-content/ImsFX0ll29kkrRlH',
      Unbowed: 'pf1-content/ItkNjxs4dChOdyzd',
      'Arrow Deflection': 'pf1-content/JEMOQ1rWJuPjYE3Y',
    },
    references: [],
    context: [
      // _Weapon Enchant Conditional Modifiers, the helper record whose
      // conditionals seed Corrosive Burst's reviewed curation record: without
      // it Corrosive Burst is emitted with no bonus equivalent, damage dice or
      // Note.
      'pf1-content/upTvrmZoeKq2LI0F',
    ],
  },
  // 10 familiar features
  'companion-features-505': {
    group: 'features',
    map: 'resources',
    pack: 'companion-features',
    uniqueName: true,
    every: {
      'Share Spells': 'pf1/B4tsrPOAtyEOmwAr',
      Familiar: 'pf1/EbgtpUXqVup5iXeD',
      'Speak with Master': 'pf1/GgqfqGq8vopOdN32',
      'Spell Resistance': 'pf1/OrbV3Q6U2BdnL8tR',
      'Deliver Touch Spells': 'pf1/XttM5JcGilkhdFCW',
      'Empathic Link': 'pf1/YtzidlXTKvVyiNcY',
      Alertness: 'pf1/iYSmTvVIXZt2uMov',
      'Scry on Familiar': 'pf1/mUPO7LpDVJtOoP4W',
      'Improved Evasion': 'pf1/ooxP3ifhV6kC0wTM',
      'Speak with Animals of Its Kind': 'pf1/yNMQccEicirDocG7',
    },
    references: [
      'pf1/Q1cY8r0Pvb66pMG0', // Alertness (feat), which Alertness grants
      'pf1/g66w32kdup1f43bp', // Scrying (spell), which Scry on Familiar casts
    ],
    context: [],
  },
  // 13 natural attacks
  'monster-abilities-506': {
    group: 'features',
    map: 'entries',
    pack: 'monster-abilities',
    uniqueName: false,
    every: {
      'Unarmed Strike': 'pf1/1sU57tRb1My6XZMC',
      Gore: 'pf1/3xwmfkQBA3R0Cozz',
      Tentacle: 'pf1/5gG3V7rB4Q7LoBFT',
      Slam: 'pf1/GrbQIXcmp5VXxYA7',
      Claw: 'pf1/MZnbCVzqpvPsMvfT',
      Talon: 'pf1/PfmCJRQ9qOgwcUxb',
      Sting: 'pf1/cuOCNj2vlx0Q1X3J',
      Wing: 'pf1/h9ogVoyFP7qMBJhg',
      Pincer: 'pf1/iMix2jm1eh8V6cCN',
      'Tail Slap': 'pf1/ogIJ8XWiWFlJIF6S',
      Hoof: 'pf1/pX3qRL8U1wfBcH80',
      'Swarm Attack': 'pf1/qP52Vv8OelEql6Oq',
      Bite: 'pf1/szjeStouwI3F3WdP',
    },
    references: [],
    context: [],
  },
  // 12 animal companion features
  'pf-companion-features-507': {
    group: 'features',
    map: 'resources',
    pack: 'pf-companion-features',
    uniqueName: true,
    every: {
      Devotion: 'pf1-content/5uKoaeTitZUnfnQ1',
      'Improved Evasion': 'pf1-content/FLDY1YB8IHw4G4gV',
      'Ability Score Increase': 'pf1-content/HYLK9yCcU73xaVNS',
      'Bonus Tricks': 'pf1-content/I9aVgYTVbwwmdZYz',
      Evasion: 'pf1-content/Jcth45jjTCvvGBUS',
      'Share Spells': 'pf1-content/ZaBFpK3HT49DAUpE',
      Multiattack: 'pf1-content/fZ8uC8TAnvzYp9YQ',
      Link: 'pf1-content/g6t6hQoc95ASlz7D',
      'STR/DEX Bonus': 'pf1-content/nWKp65a3AOFqJOs6',
      'Animal Companion': 'pf1-content/oczJR5oLDOOxV8mk',
      'Natural Armor Bonus': 'pf1-content/rSxgmcPwAAmFL4r9',
      'Animal Companion Feats': 'pf1-content/w8QhU9qZ4VXxO4Ij',
    },
    references: [],
    context: [],
  },
  // 100 companions
  'pf-companions-508': {
    group: 'companions',
    map: 'resources',
    pack: 'pf-companions',
    uniqueName: false,
    every: {
      Griffon: 'pf1-content/05MMkjlN0ScXUTBu',
      Horse: 'pf1-content/069F47e2x4CbT6s9',
      Dimetrodon: 'pf1-content/0HYMCNjMV5vWgMXP',
      Hippopotamus: 'pf1-content/0dheEWrsMf3PmJx7',
      Armorfish: 'pf1-content/1RjcNzVhEXnqX49a',
      Panda: 'pf1-content/1TKzaADXfegSnjhK',
      'Yolubilis Heron': 'pf1-content/1VW3mG5GKwwKbg3J',
      'Trumpeter Swan': 'pf1-content/1sb1K1yZf4pRqmXd',
      Embolotherium: 'pf1-content/2J0JEqZ5SpamzaMF',
      'Gliding Turtle': 'pf1-content/2LtTEZAsntNmWmG8',
      Capybara: 'pf1-content/2s3csaWdDryve4qI',
      'Giant Termite': 'pf1-content/2w6OtWKz2ADigas3',
      'Dolphin, Orca': 'pf1-content/3QD7b8CvfD8u4Ekr',
      Tylosaurus: 'pf1-content/3YP27rnin2SOm66N',
      'Deinotherium (Megafauna)': 'pf1-content/3gWiIT6wfp48VKQA',
      'Mome Rath': 'pf1-content/3lDv7SOQ7qlh6QYc',
      Eurypterid: 'pf1-content/3ovmfxSd9xrbw1n5',
      'Snake, Constrictor': 'pf1-content/3vvtBw96moHqfzSF',
      'Impaler Shrike': 'pf1-content/41GwMgim7Z5dwik3',
      'Electric Eel': 'pf1-content/44iselcQOq2m9fSw',
      'Slithering Sundew': 'pf1-content/46qq9zjnSn2r9rtG',
      Stingray: 'pf1-content/4kZeyWjKaREF00Nl',
      Megatherium: 'pf1-content/6DXrq6NtqFWgvEyS',
      Chimpanzee: 'pf1-content/6FOxz8ngNQMwWrNl',
      Hippogriff: 'pf1-content/7b62oYvW4q9S4say',
      Marax: 'pf1-content/7gLtm4v0aBs1WRnz',
      'Megaprimatus (Ape)': 'pf1-content/8FdYkAhWuCcKGlvm',
      Pony: 'pf1-content/8PqE9d5Ex8r409TY',
      Kangaroo: 'pf1-content/8ibKUci3hXAncNDy',
      'Spitting Cobra': 'pf1-content/8k8IHdEIaFAHMdoN',
      Wolf: 'pf1-content/9gMnOdTPE6GA1DGi',
      'Quetzalcoatlus (Dinosaur)': 'pf1-content/AEX2YcCfyaCtFR6u',
      Styracosaurus: 'pf1-content/AV2WOjlRix1lcC0l',
      Spinosaurus: 'pf1-content/AW3VITgDDJPu69xQ',
      'Giant Mantis Shrimp': 'pf1-content/AneYpTO9krD90Tml',
      Parasaurolophus: 'pf1-content/BDBP9wCceNN8XZv2',
      Antelope: 'pf1-content/BFRZBcOQNN3hLe11',
      Gallerok: 'pf1-content/CMS1vnJdbhgPgUgv',
      'Giant Cockroach': 'pf1-content/CTRzv8eNNM7gNcYY',
      'Giant Frilled Lizard': 'pf1-content/CUtM5zW0uGUF5mpP',
      Allosaurus: 'pf1-content/CZZ7FCQJBdv4sFpJ',
      Roc: 'pf1-content/DEb1vX2JY5bX8yvK',
      'Giant Ant': 'pf1-content/DSrlTqY0EQiv3hu7',
      'Web Tyrant Spider': 'pf1-content/E2bw3ELvajWCKEdD',
      Stag: 'pf1-content/E5MCzjrco6oeRp53',
      Giraffe: 'pf1-content/EB6K8b6pSRQATVeT',
      'Dire Bat': 'pf1-content/Ehk4a9KDNxdLbYbL',
      'Giant Porcupine': 'pf1-content/EkjLSPKMmKXDEHaD',
      'Giant Vulture': 'pf1-content/ElJkjjFsejLqqNtN',
      'Giant Leech': 'pf1-content/FI9UVtPoURAgBs3d',
      Crocodile: 'pf1-content/FWt7EW1Dop66HVTZ',
      'Corpse-Eater Fungus': 'pf1-content/FXjKVbjntRyKsmoc',
      'Rash Creeper': 'pf1-content/FqphZO7YpW2wuooq',
      'Marsupial Devil': 'pf1-content/G32pvYtsCGQAtt8C',
      Elk: 'pf1-content/G7RkYsCbqR9MSUsE',
      Megalania: 'pf1-content/GQyHeK5JOBalwUq5',
      'Wolliped (Combat Trained)': 'pf1-content/GfqFXxHpQeKWsbit',
      Pachycephalosaurus: 'pf1-content/GnpWIV4XttCn4qJn',
      Elephant: 'pf1-content/Gtbb8GMqOg1vXSVT',
      'Creeping Puffball': 'pf1-content/H89RKqvwE706ScsJ',
      Falcon: 'pf1-content/HzFvBqDs4PgBcqpx',
      'Switchback Jackal': 'pf1-content/IV1vycYRSNG5wvzY',
      'Kaprosuchus (Megafauna)': 'pf1-content/IWkgUDqf5E2RD6Tj',
      Sorico: 'pf1-content/IsmkeLEi17ScWiXz',
      Dog: 'pf1-content/K9EmqXKPBAo7WNxz',
      'Giant Whiptail Centipede': 'pf1-content/KdQcpfADC8Q7mboC',
      'Giant Locust': 'pf1-content/KydnfsYxEQKqBhw3',
      Stegosaurus: 'pf1-content/L4MjkZqFkJK2tBr4',
      Boar: 'pf1-content/LJouU7rai472j5UQ',
      Eagle: 'pf1-content/LRClXkfV5fMK92gl',
      Ram: 'pf1-content/LVceriwBjsnf9nUZ',
      Megaloceros: 'pf1-content/LtCGEyj5KljAlws8',
      Narwhal: 'pf1-content/MCTkRQkQsVtHJjVB',
      Ringhorn: 'pf1-content/MU1xJ8o2XLMl7NVw',
      Wolliped: 'pf1-content/NHhcLda2sprgVtfR',
      'Giant Dragonfly': 'pf1-content/NWkx3nCuPjrmfcS5',
      Aurochs: 'pf1-content/NpQHNTIaJCIVyoPD',
      'Saber-Toothed Cat': 'pf1-content/NsnNWoj6lQ1LGlmt',
      'Giant Slug': 'pf1-content/O7zwDUnK1fVhKY12',
      'Goliath Grog': 'pf1-content/OKLgB7hF67dP6d91',
      'Giant Caterpillar': 'pf1-content/ON3lPEFm1wHZ8GLN',
      'Faerie Mount': 'pf1-content/P0cf6hPXFis6JZLv',
      'Goblin Dog': 'pf1-content/POpc1a3pxVLn3IBJ',
      'Giant Centipede': 'pf1-content/PalYgqKfnMj9BgWc',
      Deinonychus: 'pf1-content/PttyY458QWaxiKSx',
      Wolfdog: 'pf1-content/Qbxc6ZZWJqEjJ0wd',
      'Hobbe Hound': 'pf1-content/QyxfAqvDZyMeLER9',
      Baluchitherium: 'pf1-content/R410WuiWcnxbqEGQ',
      Cameroceras: 'pf1-content/RbcTQsGSqeTxQDTm',
      'Dire Polar Bear': 'pf1-content/SEy7YIN6ZDBIPfGt',
      Tyrannosaurus: 'pf1-content/TINRItIJpQteBvWH',
      Brachiosaurus: 'pf1-content/TIpkHepscgu9gvgV',
      'Warcat of Rull': 'pf1-content/TNMDxKWHItC9Qx90',
      Octopus: 'pf1-content/TWSLrJMZ0zECT4Zc',
      'Grizzly Bear': 'pf1-content/Tlj7Lrd0R5ZpQfre',
      Llama: 'pf1-content/TvmWFfRnfjb9PMv7',
      Dimorphodon: 'pf1-content/UEk45MdPdqnp514r',
      Pilo: 'pf1-content/UEsdui4Y2hb0oALq',
      'Gulper Plant': 'pf1-content/V76jeMzJf3YlJSww',
      'Sniper Cactus': 'pf1-content/VXdeJTyaJknQLalZ',
    },
    references: [],
    context: [
      // Improved Natural Armor (the system's feat), the target of the
      // reviewed remap of the wrong-pack link in each companion's embedded
      // Animal Companion Feats copy, and the 41 feats that copy links: without
      // them those links stay unresolved and the gate fails every companion,
      // which the whole store admits or holds.
      'pf1/n1wLrcwaqOSDqrOo', // Improved Natural Armor
      'pf1/jCxcObXJfdDrx4WS', // Acrobatic
      'pf1/lxDJhpqwtR3J4UXx', // Agile Maneuvers
      'pf1/FszchlqR39lnNduC', // Armor Proficiency, Light
      'pf1/qQCgBVieojhmMuHL', // Armor Proficiency, Medium
      'pf1/3MqcLuZfUJB8xMby', // Armor Proficiency, Heavy
      'pf1/rMR6ahXEfYqASE7D', // Athletic
      'pf1/pmAO1Sni8xx71pLF', // Blind-Fight
      'pf1/h9nHYLxXvIXBTmup', // Combat Reflexes
      'pf1-content/g4dygpwC8Fk6l8fe', // Devotion against the Unnatural
      'pf1/O0e0UCim27GPKFuW', // Diehard
      'pf1-content/XhsoIZjhnrDrsg8w', // Disruptive Companion
      'pf1/JreaiTHdyWFNj3Tb', // Dodge
      'pf1/ehqx8txNRGMaNOPt', // Endurance
      'pf1-content/l4JNljLZfIr5QnVs', // Feral Grace
      'pf1-content/qD2lU6ciACn98LPI', // Ferocious Beast
      'pf1-content/RQWKXq6vKsqGDJMK', // Ferocious Feint
      'pf1-content/jqJMif3EA3f5CwK5', // Friendly Face
      'pf1/fVRnBIHR4Jq6btvm', // Great Fortitude
      'pf1-content/1F0dlShIZp8SrIhJ', // Greater Tenacious Hunter
      'pf1-content/O6bLhILylLxX0EPX', // Hefty Brute
      'pf1/dn2KgHFQRbuoNRx0', // Improved Bull Rush
      'pf1/Uuiu3p982omhMEPj', // Improved Initiative
      'pf1-content/QrZnS8x7kNPoocJ0', // Improved Intercept Blow
      'pf1/go4xOiSUP8R1QJ5N', // Improved Overrun
      'pf1-content/T30vZ3jWRPmkwoRm', // Intercept Blow
      'pf1/O0jbkTJcIji9BNiF', // Intimidating Prowess
      'pf1/iAbIGhm7T2OK9Brt', // Iron Will
      'pf1/0bZf3SDkvVOe2ujH', // Lightning Reflexes
      'pf1-content/Z3UeOfVAM9syxe4D', // Linnorm Hunter Style
      'pf1-content/wnRO71UYXPCsWlB7', // Linnorm Hunter Retreat
      'pf1/R7L4SlGRlnThqFrP', // Mobility
      'pf1/FUW5mIXHNBBIQ1Sq', // Power Attack
      'pf1-content/hNqrulLkwvifCykO', // Reflexive Interception
      'pf1/bXeW4kLCErPBFpNB', // Run
      'pf1-content/mDwTQyjuSM0mhTu7', // Share Feature
      'pf1/7zJTztNW7hdaqjKc', // Skill Focus
      'pf1/ugQyUpqPBDsqLyra', // Spring Attack
      'pf1/f5FPqAYWlKj3zCIY', // Stealthy
      'pf1-content/RyVxVGbRmdwBgXCU', // Tenacious Hunter
      'pf1/8snLqsJN4LLL00Nq', // Toughness
      'pf1/n250dFlbykAIAg5Z', // Weapon Focus
      // Weapon Finesse, the prerequisite of Feral Grace (one of the 41):
      // without it Feral Grace's prerequisite is emitted unchecked.
      'pf1/vWiTqHC4Y3Xn1Pme',
    ],
  },
} as const;

export type CompanionBatch = keyof typeof companionBatches;
export type ImportGroup = (typeof companionBatches)[CompanionBatch]['group'];

/** The batches of an import group, in this module's order. */
export function groupBatches(group: ImportGroup) {
  return (Object.keys(companionBatches) as CompanionBatch[]).filter(
    (batch) => companionBatches[batch].group === group,
  );
}

/**
 * An import group's named keys (every batch entry, then the references) and
 * its context keys, each once, for `importReleasedEntries`.
 */
export function groupKeys(group: ImportGroup) {
  const batches = groupBatches(group).map((batch) => companionBatches[batch]);
  return {
    named: [
      ...new Set(
        batches.flatMap(({ every, references }) => [
          ...Object.values(every),
          ...references,
        ]),
      ),
    ],
    context: [...new Set(batches.flatMap(({ context }) => context))],
  };
}
