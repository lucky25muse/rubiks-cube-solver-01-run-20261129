
// Rubik's Cube solver: Kociemba's two-phase algorithm, written from scratch for make.fun's
// rubiks-cube-solver-01 bounty. One program answers every instance of a set in one run: it reads
// /input/<id>/cube.txt (Kociemba facelet order, faces U R F D L B) and writes the moves that solve it,
// separated by spaces, to /output/<id>/solution.txt.
//
// Nothing is read but the input, the wall clock is never consulted, and every search stops on a count of
// nodes instead of on time, so two runs of the same set write the same bytes.
//
// The move conventions, the facelet numbering and the cubie order are Kociemba's, as the kit's cube.mjs
// states them: corners URF UFL ULB UBR DFR DLF DBL DRB, edges UR UF UL UB DR DF DL DB FR FL BL BR.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ------------------------------------------------------------------ the cube, in cubie form

const FACES = 'URFDLB';

const CORNER_FACELET: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

type Cubie = { cp: number[]; co: number[]; ep: number[]; eo: number[] };

const solvedCubie = (): Cubie => ({
  cp: [0, 1, 2, 3, 4, 5, 6, 7],
  co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
});

// The six face turns: the piece that arrives at each position, and the orientation it gains.
const BASIC: Cubie[] = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

/** The cube a facelet string names, or null when the string names no reachable cube. */
function cubeFromFacelets(s: string): Cubie | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8).fill(0);
  const co = new Array(8).fill(0);
  const ep = new Array(12).fill(0);
  const eo = new Array(12).fill(0);
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) {
      const cc = CORNER_COLOR[k];
      if (cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === c1 && cc[2] === c2) { j = k; break; }
    }
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = -1;
    let o = 0;
    for (let k = 0; k < 12; k++) {
      const ec = EDGE_COLOR[k];
      if (ec[0] === a && ec[1] === b) { j = k; o = 0; break; }
      if (ec[0] === b && ec[1] === a) { j = k; o = 1; break; }
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

const MOVE_NAME = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ------------------------------------------------------------------ coordinates and their moves

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_PERM = 40320;
const N_SP = 24;

const CNK: number[][] = (() => {
  const t: number[][] = Array.from({ length: 13 }, () => new Array(13).fill(0));
  for (let n = 0; n <= 12; n++) {
    t[n][0] = 1;
    for (let k = 1; k <= n; k++) t[n][k] = t[n - 1][k - 1] + (t[n - 1][k] || 0);
  }
  return t;
})();

const getTwist = (co: number[]): number => {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + co[i];
  return v;
};
const setTwist = (co: number[], v: number): void => {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { const d = v % 3; v = (v / 3) | 0; co[i] = d; sum += d; }
  co[7] = (3 - (sum % 3)) % 3;
};
const getFlip = (eo: number[]): number => {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + eo[i];
  return v;
};
const setFlip = (eo: number[], v: number): void => {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { const d = v % 2; v = (v / 2) | 0; eo[i] = d; sum += d; }
  eo[11] = (2 - (sum % 2)) % 2;
};
/** Which four positions hold the four slice edges (FR FL BL BR), as the rank of that 4-subset of 12. */
const getSlice = (ep: number[]): number => {
  const p: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) p.push(i);
  return N_SLICE - 1 - (CNK[p[0]][1] + CNK[p[1]][2] + CNK[p[2]][3] + CNK[p[3]][4]);
};
const setSlice = (ep: number[], rank: number): void => {
  const pos: number[] = [];
  let r = N_SLICE - 1 - rank;
  for (let p = 11; p >= 0 && pos.length < 4; p--) {
    const c = CNK[p][4 - pos.length];
    if (r >= c) { pos.unshift(p); r -= c; }
  }
  let k = 8;
  for (let i = 0; i < 12; i++) ep[i] = -1;
  for (const q of pos) ep[q] = k++;
  let n = 0;
  for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = n++;
};
/** The permutation of the eight corner pieces, as its Lexicographic rank (0..40319). */
const getPerm = (a: number[], len: number): number => {
  let v = 0;
  for (let i = 0; i < len; i++) {
    let smaller = 0;
    for (let j = i + 1; j < len; j++) if (a[j] < a[i]) smaller++;
    v = v * (len - i) + smaller;
  }
  return v;
};
const setPerm = (a: number[], len: number, v: number): void => {
  const free: number[] = [];
  for (let i = 0; i < len; i++) free.push(i);
  const digit: number[] = new Array(len).fill(0);
  for (let i = len - 1; i >= 0; i--) { digit[i] = v % (len - i); v = ((v / (len - i)) | 0); }
  for (let i = 0; i < len; i++) a[i] = free.splice(digit[i], 1)[0];
};
const getSp = (ep: number[]): number => {
  const a = [ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8];
  return getPerm(a, 4);
};
const setSp = (ep: number[], v: number): void => {
  const a = new Array(4).fill(0);
  setPerm(a, 4, v);
  for (let i = 0; i < 4; i++) ep[8 + i] = 8 + a[i];
};

