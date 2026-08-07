/* levels.js -- stage data.
 *
 * Maps are 20x10 ASCII grids (see tiles.js for the vocabulary). Rows shorter
 * than 20 characters are padded automatically, so the art stays readable here.
 *
 * Entity coordinates are in tile units and may be fractional. Every stage is
 * completable: a stage ends once all its cheese is resolved (collected, or
 * carried off by a squirrel), so no arrangement of enemies can soft-lock it.
 */
window.CH = window.CH || {};

CH.levels = (function () {
  'use strict';

  const STAGES = [
    // ---------------------------------------------------------------- 1 ----
    {
      name: 'CHEDDAR TRAIL',
      hint: 'CHAMP SMELLS CHEDDAR!',
      backdrop: 0, music: 'stage', time: 100,
      rewards: { livesAt: [8], timeAt: [] },
      start: { col: 1, row: 8 },
      map: [
        '                    ',
        '                    ',
        '     =====A===      ',
        '          H         ',
        '          H         ',
        '  ====A=========    ',
        '      H             ',
        '      H        ==== ',
        '      H             ',
        'GGGGGGGGGGGGGGGGGGGG'
      ],
      cheese: [
        { t: 'crumb', col: 3, row: 8 }, { t: 'crumb', col: 4, row: 8 },
        { t: 'crumb', col: 9, row: 8 }, { t: 'crumb', col: 12, row: 8 },
        { t: 'cube', col: 3, row: 4 }, { t: 'cube', col: 8, row: 4 },
        { t: 'cube', col: 16, row: 6 },
        { t: 'wedge', col: 7, row: 1 }, { t: 'wedge', col: 12, row: 1 },
        { t: 'wheel', col: 17, row: 8 }
      ],
      squirrels: [
        { t: 'sneaky', col: 14, row: 8 },
        { t: 'sneaky', col: 9, row: 4, patrol: [7, 15] }
      ],
      friends: [{ kind: 'turtle', col: 5, row: 8, role: 'point' }],
      props: []
    },

    // ---------------------------------------------------------------- 2 ----
    {
      name: 'TURTLE CREEK',
      hint: 'TURTLE KNOWS A SHORTCUT.',
      backdrop: 1, music: 'stage', time: 110,
      rewards: { livesAt: [9], timeAt: [] },
      start: { col: 1, row: 8 },
      map: [
        '                    ',
        '    ==A=====        ',
        '      H             ',
        '     =======A==     ',
        '            H       ',
        '            H       ',
        '  A=====  ====  ====',
        '  H                 ',
        '  H                 ',
        'GGGGG~~~~GGGGGG~~~GG'
      ],
      cheese: [
        { t: 'crumb', col: 1, row: 8 }, { t: 'crumb', col: 3, row: 8 },
        { t: 'crumb', col: 12, row: 8 }, { t: 'crumb', col: 13, row: 8 },
        { t: 'cube', col: 4, row: 5 }, { t: 'cube', col: 11, row: 5 },
        { t: 'cube', col: 17, row: 5 },
        { t: 'wedge', col: 6, row: 2 }, { t: 'wedge', col: 9, row: 2 },
        { t: 'wheel', col: 18, row: 8 },
        { t: 'singing', col: 5, row: 0 },
        { t: 'cheddar', col: 9, row: 0 }
      ],
      squirrels: [
        { t: 'sneaky', col: 12, row: 8 },
        { t: 'sneaky', col: 5, row: 5, patrol: [3, 7] },
        { t: 'tosser', col: 17, row: 5 }
      ],
      friends: [
        { kind: 'turtle', col: 6, row: 8, role: 'ferry', span: [5, 8] },
        { kind: 'turtle', col: 16, row: 8, role: 'ferry', span: [15, 17] }
      ],
      props: []
    },

    // ---------------------------------------------------------------- 3 ----
    {
      name: 'LLAMA LOOKOUT',
      hint: 'LLAMA HAS VISUAL CONFIRMATION.',
      backdrop: 2, music: 'stage', time: 115,
      rewards: { livesAt: [8], timeAt: [] },
      start: { col: 1, row: 8 },
      map: [
        '                    ',
        '        =====A===   ',
        '             H      ',
        '             H      ',
        '  ===A==========    ',
        '     H              ',
        '     H       =======',
        '     H              ',
        '     H              ',
        'GGGGGGGG##GGGGGGGGGG'
      ],
      cheese: [
        { t: 'crumb', col: 3, row: 8 }, { t: 'crumb', col: 8, row: 8 },
        { t: 'crumb', col: 16, row: 8 },
        { t: 'cube', col: 3, row: 3 }, { t: 'cube', col: 10, row: 3 },
        { t: 'cube', col: 17, row: 5 },
        { t: 'wedge', col: 10, row: 0 }, { t: 'wedge', col: 15, row: 0 },
        { t: 'wheel', col: 18, row: 8, hidden: true },
        { t: 'golden', col: 14, row: 0 }
      ],
      squirrels: [
        { t: 'glider', col: 11, row: 0 },
        { t: 'glider', col: 16, row: 5 },
        { t: 'sneaky', col: 10, row: 8, patrol: [8, 14] }
      ],
      friends: [{ kind: 'llama', col: 8, row: 8, role: 'point' }],
      props: []
    },

    // ---------------------------------------------------------------- 4 ----
    {
      name: 'THE STAIRWAY SCRAMBLE',
      hint: 'FOREMAN SQUIRREL AT WORK.',
      backdrop: 3, music: 'factory', time: 120,
      rewards: { livesAt: [8], timeAt: [] },
      start: { col: 1, row: 8 },
      map: [
        '                    ',
        '                    ',
        '                    ',
        '   IIIIIIIIA IIIII  ',
        '           H        ',
        '           H        ',
        '   AIIIIIIII  IIIII ',
        '   H                ',
        '   H                ',
        'GGGGGGGGGGGGGGGGGGGG'
      ],
      cheese: [
        { t: 'crumb', col: 6, row: 8 }, { t: 'crumb', col: 12, row: 8 },
        { t: 'crumb', col: 16, row: 8 },
        { t: 'cube', col: 6, row: 5 }, { t: 'cube', col: 16, row: 5 },
        { t: 'wedge', col: 5, row: 2 }, { t: 'wedge', col: 9, row: 2 },
        { t: 'wheel', col: 15, row: 2 },
        { t: 'singing', col: 3, row: 5 },
        { t: 'cheddar', col: 8, row: 1 }
      ],
      squirrels: [
        { t: 'foreman', col: 14, row: 2 },
        { t: 'sneaky', col: 8, row: 2, patrol: [4, 10] },
        { t: 'tosser', col: 5, row: 5 }
      ],
      friends: [],
      props: [
        { kind: 'elevator', col: 17, row: 8, span: [3, 8] },
        { kind: 'switch', col: 11, row: 8, target: 'elevator' }
      ]
    },

    // ---------------------------------------------------------------- 5 ----
    {
      name: 'FOREST OF FALSE CHEESE',
      hint: 'THAT WAS NOT CHEESE.',
      backdrop: 4, music: 'stage', time: 120,
      rewards: { livesAt: [6], timeAt: [{ cheese: 4, seconds: 10 }] },
      start: { col: 1, row: 8 },
      map: [
        '                    ',
        '   =====     =====  ',
        '       H            ',
        '  =====A===A  ===== ',
        '           H        ',
        '  =A=======A======  ',
        '   H  T   H         ',
        '   H  T   H     ====',
        '   H  T   H         ',
        'GGGGGGGGGGGGGGGGGGGG'
      ],
      cheese: [
        { t: 'crumb', col: 2, row: 8 }, { t: 'crumb', col: 14, row: 8 },
        { t: 'cube', col: 4, row: 4 }, { t: 'cube', col: 16, row: 6 },
        { t: 'wedge', col: 5, row: 0 }, { t: 'wedge', col: 15, row: 0 },
        { t: 'wedge', col: 17, row: 2 },
        { t: 'wheel', col: 8, row: 4, hidden: true },
        { t: 'fake', col: 6, row: 2 }, { t: 'fake', col: 12, row: 4 },
        { t: 'fake', col: 18, row: 8 }
      ],
      squirrels: [
        { t: 'decoy', col: 6, row: 2 },
        { t: 'decoy', col: 13, row: 4 },
        { t: 'sneaky', col: 16, row: 6 }
      ],
      friends: [{ kind: 'turtle', col: 10, row: 8, role: 'reveal' }],
      props: [
        { kind: 'sign', col: 8, row: 8, dir: 1, lying: true },
        { kind: 'sign', col: 15, row: 4, dir: 0, lying: false }
      ]
    },

    // ---------------------------------------------------------------- 6 ----
    {
      name: 'THE UNDERGROUND BURROWS',
      hint: 'TUNNEL SQUIRRELS BELOW.',
      backdrop: 5, music: 'stage', time: 125,
      rewards: {
        livesAt: [6],
        timeAt: [{ cheese: 3, seconds: 10 }, { cheese: 7, seconds: 10 }]
      },
      start: { col: 1, row: 8 },
      map: [
        'GGGGGGGGGGGGGGGGGGGG',
        '                    ',
        '                    ',
        '  ===o========A==o  ',
        '              H     ',
        '              H     ',
        '  o==A===========o  ',
        '     H              ',
        '     H              ',
        'DDDDDDDDDDDDDDDDDDDD'
      ],
      cheese: [
        { t: 'crumb', col: 3, row: 8 }, { t: 'crumb', col: 16, row: 8 },
        { t: 'cube', col: 3, row: 5 }, { t: 'cube', col: 12, row: 5 },
        { t: 'wedge', col: 8, row: 2 }, { t: 'wedge', col: 16, row: 2 },
        { t: 'wheel', col: 10, row: 8, hidden: true },
        { t: 'golden', col: 12, row: 8 },
        { t: 'cheddar', col: 6, row: 2 }
      ],
      squirrels: [
        { t: 'tunnel', col: 8, row: 2, holes: [[5, 3], [17, 3], [2, 6], [17, 6]] },
        { t: 'tunnel', col: 12, row: 5, holes: [[17, 6], [2, 6], [5, 3]] },
        { t: 'sneaky', col: 9, row: 8 }
      ],
      friends: [{ kind: 'turtle', col: 14, row: 8, role: 'reveal' }],
      props: []
    },

    // ---------------------------------------------------------------- 7 ----
    {
      name: 'CHEESE FACTORY PANIC',
      hint: 'SAVE THE CHEESE!',
      backdrop: 6, music: 'factory', time: 130,
      rewards: {
        livesAt: [6, 9],
        timeAt: [{ cheese: 4, seconds: 15 }, { cheese: 8, seconds: 15 }]
      },
      start: { col: 1, row: 8 },
      map: [
        '                    ',
        '                    ',
        '                    ',
        '  >>>>>>>>>A>>      ',
        '           H        ',
        '           H        ',
        '  <<<A<<<<<<<<<     ',
        '     H              ',
        '     H              ',
        'GGGGGGGGGGGGGG^^GGGG'
      ],
      cheese: [
        { t: 'crumb', col: 3, row: 8 }, { t: 'crumb', col: 12, row: 8 },
        { t: 'crumb', col: 17, row: 8 },
        { t: 'cube', col: 3, row: 5 }, { t: 'cube', col: 13, row: 5 },
        { t: 'wedge', col: 6, row: 2 }, { t: 'wedge', col: 13, row: 2 },
        { t: 'wheel', col: 18, row: 8 },
        { t: 'singing', col: 3, row: 2 },
        { t: 'cheddar', col: 9, row: 5 }
      ],
      squirrels: [
        { t: 'foreman', col: 12, row: 2 },
        { t: 'foreman', col: 4, row: 5 },
        { t: 'tosser', col: 17, row: 8 },
        { t: 'sneaky', col: 9, row: 5, patrol: [4, 13] }
      ],
      friends: [{ kind: 'llama', col: 15, row: 5, role: 'spit' }],
      props: [
        { kind: 'chute', col: 16, row: 6 },
        { kind: 'machine', col: 16, row: 0 },
        { kind: 'switch', col: 2, row: 8, target: 'conveyor' }
      ]
    },

    // ---------------------------------------------------------------- 8 ----
    {
      name: 'THE GREAT MOON-CHEESE VAULT',
      hint: 'NUTBRAIN GUARDS THE MOON CHEESE.',
      backdrop: 7, music: 'boss', time: 180, boss: true,
      rewards: {
        livesAt: [4, 8],
        timeAt: [{ cheese: 3, seconds: 20 }, { cheese: 6, seconds: 20 }]
      },
      start: { col: 1, row: 8 },
      map: [
        '        VVVV        ',
        '                    ',
        '                    ',
        '  BBBBA======ABBBB  ',
        '      H      H      ',
        '      H      H      ',
        '  BBBBA======ABBBB  ',
        '      H      H      ',
        '      H      H      ',
        'BBBBBBBBBBBBBBBBBBBB'
      ],
      cheese: [
        { t: 'crumb', col: 3, row: 8 }, { t: 'crumb', col: 16, row: 8 },
        { t: 'cube', col: 3, row: 5 }, { t: 'cube', col: 16, row: 5 },
        { t: 'wedge', col: 9, row: 2 }, { t: 'wedge', col: 11, row: 2 },
        { t: 'wheel', col: 4, row: 2 },
        { t: 'cheddar', col: 16, row: 2 },
        { t: 'moon', col: 9.5, row: 1, vaulted: true }
      ],
      squirrels: [
        { t: 'goldtail', col: 14, row: 8 },
        { t: 'sneaky', col: 8, row: 5, patrol: [7, 12] },
        { t: 'tosser', col: 3, row: 2 },
        { t: 'tosser', col: 16, row: 2 }
      ],
      friends: [],
      props: [
        { kind: 'switch', col: 2, row: 8, target: 'vault' },
        { kind: 'switch', col: 17, row: 8, target: 'vault' },
        { kind: 'switch', col: 9, row: 5, target: 'vault' }
      ],
      bossSpawn: { col: 9.5, row: 8 }
    }
  ];

  /** Per-loop escalation once the player clears stage 8 and wraps around. */
  function difficulty(loop) {
    return {
      speed: 1 + loop * 0.16,          // squirrels move faster
      fakes: loop,                     // extra fake cheese per loop
      time: Math.max(0.6, 1 - loop * 0.1),
      scoreMul: 1 + loop
    };
  }

  function count() { return STAGES.length; }
  function get(i) { return STAGES[i % STAGES.length]; }

  return { STAGES, get, count, difficulty };
})();
