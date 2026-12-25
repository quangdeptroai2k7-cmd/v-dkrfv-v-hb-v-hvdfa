import type { BlockPalette, ColorId, PieceShape } from './types';

export const BLOCK_PALETTES: Record<ColorId, BlockPalette> = {
  coral: {
    id: 'coral',
    main: '#F43F5E',
    light: '#FDA4AF',
    dark: '#BE123C',
    rim: '#FB7185',
    glow: 'rgba(244, 63, 94, 0.55)',
  },
  amber: {
    id: 'amber',
    main: '#F97316',
    light: '#FDBA74',
    dark: '#C2410C',
    rim: '#FB923C',
    glow: 'rgba(249, 115, 22, 0.55)',
  },
  gold: {
    id: 'gold',
    main: '#EAB308',
    light: '#FEF08A',
    dark: '#A16207',
    rim: '#FACC15',
    glow: 'rgba(234, 179, 8, 0.5)',
  },
  emerald: {
    id: 'emerald',
    main: '#10B981',
    light: '#6EE7B7',
    dark: '#047857',
    rim: '#34D399',
    glow: 'rgba(16, 185, 129, 0.55)',
  },
  sky: {
    id: 'sky',
    main: '#0EA5E9',
    light: '#7DD3FC',
    dark: '#0369A1',
    rim: '#38BDF8',
    glow: 'rgba(14, 165, 233, 0.55)',
  },
  indigo: {
    id: 'indigo',
    main: '#6366F1',
    light: '#A5B4FC',
    dark: '#4338CA',
    rim: '#818CF8',
    glow: 'rgba(99, 102, 241, 0.55)',
  },
  plum: {
    id: 'plum',
    main: '#A855F7',
    light: '#D8B4FE',
    dark: '#7E22CE',
    rim: '#C084FC',
    glow: 'rgba(168, 85, 247, 0.55)',
  },
  teal: {
    id: 'teal',
    main: '#14B8A6',
    light: '#5EEAD4',
    dark: '#0F766E',
    rim: '#2DD4BF',
    glow: 'rgba(20, 184, 166, 0.55)',
  },
};

export const COLOR_IDS: ColorId[] = [
  'coral',
  'amber',
  'gold',
  'emerald',
  'sky',
  'indigo',
  'plum',
  'teal',
];

function defineShape(
  id: string,
  name: string,
  matrix: number[][],
  weight: number,
  color: ColorId
): PieceShape {
  const rows = matrix.length;
  const cols = matrix[0].length;
  let cellCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (matrix[r][c] === 1) cellCount++;
    }
  }
  return { id, name, matrix, rows, cols, cellCount, weight, color };
}