// ------------------------------------------------------------------ move tables

const T_TW = new Int32Array(N_TWIST * 18);
const T_FL = new Int32Array(N_FLIP * 18);
const T_SL = new Int32Array(N_SLICE * 18);
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const T_CP = new Int32Array(N_PERM * 10);
const T_EP = new Int32Array(N_PERM * 10);
const T_SP = new Int32Array(N_SP * 10);
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const idx2 = new Int32Array(18);
for (let j = 0; j < 10; j++) idx2[MOVES2[j]] = j;

const NEXT1: Int8Array[] = (() => {
  const out: Int8Array[] = [];
  for (let last = 0; last <= 6; last++) {
    const list: number[] = [];
    for (let face = 0; face < 6; face++) {
      if (face === last || face === last - 3) continue;
      for (let p = 0; p < 3; p++) list.push(face * 3 + p);
    }
    out.push(Int8Array.from(list));
  }
  return out;
})();
const NEXT2: Int8Array[] = (() => {
  const out: Int8Array[] = [];
  for (let last = 0; last <= 6; last++) {
    const list: number[] = [];
    for (const m of MOVES2) {
      const face = (m / 3) | 0;
      if (face !== last && face !== last - 3) list.push(m);
    }
    out.push(Int8Array.from(list));
  }
  return out;
})();

function applyCorner(cp: number[], co: number[], m: Cubie): void {
  const ncp = cp.slice();
  const nco = co.slice();
  for (let i = 0; i < 8; i++) { ncp[i] = cp[m.cp[i]]; nco[i] = (co[m.cp[i]] + m.co[i]) % 3; }
  for (let i = 0; i < 8; i++) { cp[i] = ncp[i]; co[i] = nco[i]; }
}
function applyEdge(ep: number[], eo: number[], m: Cubie): void {
  const nep = ep.slice();
  const neo = eo.slice();
  for (let i = 0; i < 12; i++) { nep[i] = ep[m.ep[i]]; neo[i] = (eo[m.ep[i]] + m.eo[i]) % 2; }
  for (let i = 0; i < 12; i++) { ep[i] = nep[i]; eo[i] = neo[i]; }
}

const COMP: Cubie[] = [];
function buildComposites(): void {
  for (let m = 0; m < 18; m++) {
    const c = solvedCubie();
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) { applyCorner(c.cp, c.co, face); applyEdge(c.ep, c.eo, face); }
    COMP.push(c);
  }
}

function buildMoveTables(): void {
  buildComposites();
  const co = new Array(8).fill(0);
  const cp0 = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = 0; i < N_TWIST; i++) {
    setTwist(co, i);
    for (let m = 0; m < 18; m++) {
      const c = co.slice();
      const p = cp0.slice();
      applyCorner(p, c, COMP[m]);
      T_TW[i * 18 + m] = getTwist(c);
    }
  }
  const eo = new Array(12).fill(0);
  const ep0 = new Array(12).fill(0);
  for (let i = 0; i < N_FLIP; i++) {
    setFlip(eo, i);
    for (let m = 0; m < 18; m++) {
      const e = eo.slice();
      const p = ep0.slice();
      applyEdge(p, e, COMP[m]);
      T_FL[i * 18 + m] = getFlip(e);
    }
  }
  const eo0 = new Array(12).fill(0);
  for (let i = 0; i < N_SLICE; i++) {
    const base = new Array(12).fill(0);
    setSlice(base, i);
    for (let m = 0; m < 18; m++) {
      const p = base.slice();
      const e = eo0.slice();
      applyEdge(p, e, COMP[m]);
      T_SL[i * 18 + m] = getSlice(p);
    }
  }
  const co0 = new Array(8).fill(0);
  for (let i = 0; i < N_PERM; i++) {
    const a2 = new Array(8).fill(0);
    setPerm(a2, 8, i);
    const full = [a2[0], a2[1], a2[2], a2[3], a2[4], a2[5], a2[6], a2[7], 8, 9, 10, 11];
    for (let j = 0; j < 10; j++) {
      const m = MOVES2[j];
      const p = a2.slice();
      const c = co0.slice();
      applyCorner(p, c, COMP[m]);
      T_CP[i * 10 + j] = getPerm(p, 8);
      const ep = full.slice();
      const e = eo0.slice();
      applyEdge(ep, e, COMP[m]);
      T_EP[i * 10 + j] = getPerm(ep.slice(0, 8), 8);
    }
  }
  for (let i = 0; i < N_SP; i++) {
    const a2 = new Array(4).fill(0);
    setPerm(a2, 4, i);
    const full = [0, 1, 2, 3, 4, 5, 6, 7, a2[0] + 8, a2[1] + 8, a2[2] + 8, a2[3] + 8];
    for (let j = 0; j < 10; j++) {
      const ep = full.slice();
      const e = eo0.slice();
      applyEdge(ep, e, COMP[MOVES2[j]]);
      T_SP[i * 10 + j] = getSp(ep);
    }
  }
}

