import React from 'react';

interface RingMeterProps {
  value: number;
  max: number;
  label: string;
  tone?: string;
  size?: number;
  stroke?: number;
  center?: React.ReactNode;
}

export const RingMeter: React.FC<RingMeterProps> = ({
  value,
  max,
  label,
  tone = '#0E9F6E',
  size = 44,
  stroke = 4,
  center,
}) => {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} role="img" aria-label={label}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#D6DCD2"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      {center ? (
        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold tabular-nums text-ledger-ink">
          {center}
        </span>
      ) : null}
    </div>
  );
};
