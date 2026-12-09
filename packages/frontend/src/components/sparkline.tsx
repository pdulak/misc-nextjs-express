interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  /** Native tooltip text */
  title?: string;
  className?: string;
}

/**
 * Tiny line chart scaled to its own max (so low-traffic rows still show their shape).
 * Inherits color via currentColor.
 */
export function Sparkline({ values, width = 150, height = 30, title, className }: SparklineProps) {
  if (values.length < 2) return null;

  // Keep the stroke inside the box
  const pad = 2;
  const max = Math.max(...values);
  const stepX = (width - pad * 2) / (values.length - 1);
  const toY = (v: number) => (max === 0 ? height - pad : height - pad - (v / max) * (height - pad * 2));
  const points = values.map((v, i) => [pad + i * stepX, toY(v)] as const);
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pad},${height - pad} ${line} ${width - pad},${height - pad}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role="img"
      aria-label={title}
    >
      {title && <title>{title}</title>}
      <polygon points={area} fill="currentColor" fillOpacity={0.12} />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