// ------------------------------------------------------------------ pruning tables

function bfs(size: number, nMoves: number, next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let frontier = Int32Array.from([0]);
  let depth = 0;
  let seen = 1;
  while (frontier.length > 0 && seen < size) {
    const nextFrontier: number[] = [];
    depth++;
    for (let f = 0; f < frontier.length; f++) {
      const i = frontier[f];
      for (let m = 0; m < nMoves; m++) {
        const j = next(i, m);
        if (table[j] === 255) { table[j] = depth; seen++; nextFrontier.push(j); }
      }
    }
    frontier = Int32Array.from(nextFrontier);
  }
  return table;
}

let P_TS: Uint8Array;
let P_TF: Uint8Array;
let P_FS: Uint8Array;
let P_CS: Uint8Array;
let P_ES: Uint8Array;

function buildPruning(): void {
  P_TS = bfs(N_TWIST * N_SLICE, 18, (i, m) => {
    const sl = i % N_SLICE;
    const tw = (i / N_SLICE) | 0;
    return T_TW[tw * 18 + m] * N_SLICE + T_SL[sl * 18 + m];
  });
  P_FS = bfs(N_FLIP * N_SLICE, 18, (i, m) => {
    const sl = i % N_SLICE;
    const fl = (i / N_SLICE) | 0;
    return T_FL[fl * 18 + m] * N_SLICE + T_SL[sl * 18 + m];
  });
  P_TF = bfs(N_TWIST * N_FLIP, 18, (i, m) => {
    const fl = i % N_FLIP;
    const tw = (i / N_FLIP) | 0;
    return T_TW[tw * 18 + m] * N_FLIP + T_FL[fl * 18 + m];
  });
  P_CS = bfs(N_PERM * N_SP, 10, (i, m) => {
    const sp = i % N_SP;
    const cp = (i / N_SP) | 0;
    return T_CP[cp * 10 + m] * N_SP + T_SP[sp * 10 + m];
  });
  P_ES = bfs(N_PERM * N_SP, 10, (i, m) => {
    const sp = i % N_SP;
    const ep = (i / N_SP) | 0;
    return T_EP[ep * 10 + m] * N_SP + T_SP[sp * 10 + m];
  });
}

function initTables(): void { buildMoveTables(); buildPruning(); }

// ------------------------------------------------------------------ the search

type Solver = {
  resume: (extra: number) => void;
  best: () => number[] | null;
  len: () => number;
  used: () => number;
};