export const PIECE_LIBRARY: PieceShape[] = [
  // Single & Dominoes
  defineShape('dot', 'Khối đơn 1×1', [[1]], 5, 'gold'),
  defineShape('domino_h', 'Thanh ngang 1×2', [[1, 1]], 7, 'sky'),
  defineShape('domino_v', 'Thanh dọc 2×1', [[1], [1]], 7, 'sky'),

  // Triominoes
  defineShape('tri_h', 'Thanh ngang 1×3', [[1, 1, 1]], 9, 'teal'),
  defineShape('tri_v', 'Thanh dọc 3×1', [[1], [1], [1]], 9, 'teal'),
  defineShape('tri_l1', 'Góc nhỏ 3 ô', [[1, 0], [1, 1]], 7, 'amber'),
  defineShape('tri_l2', 'Góc nhỏ 3 ô', [[0, 1], [1, 1]], 7, 'amber'),
  defineShape('tri_l3', 'Góc nhỏ 3 ô', [[1, 1], [1, 0]], 7, 'amber'),
  defineShape('tri_l4', 'Góc nhỏ 3 ô', [[1, 1], [0, 1]], 7, 'amber'),

  // Tetrominoes
  defineShape('quad_h', 'Thanh ngang 1×4', [[1, 1, 1, 1]], 7, 'indigo'),
  defineShape('quad_v', 'Thanh dọc 4×1', [[1], [1], [1], [1]], 7, 'indigo'),
  defineShape('sq_2x2', 'Hình vuông 2×2', [[1, 1], [1, 1]], 10, 'gold'),

  // L & J shapes
  defineShape('l_up', 'Chữ L 4 ô', [[1, 0], [1, 0], [1, 1]], 6, 'amber'),
  defineShape('l_down', 'Chữ L 4 ô', [[1, 1], [0, 1], [0, 1]], 6, 'amber'),
  defineShape('j_up', 'Chữ J 4 ô', [[0, 1], [0, 1], [1, 1]], 6, 'coral'),
  defineShape('j_down', 'Chữ J 4 ô', [[1, 1], [1, 0], [1, 0]], 6, 'coral'),
  defineShape('l_side1', 'Chữ L ngang', [[1, 1, 1], [1, 0, 0]], 6, 'coral'),
  defineShape('l_side2', 'Chữ L ngang', [[1, 1, 1], [0, 0, 1]], 6, 'coral'),
  defineShape('l_side3', 'Chữ L ngang', [[1, 0, 0], [1, 1, 1]], 6, 'amber'),
  defineShape('l_side4', 'Chữ L ngang', [[0, 0, 1], [1, 1, 1]], 6, 'amber'),

  // T shapes
  defineShape('t_down', 'Chữ T', [[1, 1, 1], [0, 1, 0]], 6, 'plum'),
  defineShape('t_up', 'Chữ T ngược', [[0, 1, 0], [1, 1, 1]], 6, 'plum'),
  defineShape('t_right', 'Chữ T phải', [[1, 0], [1, 1], [1, 0]], 5, 'plum'),
  defineShape('t_left', 'Chữ T trái', [[0, 1], [1, 1], [0, 1]], 5, 'plum'),

  // S & Z shapes
  defineShape('s_h', 'Chữ S ngang', [[0, 1, 1], [1, 1, 0]], 5, 'emerald'),
  defineShape('z_h', 'Chữ Z ngang', [[1, 1, 0], [0, 1, 1]], 5, 'emerald'),
  defineShape('s_v', 'Chữ S dọc', [[1, 0], [1, 1], [0, 1]], 5, 'emerald'),
  defineShape('z_v', 'Chữ Z dọc', [[0, 1], [1, 1], [1, 0]], 5, 'emerald'),

  // Pentominoes & Large Blocks
  defineShape('five_h', 'Thanh ngang 1×5', [[1, 1, 1, 1, 1]], 5, 'coral'),
  defineShape('five_v', 'Thanh dọc 5×1', [[1], [1], [1], [1], [1]], 5, 'coral'),
  defineShape('sq_3x3', 'Hình vuông 3×3', [[1, 1, 1], [1, 1, 1], [1, 1, 1]], 4, 'sky'),
  defineShape('big_l1', 'Góc lớn 3×3', [[1, 0, 0], [1, 0, 0], [1, 1, 1]], 4, 'indigo'),
  defineShape('big_l2', 'Góc lớn 3×3', [[0, 0, 1], [0, 0, 1], [1, 1, 1]], 4, 'indigo'),
  defineShape('big_l3', 'Góc lớn 3×3', [[1, 1, 1], [1, 0, 0], [1, 0, 0]], 4, 'teal'),
  defineShape('big_l4', 'Góc lớn 3×3', [[1, 1, 1], [0, 0, 1], [0, 0, 1]], 4, 'teal'),
  defineShape('rect_2x3', 'Khối 2×3', [[1, 1, 1], [1, 1, 1]], 4, 'emerald'),
  defineShape('rect_3x2', 'Khối 3×2', [[1, 1], [1, 1], [1, 1]], 4, 'emerald'),
];

export const TOTAL_SHAPE_WEIGHT = PIECE_LIBRARY.reduce((sum, s) => sum + s.weight, 0);

/** Curated decorative pattern for the idle live board behind the title overlay. */
export const TITLE_BOARD_PATTERN: Array<[number, number, ColorId]> = [
  [1, 1, 'sky'], [1, 2, 'sky'], [2, 1, 'sky'], [2, 2, 'sky'],
  [1, 5, 'coral'], [1, 6, 'coral'], [2, 6, 'coral'],
  [3, 3, 'gold'], [3, 4, 'gold'], [4, 3, 'gold'], [4, 4, 'gold'],
  [4, 1, 'emerald'], [5, 1, 'emerald'], [5, 2, 'emerald'],
  [4, 6, 'plum'], [5, 5, 'plum'], [5, 6, 'plum'],
  [6, 2, 'amber'], [6, 3, 'amber'], [6, 4, 'amber'], [6, 5, 'amber'],
];
