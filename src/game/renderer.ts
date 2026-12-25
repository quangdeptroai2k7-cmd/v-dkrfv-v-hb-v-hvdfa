import { BLOCK_PALETTES, TITLE_BOARD_PATTERN } from './shapes';
import {
  BOARD_SIZE,
  type BoardGrid,
  type ClearPreview,
  type ColorId,
  type GamePhase,
  type TrayPiece,
} from './types';

export interface BoardMetrics {
  size: number;
  cellSize: number;
  gap: number;
  padding: number;
  boardX: number;
  boardY: number;
  rect: DOMRect | null;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  color: string;
  light: string;
  life: number;
  maxLife: number;
}

interface ClearingTile {
  r: number;
  c: number;
  color: ColorId;
  timer: number;
  duration: number;
  delay: number;
}

interface LineFlash {
  type: 'row' | 'col';
  index: number;
  color: string;
  timer: number;
  duration: number;
}

interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface PlacedAnim {
  r: number;
  c: number;
  timer: number;
  duration: number;
}

const PARTICLE_POOL_SIZE = 260;
const FLOATING_TEXT_POOL_SIZE = 20;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  if (w <= 0 || h <= 0) {
    ctx.beginPath();
    return;
  }
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class BoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 360;
  private height = 360;
  private dpr = 1;

  private metrics: BoardMetrics = {
    size: 360,
    cellSize: 40,
    gap: 4,
    padding: 12,
    boardX: 12,
    boardY: 12,
    rect: null,
  };

  private board: BoardGrid = [];
  private phase: GamePhase = 'title';
  private dragPiece: TrayPiece | null = null;
  private dragAnchor: { r: number; c: number } | null = null;
  private clearPreview: ClearPreview = { rows: [], cols: [] };

  private trauma = 0;
  private time = 0;
  private lastTimestamp = 0;
  private rafId: number | null = null;
  private reducedMotion = false;

  private particles: Particle[] = [];
  private particleCursor = 0;
  private floatingTexts: FloatingText[] = [];
  private textCursor = 0;
  private clearingTiles: ClearingTile[] = [];
  private lineFlashes: LineFlash[] = [];
  private placedAnims: PlacedAnim[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;

    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 6,
        rot: 0,
        vrot: 0,
        color: '#fff',
        light: '#fff',
        life: 0,
        maxLife: 1,
      });
    }

    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
      this.floatingTexts.push({
        active: false,
        x: 0,
        y: 0,
        vy: -55,
        text: '',
        color: '#fff',
        scale: 1,
        life: 0,
        maxLife: 0.9,
      });
    }

    this.resize();
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    const side = Math.min(this.width, this.height) - 2;
    const padding = Math.max(8, Math.round(side * 0.032));
    const gap = Math.max(3, Math.round(side * 0.011));
    const inner = side - padding * 2;
    const cellSize = (inner - gap * (BOARD_SIZE - 1)) / BOARD_SIZE;

    this.metrics = {
      size: side,
      cellSize,
      gap,
      padding,
      boardX: (this.width - side) / 2 + padding,
      boardY: (this.height - side) / 2 + padding,
      rect,
    };
  }

  public getMetrics(): BoardMetrics {
    this.metrics.rect = this.canvas.getBoundingClientRect();
    return this.metrics;
  }

  public setState(board: BoardGrid, phase: GamePhase): void {
    this.board = board;
    this.phase = phase;
  }

  public setDragPreview(
    piece: TrayPiece | null,
    anchor: { r: number; c: number } | null,
    clearPreview: ClearPreview
  ): void {
    this.dragPiece = piece;
    this.dragAnchor = anchor;
    this.clearPreview = clearPreview;
  }

  public clearEffects(): void {
    this.clearingTiles = [];
    this.lineFlashes = [];
    this.placedAnims = [];
    this.trauma = 0;
    for (const p of this.particles) p.active = false;
    for (const t of this.floatingTexts) t.active = false;
  }

  public getCellOrigin(r: number, c: number): { x: number; y: number } {
    return {
      x: this.metrics.boardX + c * (this.metrics.cellSize + this.metrics.gap),
      y: this.metrics.boardY + r * (this.metrics.cellSize + this.metrics.gap),
    };
  }

  public screenToAnchor(
    pieceCenterX: number,
    pieceCenterY: number,
    piece: TrayPiece
  ): { r: number; c: number } | null {
    const m = this.getMetrics();
    if (!m.rect) return null;

    const localX = pieceCenterX - m.rect.left;
    const localY = pieceCenterY - m.rect.top;
    const step = m.cellSize + m.gap;

    const pieceW = piece.shape.cols * m.cellSize + (piece.shape.cols - 1) * m.gap;
    const pieceH = piece.shape.rows * m.cellSize + (piece.shape.rows - 1) * m.gap;

    const topLeftX = localX - pieceW / 2;
    const topLeftY = localY - pieceH / 2;

    const approxCol = Math.round((topLeftX - m.boardX) / step);
    const approxRow = Math.round((topLeftY - m.boardY) / step);

    // Allow subtle magnetic forgiveness near board edges
    if (
      approxRow < -1 ||
      approxCol < -1 ||
      approxRow > BOARD_SIZE - piece.shape.rows + 1 ||
      approxCol > BOARD_SIZE - piece.shape.cols + 1
    ) {
      return null;
    }

    const r = Math.max(0, Math.min(BOARD_SIZE - piece.shape.rows, approxRow));
    const c = Math.max(0, Math.min(BOARD_SIZE - piece.shape.cols, approxCol));
    return { r, c };
  }

  public triggerPlaceFeedback(
    placedCells: Array<{ r: number; c: number }>,
    color: ColorId,
    cellPoints: number
  ): void {
    const palette = BLOCK_PALETTES[color];
    let cx = 0;
    let cy = 0;

    for (const cell of placedCells) {
      this.placedAnims.push({ r: cell.r, c: cell.c, timer: 0, duration: 0.2 });
      const pos = this.getCellOrigin(cell.r, cell.c);
      cx += pos.x + this.metrics.cellSize / 2;
      cy += pos.y + this.metrics.cellSize / 2;
    }

    if (placedCells.length > 0) {
      cx /= placedCells.length;
      cy /= placedCells.length;
      this.spawnText(cx, cy - this.metrics.cellSize * 0.25, `+${cellPoints}`, undefined, '#e2e8f0', 0.9);
      this.spawnBurst(cx, cy, palette.main, palette.light, Math.min(8, 3 + placedCells.length), 110);
    }

    this.addTrauma(0.22);
  }

  public triggerClearFeedback(
    clearedCells: Array<{ r: number; c: number; color: ColorId }>,
    clearedRows: number[],
    clearedCols: number[],
    accentColor: ColorId,
    totalMovePoints: number,
    linesCleared: number,
    streak: number,
    isAllClear: boolean
  ): void {
    const palette = BLOCK_PALETTES[accentColor];

    for (const r of clearedRows) {
      this.lineFlashes.push({
        type: 'row',
        index: r,
        color: palette.light,
        timer: 0,
        duration: 0.34,
      });
    }

    for (const c of clearedCols) {
      this.lineFlashes.push({
        type: 'col',
        index: c,
        color: palette.light,
        timer: 0,
        duration: 0.34,
      });
    }

    let sumX = 0;
    let sumY = 0;

    for (let i = 0; i < clearedCells.length; i++) {
      const cell = clearedCells[i];
      const cellPalette = BLOCK_PALETTES[cell.color];
      const pos = this.getCellOrigin(cell.r, cell.c);
      const cx = pos.x + this.metrics.cellSize / 2;
      const cy = pos.y + this.metrics.cellSize / 2;
      sumX += cx;
      sumY += cy;

      this.clearingTiles.push({
        r: cell.r,
        c: cell.c,
        color: cell.color,
        timer: 0,
        duration: 0.28,
        delay: Math.min(0.08, (i % 8) * 0.01),
      });

      this.spawnBurst(cx, cy, cellPalette.main, cellPalette.light, linesCleared >= 2 ? 7 : 5, 220);
    }

    if (clearedCells.length > 0) {
      const avgX = sumX / clearedCells.length;
      const avgY = sumY / clearedCells.length;

      let label = `+${totalMovePoints}`;
      let sub: string | undefined;
      let textColor = '#fde047';
      let scale = 1.15;

      if (isAllClear) {
        label = 'DỌN SẠCH!';
        sub = `+${totalMovePoints}`;
        textColor = '#6ee7b7';
        scale = 1.4;
      } else if (linesCleared >= 3) {
        label = `COMBO ×${linesCleared}!`;
        sub = `+${totalMovePoints}`;
        textColor = '#fb7185';
        scale = 1.38;
      } else if (linesCleared === 2) {
        label = 'COMBO ×2!';
        sub = `+${totalMovePoints}`;
        textColor = '#7dd3fc';
        scale = 1.28;
      } else if (streak >= 2) {
        label = `CHUỖI ×${streak}!`;
        sub = `+${totalMovePoints}`;
        textColor = '#fcd34d';
        scale = 1.22;
      }

      this.spawnText(avgX, avgY, label, sub, textColor, scale);
    }

    this.addTrauma(Math.min(0.85, 0.34 + linesCleared * 0.16));
  }

  private addTrauma(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    light: string,
    count: number,
    speed: number
  ): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const mag = speed * (0.35 + Math.random() * 0.85);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * this.metrics.cellSize * 0.45;
      p.y = y + (Math.random() - 0.5) * this.metrics.cellSize * 0.45;
      p.vx = Math.cos(angle) * mag;
      p.vy = Math.sin(angle) * mag - 45;
      p.size = Math.max(4, this.metrics.cellSize * (0.12 + Math.random() * 0.16));
      p.rot = Math.random() * Math.PI;
      p.vrot = (Math.random() - 0.5) * 10;
      p.color = color;
      p.light = light;
      p.life = 0;
      p.maxLife = 0.38 + Math.random() * 0.32;
    }
  }

  private spawnText(
    x: number,
    y: number,
    text: string,
    subtext: string | undefined,
    color: string,
    scale: number
  ): void {
    const t = this.floatingTexts[this.textCursor];
    this.textCursor = (this.textCursor + 1) % FLOATING_TEXT_POOL_SIZE;
    const clampedX = Math.max(66, Math.min(this.width - 66, x));
    const clampedY = Math.max(42, Math.min(this.height - 32, y));
    t.active = true;
    t.x = clampedX;
    t.y = clampedY;
    t.vy = -58;
    t.text = text;
    t.subtext = subtext;
    t.color = color;
    t.scale = scale;
    t.life = 0;
    t.maxLife = subtext ? 1.05 : 0.72;
  }

  private update(dt: number): void {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.6);

    for (let i = this.placedAnims.length - 1; i >= 0; i--) {
      const a = this.placedAnims[i];
      a.timer += dt;
      if (a.timer >= a.duration) this.placedAnims.splice(i, 1);
    }

    for (let i = this.clearingTiles.length - 1; i >= 0; i--) {
      const ct = this.clearingTiles[i];
      if (ct.delay > 0) {
        ct.delay -= dt;
      } else {
        ct.timer += dt;
        if (ct.timer >= ct.duration) this.clearingTiles.splice(i, 1);
      }
    }

    for (let i = this.lineFlashes.length - 1; i >= 0; i--) {
      const lf = this.lineFlashes[i];
      lf.timer += dt;
      if (lf.timer >= lf.duration) this.lineFlashes.splice(i, 1);
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.vy += 420 * dt;
      p.vx *= Math.pow(0.25, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }

    for (const t of this.floatingTexts) {
      if (!t.active) continue;
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.28, dt);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    // Decaying trauma^2 micro-shake
    const shake = this.trauma * this.trauma * 7.5;
    if (shake > 0.1) {
      const ox = (Math.random() - 0.5) * 2 * shake;
      const oy = (Math.random() - 0.5) * 2 * shake;
      ctx.translate(ox, oy);
    }

    const m = this.metrics;
    const frameX = (this.width - m.size) / 2;
    const frameY = (this.height - m.size) / 2;
    const frameRadius = Math.max(14, m.cellSize * 0.38);

    // Outer recessed board frame (drop shadow handled cleanly by CSS wrapper to prevent corner clipping)
    const frameGrad = ctx.createLinearGradient(frameX, frameY, frameX, frameY + m.size);
    frameGrad.addColorStop(0, '#1c2944');
    frameGrad.addColorStop(1, '#10182a');
    drawRoundedRect(ctx, frameX, frameY, m.size, m.size, frameRadius);
    ctx.fillStyle = frameGrad;
    ctx.fill();

    // Crisp outer rim
    drawRoundedRect(ctx, frameX + 0.75, frameY + 0.75, m.size - 1.5, m.size - 1.5, frameRadius);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Draw empty cell sockets
    const cellRadius = Math.max(5, m.cellSize * 0.19);
    const previewRowSet = new Set(this.clearPreview.rows);
    const previewColSet = new Set(this.clearPreview.cols);

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const pos = this.getCellOrigin(r, c);
        const checker = (r + c) % 2 === 0;
        drawRoundedRect(ctx, pos.x, pos.y, m.cellSize, m.cellSize, cellRadius);
        ctx.fillStyle = checker ? '#0d1526' : '#0f182c';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Highlight rows & columns that will clear if dropped now
    if (this.dragPiece && (previewRowSet.size > 0 || previewColSet.size > 0)) {
      const glowPalette = BLOCK_PALETTES[this.dragPiece.color];
      const pulse = 0.24 + Math.sin(this.time * 10) * 0.08;
      ctx.fillStyle = glowPalette.glow.replace(/[\d.]+\)$/, `${pulse})`);

      for (const r of previewRowSet) {
        const pos = this.getCellOrigin(r, 0);
        const rowW = BOARD_SIZE * m.cellSize + (BOARD_SIZE - 1) * m.gap;
        drawRoundedRect(ctx, pos.x - 2, pos.y - 2, rowW + 4, m.cellSize + 4, cellRadius + 2);
        ctx.fill();
      }
      for (const c of previewColSet) {
        const pos = this.getCellOrigin(0, c);
        const colH = BOARD_SIZE * m.cellSize + (BOARD_SIZE - 1) * m.gap;
        drawRoundedRect(ctx, pos.x - 2, pos.y - 2, m.cellSize + 4, colH + 4, cellRadius + 2);
        ctx.fill();
      }
    }

    // Draw board tiles (live pattern on title screen, real board during play)
    if (this.phase === 'title') {
      for (let i = 0; i < TITLE_BOARD_PATTERN.length; i++) {
        const [r, c, color] = TITLE_BOARD_PATTERN[i];
        const pos = this.getCellOrigin(r, c);
        const wave = 1 + Math.sin(this.time * 2.1 + r * 0.6 + c * 0.5) * 0.03;
        this.drawBevelTile(ctx, pos.x, pos.y, m.cellSize, color, wave, 0.92, false);
      }
    } else {
      const animMap = new Map<string, number>();
      for (const a of this.placedAnims) {
        const t = a.timer / a.duration;
        const scale = t < 0.35 ? 1 + Math.sin((t / 0.35) * Math.PI) * 0.1 : 1;
        animMap.set(`${a.r},${a.c}`, scale);
      }

      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const cell = this.board[r]?.[c];
          if (!cell) continue;
          const pos = this.getCellOrigin(r, c);
          const willClear = previewRowSet.has(r) || previewColSet.has(c);
          const tileColor = willClear && this.dragPiece ? this.dragPiece.color : cell;
          const scale = animMap.get(`${r},${c}`) ?? 1;
          this.drawBevelTile(ctx, pos.x, pos.y, m.cellSize, tileColor, scale, 1, willClear);
        }
      }
    }

    // Ghost placement preview for dragged piece
    if (this.phase === 'playing' && this.dragPiece && this.dragAnchor) {
      const shape = this.dragPiece.shape;
      for (let r = 0; r < shape.rows; r++) {
        for (let c = 0; c < shape.cols; c++) {
          if (shape.matrix[r][c] !== 1) continue;
          const br = this.dragAnchor.r + r;
          const bc = this.dragAnchor.c + c;
          const pos = this.getCellOrigin(br, bc);
          this.drawBevelTile(ctx, pos.x, pos.y, m.cellSize, this.dragPiece.color, 0.96, 0.42, false);
        }
      }
    }

    // Draw line clear energy flashes
    for (const lf of this.lineFlashes) {
      const progress = lf.timer / lf.duration;
      const alpha = Math.max(0, 1 - progress) * 0.65;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = lf.color;
      if (lf.type === 'row') {
        const pos = this.getCellOrigin(lf.index, 0);
        const rowW = BOARD_SIZE * m.cellSize + (BOARD_SIZE - 1) * m.gap;
        const h = m.cellSize * (1 - progress * 0.55);
        drawRoundedRect(ctx, pos.x, pos.y + (m.cellSize - h) / 2, rowW, h, cellRadius);
        ctx.fill();
      } else {
        const pos = this.getCellOrigin(0, lf.index);
        const colH = BOARD_SIZE * m.cellSize + (BOARD_SIZE - 1) * m.gap;
        const w = m.cellSize * (1 - progress * 0.55);
        drawRoundedRect(ctx, pos.x + (m.cellSize - w) / 2, pos.y, w, colH, cellRadius);
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw clearing tile shrink/pop animations
    for (const ct of this.clearingTiles) {
      if (ct.delay > 0) {
        const pos = this.getCellOrigin(ct.r, ct.c);
        this.drawBevelTile(ctx, pos.x, pos.y, m.cellSize, ct.color, 1.04, 1, true);
        continue;
      }
      const t = ct.timer / ct.duration;
      const scale = Math.max(0.01, (1 - t) * 1.08);
      const alpha = Math.max(0, 1 - t);
      const pos = this.getCellOrigin(ct.r, ct.c);
      this.drawBevelTile(ctx, pos.x, pos.y, m.cellSize, ct.color, scale, alpha, t < 0.35);
    }

    // Draw pooled particles
    for (const p of this.particles) {
      if (!p.active) continue;
      const t = p.life / p.maxLife;
      const alpha = Math.max(0, 1 - t * t);
      const size = p.size * (1 - t * 0.45);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = alpha;
      drawRoundedRect(ctx, -size / 2, -size / 2, size, size, Math.max(1.5, size * 0.25));
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.fillStyle = p.light;
      drawRoundedRect(ctx, -size * 0.3, -size * 0.3, size * 0.6, size * 0.28, 1);
      ctx.fill();
      ctx.restore();
    }

    // Draw floating score & combo callouts
    for (const t of this.floatingTexts) {
      if (!t.active) continue;
      const p = t.life / t.maxLife;
      const alpha = p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.8);
      const pop = p < 0.16 ? 0.7 + (p / 0.16) * 0.42 : 1.12 - Math.min(0.12, (p - 0.16) * 0.3);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(t.x, t.y);
      ctx.scale(pop * t.scale, pop * t.scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 22px "Outfit", "Be Vietnam Pro", sans-serif';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(7, 12, 22, 0.88)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);

      if (t.subtext) {
        ctx.font = '700 15px "Outfit", "Be Vietnam Pro", sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeText(t.subtext, 0, 21);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(t.subtext, 0, 21);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBevelTile(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    colorId: ColorId,
    scale: number,
    alpha: number,
    highlightBright: boolean
  ): void {
    const s = size * scale;
    if (s <= 0.5 || alpha <= 0.005) return;

    const p = BLOCK_PALETTES[colorId];
    const cx = x + size / 2;
    const cy = y + size / 2;
    const rx = cx - s / 2;
    const ry = cy - s / 2;
    const radius = Math.min(s / 2, s * 0.2);

    ctx.save();
    ctx.globalAlpha = alpha;

    // Main tile body
    const bodyGrad = ctx.createLinearGradient(rx, ry, rx, ry + s);
    bodyGrad.addColorStop(0, p.rim);
    bodyGrad.addColorStop(0.45, p.main);
    bodyGrad.addColorStop(1, p.dark);
    drawRoundedRect(ctx, rx, ry, s, s, radius);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Inner recessed bevel facet (scaled proportionally so shrinking tiles never invert)
    const inset = s >= 20 ? Math.max(2.5, s * 0.13) : s * 0.13;
    const facetSize = s - inset * 2;
    if (facetSize > 1) {
      const facetGrad = ctx.createLinearGradient(rx, ry + inset, rx, ry + s - inset);
      facetGrad.addColorStop(0, p.light);
      facetGrad.addColorStop(0.18, p.rim);
      facetGrad.addColorStop(0.85, p.main);
      facetGrad.addColorStop(1, p.dark);
      drawRoundedRect(
        ctx,
        rx + inset,
        ry + inset * 0.85,
        facetSize,
        facetSize,
        Math.min(facetSize / 2, radius * 0.6)
      );
      ctx.fillStyle = facetGrad;
      ctx.globalAlpha = alpha * 0.88;
      ctx.fill();
    }

    // Subtle top specular gleam
    const shineW = s - inset * 2.3;
    const shineH = Math.min(s * 0.16, shineW);
    if (shineW > 1 && shineH > 0.5) {
      drawRoundedRect(
        ctx,
        rx + inset * 1.15,
        ry + inset * 1.05,
        shineW,
        shineH,
        shineH * 0.5
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.fill();
    }

    // Line-clear imminent or active flash tint
    if (highlightBright) {
      drawRoundedRect(ctx, rx, ry, s, s, radius);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
      if (s > 2) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    } else if (s > 2) {
      drawRoundedRect(ctx, rx + 0.5, ry + 0.5, s - 1, s - 1, radius);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.restore();
  }
}