function makeSolver(cube: Cubie): Solver {
  const path = new Int8Array(64);
  const startCp = cube.cp.slice();
  const startCo = cube.co.slice();
  const startEp = cube.ep.slice();
  const startEo = cube.eo.slice();
  const tw0 = getTwist(cube.co);
  const fl0 = getFlip(cube.eo);
  const sl0 = getSlice(cube.ep);
  let nodes = 0;
  let budget = 0;
  let bestMoves: number[] | null = null;
  let bestLen = 23;
  let d1 = 0;

  const GRID = 1 << 20;

  function phase2Coords(d: number): number[] {
    const cp = startCp.slice();
    const co = startCo.slice();
    const ep = startEp.slice();
    const eo = startEo.slice();
    for (let i = 0; i < d; i++) {
      const m = path[i];
      const face = BASIC[(m / 3) | 0];
      for (let k = 0; k <= m % 3; k++) { applyCorner(cp, co, face); applyEdge(ep, eo, face); }
    }
    return [getPerm(cp, 8), getPerm(ep.slice(0, 8), 8), getSp(ep)];
  }

  function phase2(depth: number, togo: number, cp: number, ep: number, sp: number, last: number): boolean {
    if (++nodes > budget) return false;
    const h = P_CS[cp * N_SP + sp] > P_ES[ep * N_SP + sp] ? P_CS[cp * N_SP + sp] : P_ES[ep * N_SP + sp];
    if (h > togo) return false;
    if (togo === 0) return true;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const j = idx2[m];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T_CP[cp * 10 + j], T_EP[ep * 10 + j], T_SP[sp * 10 + j], (m / 3) | 0)) return true;
      if (nodes > budget) return false;
    }
    return false;
  }

  function startPhase2(d1len: number): void {
    if (d1len >= bestLen) return;
    const c = phase2Coords(d1len);
    const cp = c[0];
    const ep = c[1];
    const sp = c[2];
    const h = P_CS[cp * N_SP + sp] > P_ES[ep * N_SP + sp] ? P_CS[cp * N_SP + sp] : P_ES[ep * N_SP + sp];
    if (d1len + h >= bestLen) return;
    const last = d1len === 0 ? 6 : (path[d1len - 1] / 3) | 0;
    for (let d2 = h; d1len + d2 < bestLen; d2++) {
      if (phase2(d1len, d2, cp, ep, sp, last)) {
        bestLen = d1len + d2;
        bestMoves = Array.from(path.subarray(0, bestLen));
        return;
      }
      if (nodes > budget) return;
    }
  }

  function phase1(depth: number, togo: number, tw: number, fl: number, sl: number, last: number): void {
    if (++nodes > budget) return;
    const a = P_TS[tw * N_SLICE + sl];
    const b = P_FS[fl * N_SLICE + sl];
    if ((a > b ? a : b) > togo) return;
    if (P_TF[tw * N_FLIP + fl] > togo) return;
    if (togo === 0) {
      if (depth === 0 || !IN_MOVES2[path[depth - 1]]) startPhase2(depth);
      return;
    }
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T_TW[tw * 18 + m], T_FL[fl * 18 + m], T_SL[sl * 18 + m], (m / 3) | 0);
      if (nodes > budget) return;
    }
  }

  return {
    resume(extra: number): void {
      budget = nodes + extra;
      while (d1 < bestLen && d1 <= 22 && nodes <= budget) {
        const before = nodes;
        phase1(0, d1, tw0, fl0, sl0, 6);
        if (nodes > budget && nodes - before < 1) break;
        if (nodes > budget) break;
        d1++;
      }
    },
    best(): number[] | null { return bestMoves; },
    len(): number { return bestMoves === null ? 99 : bestLen; },
    used(): number { return nodes; },
  };
}

// ------------------------------------------------------------------ one run over the set

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Nodes of search the whole set may use, and the sizes the run gives out. Counted, never timed. */
const TOTAL_NODES = 500000000;
const FIRST_NODES = 300000;
const CHUNK = 1500000;



function main(): void {
  initTables();
  const ids = readdirSync(INPUT).filter((n) => /^i\d+$/.test(n)).sort();
  const solvers: Solver[] = [];
  const cubes: (Cubie | null)[] = [];
  for (const id of ids) {
    let cube: Cubie | null = null;
    try {
      cube = cubeFromFacelets(readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim());
    } catch (e) { cube = null; }
    cubes.push(cube);
    solvers.push(cube === null ? null as unknown as Solver : makeSolver(cube));
  }
  // Four fifths of the budget split evenly; the rest is held back for any cube the split left unanswered,
  // because an unanswered cube is worth nothing at all.
  const split = Math.floor((TOTAL_NODES * 4) / (5 * Math.max(1, solvers.length)));
  let held = TOTAL_NODES - split * solvers.length;
  for (let i = 0; i < solvers.length; i++) {
    if (solvers[i] === null) continue;
    solvers[i].resume(split);
  }
  for (let i = 0; i < solvers.length; i++) {
    if (solvers[i] === null || solvers[i].best() !== null || held <= 0) continue;
    const grant = Math.min(held, 250000000);
    const was = solvers[i].used();
    solvers[i].resume(grant);
    held -= solvers[i].used() - was;
  }
  for (let i = 0; i < ids.length; i++) {
    const moves = solvers[i] === null ? null : solvers[i].best();
    const text = moves === null ? '' : moves.map(MOVE_NAME).join(' ');
    mkdirSync(join(OUTPUT, ids[i]), { recursive: true });
    writeFileSync(join(OUTPUT, ids[i], 'solution.txt'), (text + '\n').slice(0, 1023));
  }
}

main();