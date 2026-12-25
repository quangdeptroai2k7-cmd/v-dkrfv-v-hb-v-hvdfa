import { BLOCK_PALETTES } from '../game/shapes';
import type { ColorId, PieceShape } from '../game/types';

interface PiecePreviewProps {
  shape: PieceShape;
  color: ColorId;
  cellSize: number;
  gap?: number;
  dimmed?: boolean;
  className?: string;
}

export function PiecePreview({
  shape,
  color,
  cellSize,
  gap = 3,
  dimmed = false,
  className = '',
}: PiecePreviewProps) {
  const palette = BLOCK_PALETTES[color];
  const width = shape.cols * cellSize + (shape.cols - 1) * gap;
  const height = shape.rows * cellSize + (shape.rows - 1) * gap;
  const radius = Math.max(3, cellSize * 0.2);
  const inset = Math.max(2, cellSize * 0.13);
  const shineH = Math.max(2.5, cellSize * 0.16);
  const gradId = `bp-${color}-${shape.id}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      style={{
        opacity: dimmed ? 0.35 : 1,
        filter: dimmed ? 'saturate(0.45)' : 'drop-shadow(0 6px 12px rgba(0, 0, 0, 0.38))',
      }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.rim} />
          <stop offset="48%" stopColor={palette.main} />
          <stop offset="100%" stopColor={palette.dark} />
        </linearGradient>
      </defs>
      {shape.matrix.map((row, r) =>
        row.map((val, c) => {
          if (val !== 1) return null;
          const x = c * (cellSize + gap);
          const y = r * (cellSize + gap);
          return (
            <g key={`${r}-${c}`}>
              <rect
                x={x}
                y={y}
                width={cellSize}
                height={cellSize}
                rx={radius}
                fill={`url(#${gradId})`}
              />
              <rect
                x={x + inset}
                y={y + inset * 0.85}
                width={cellSize - inset * 2}
                height={cellSize - inset * 2}
                rx={Math.max(2, radius * 0.58)}
                fill={palette.main}
                fillOpacity="0.88"
                stroke={palette.light}
                strokeOpacity="0.32"
                strokeWidth="0.8"
              />
              <rect
                x={x + inset * 1.15}
                y={y + inset * 1.05}
                width={cellSize - inset * 2.3}
                height={shineH}
                rx={shineH * 0.5}
                fill="rgba(255,255,255,0.34)"
              />
              <rect
                x={x + 0.5}
                y={y + 0.5}
                width={cellSize - 1}
                height={cellSize - 1}
                rx={radius}
                fill="none"
                stroke="rgba(255,255,255,0.18)"
                strokeWidth="1"
              />
            </g>
          );
        })
      )}
    </svg>
  );
}
