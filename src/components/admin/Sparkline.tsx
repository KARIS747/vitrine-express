import React from 'react';

const TONES = {
  green: '#0E9F6E',
  brass: '#D98E24',
  ink: '#10201B',
} as const;

interface SparklineProps {
  values: number[];
  label: string;
  tone?: keyof typeof TONES;
  className?: string;
}

export const Sparkline: React.FC<SparklineProps> = ({ values, label, tone = 'green', className }) => {
  const width = 100;
  const height = 32;
  const pad = 2;
  const safeValues = values.length > 0 ? values : [0];
  const max = Math.max(...safeValues, 1);
  const step = safeValues.length > 1 ? (width - pad * 2) / (safeValues.length - 1) : 0;
  const points = safeValues.map((value, index) => {
    const x = pad + index * step;
    const y = height - pad - (value / max) * (height - pad * 2);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const line = points.join(' ');
  const area = `${pad},${height - pad} ${line} ${width - pad},${height - pad}`;
  const color = TONES[tone];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
    >
      <polygon points={area} fill={color} opacity={0.14} />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};
