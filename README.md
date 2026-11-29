# Rubik's cube solver

One program, `main.ts`, that answers every instance of a set in a single run: it reads `/input/<id>/cube.txt`
(a 54-letter facelet string in Kociemba's order, faces U R F D L B) and writes the moves that solve it, in the
half-turn metric, to `/output/<id>/solution.txt`.

## How it solves

Kociemba's two-phase algorithm, written from scratch for this bounty.

* Phase 1 drives the cube into the subgroup <U, D, R2, F2, L2, B2> with an IDA* over three coordinates — corner
  orientation (2187), edge orientation (2048) and the position of the four slice edges (495) — pruned by three
  distance tables over twist×slice, flip×slice and twist×flip.
* At every state in that subgroup the phase-2 coordinates (corner permutation, the eight U/D edges, the slice
  permutation) are read off, and phase 2 is an IDA* over the ten moves of the subgroup, pruned by two tables over
  corner-permutation×slice-permutation and U/D-edge-permutation×slice-permutation.
* Every phase-1 state found in the subgroup is tried, and each solution found shortens the length the search will
  accept, so the answer is the shortest solution the search reached.

The tables (about 11 MB) are built at start-up in roughly two seconds: the repository ships no lookup data, so the
entry stays small.

## Determinism

The search counts nodes, never the clock: the set is given a fixed number of nodes and the run stops on that count,
so two executions of the same set write the same bytes. Nothing is read but the input.

## Licence

MIT; see LICENSE.
