/* tiles.js -- tile vocabulary and per-tile queries.
 *
 * Levels are authored as ASCII (see levels.js); this module is the single place
 * that knows what each character means, so adding a tile type never means
 * touching collision or rendering code.
 */
window.CH = window.CH || {};

CH.tiles = (function () {
  'use strict';

  const SIZE = 96;
  const COLS = 20;
  const ROWS = 10;

  // char -> { art, solid, oneway, ladder, hazard, water, conveyor, dig, hole }
  const DEFS = {
    ' ': { art: null },
    '.': { art: null },
    '#': { art: 'stone',      solid: true },
    'G': { art: 'grass',      solid: true },
    'D': { art: 'dirt',       solid: true, dig: true },
    'B': { art: 'brick',      solid: true },
    'I': { art: 'girder',     solid: true },
    '=': { art: 'platform',   oneway: true },
    'H': { art: 'ladder',     ladder: true },
    'A': { art: 'ladder',     ladder: true, oneway: true },
    '^': { art: 'spikes',     hazard: true },
    '~': { art: 'water',      water: true },
    '<': { art: 'conveyor_l', solid: true, conveyor: -1, animated: true },
    '>': { art: 'conveyor_r', solid: true, conveyor: 1,  animated: true },
    'X': { art: 'crate',      solid: true, breakable: true },
    'T': { art: 'trunk',      solid: true, hollow: true },
    'o': { art: 'hole',       hole: true },
    'V': { art: 'vault',      solid: true, vault: true }
  };

  function def(ch) { return DEFS[ch] || DEFS[' ']; }

  /** Convert an authored ASCII map into a padded COLS x ROWS grid.
   *  Rows are padded/truncated so an authoring typo can never break a level. */
  function parse(rows) {
    const grid = [];
    for (let r = 0; r < ROWS; r++) {
      const src = rows[r] || '';
      const line = [];
      for (let c = 0; c < COLS; c++) line.push(src[c] || ' ');
      grid.push(line);
    }
    return grid;
  }

  function at(grid, col, row) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return ' ';
    return grid[row][col];
  }

  function set(grid, col, row, ch) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    grid[row][col] = ch;
  }

  // --- world-space queries --------------------------------------------------

  function colAt(x) { return Math.floor(x / SIZE); }
  function rowAt(y) { return Math.floor((y - CH.render.PLAY_Y) / SIZE); }
  function tileX(col) { return col * SIZE; }
  function tileY(row) { return CH.render.PLAY_Y + row * SIZE; }

  function isSolid(grid, col, row) { return !!def(at(grid, col, row)).solid; }
  function isOneway(grid, col, row) { return !!def(at(grid, col, row)).oneway; }
  function isLadder(grid, col, row) { return !!def(at(grid, col, row)).ladder; }
  function isHazard(grid, col, row) { return !!def(at(grid, col, row)).hazard; }
  function isWater(grid, col, row) { return !!def(at(grid, col, row)).water; }
  function isHole(grid, col, row) { return !!def(at(grid, col, row)).hole; }
  function conveyorAt(grid, col, row) { return def(at(grid, col, row)).conveyor || 0; }

  /** Any solid tile overlapping this world rect? */
  function rectSolid(grid, x, y, w, h) {
    const c0 = colAt(x), c1 = colAt(x + w - 1);
    const r0 = rowAt(y), r1 = rowAt(y + h - 1);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) if (isSolid(grid, c, r)) return true;
    }
    return false;
  }

  function rectFlag(grid, x, y, w, h, fn) {
    const c0 = colAt(x), c1 = colAt(x + w - 1);
    const r0 = rowAt(y), r1 = rowAt(y + h - 1);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) if (fn(grid, c, r)) return true;
    }
    return false;
  }

  /** Find a free (non-solid) tile column/row pair near a target, used when
   *  respawning so Champ can never be placed inside geometry. */
  function findFree(grid, col, row) {
    for (let d = 0; d < 8; d++) {
      for (let dr = -d; dr <= d; dr++) {
        for (let dc = -d; dc <= d; dc++) {
          const c = col + dc, r = row + dr;
          if (c < 0 || c >= COLS || r < 0 || r >= ROWS) continue;
          if (!isSolid(grid, c, r) && !isSolid(grid, c, r - 1) &&
              isSolid(grid, c, r + 1)) {
            return { col: c, row: r };
          }
        }
      }
    }
    return { col: col, row: row };
  }

  function draw(grid, animT) {
    const tileMeta = CH.assets.tiles();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const d = def(grid[r][c]);
        if (!d.art) continue;
        const info = tileMeta[d.art];
        if (!info) continue;
        let frame = info.frames[0];
        if (d.animated && info.frames.length > 1) {
          frame = info.frames[Math.floor(animT * 12) % info.frames.length];
        }
        CH.render.sprite(frame, tileX(c), tileY(r), { ax: 0, ay: 0 });
      }
    }
  }

  return {
    SIZE, COLS, ROWS, DEFS, def, parse, at, set,
    colAt, rowAt, tileX, tileY,
    isSolid, isOneway, isLadder, isHazard, isWater, isHole, conveyorAt,
    rectSolid, rectFlag, findFree, draw
  };
})();
