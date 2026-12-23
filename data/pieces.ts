import type { PieceShape } from "@/types/game"

/**
 * Piece templates in spawn orientation, inside each shape's rotation box (I = 4×4, O = 2×2, others = 3×3).
 * Rotating inside the box keeps pieces turning in place; lib/engine/core.ts adds the wall kicks.
 * `row`/`col` is where the box spawns on the 10×20 board. `tile` is the CSS class in app/globals.css.
 */
export interface PieceTemplate {
  shape: PieceShape
  blocks: { row: number; col: number }[]
  box: number
  row: number
  col: number
  tile: string
}

export const PIECES: Record<PieceShape, PieceTemplate> = {
  I: {
    shape: "I",
    blocks: [
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 1, col: 3 },
    ],
    box: 4,
    row: -1,
    col: 3,
    tile: "tile-I",
  },
  O: {
    shape: "O",
    blocks: [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
    ],
    box: 2,
    row: 0,
    col: 4,
    tile: "tile-O",
  },
  T: {
    shape: "T",
    blocks: [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    box: 3,
    row: 0,
    col: 3,
    tile: "tile-T",
  },
  S: {
    shape: "S",
    blocks: [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
    ],
    box: 3,
    row: 0,
    col: 3,
    tile: "tile-S",
  },
  Z: {
    shape: "Z",
    blocks: [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    box: 3,
    row: 0,
    col: 3,
    tile: "tile-Z",
  },
  J: {
    shape: "J",
    blocks: [
      { row: 0, col: 0 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    box: 3,
    row: 0,
    col: 3,
    tile: "tile-J",
  },
  L: {
    shape: "L",
    blocks: [
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
    ],
    box: 3,
    row: 0,
    col: 3,
    tile: "tile-L",
  },
}

export const SHAPES: PieceShape[] = ["I", "O", "T", "S", "Z", "J", "L"]
