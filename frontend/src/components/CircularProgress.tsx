import React from 'react';

interface CircularProgressProps {
  value: number;
  label: string;
  size?: number;
  strokeWidth?: number;
  onClick?: () => void;
}

export const CircularProgress: React.FC<CircularProgressProps> = ({
  value,
  label,
  size = 82,
  strokeWidth = 7,
  onClick,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 70
      ? '#22C55E'
      : clamped >= 45
        ? '#10B981'
        : clamped >= 25
          ? '#F97316'
          : '#EF4444';

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col items-center gap-2 rounded-xl p-2 transition hover:bg-slate-50 focus:outline-none"
    >
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="#E2E8F0"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <span className="absolute text-sm font-bold text-slate-800">{clamped}%</span>
      </div>
      <span className="line-clamp-1 max-w-[100px] text-center text-xs font-medium text-slate-600 group-hover:text-slate-900">
        {label}
      </span>
    </button>
  );
};
