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
  size = 76,
  strokeWidth = 5,
  onClick,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 70
      ? '#0F766E'
      : clamped >= 45
        ? '#0D9488'
        : clamped >= 25
          ? '#D97706'
          : '#DC2626';

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col items-center gap-2 rounded-xl border border-transparent px-2 py-2.5 transition hover:border-[#E5E3DC] hover:bg-[#FAF9F6] focus:outline-none"
    >
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="#EAE7DF"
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
        <span className="font-mono-num absolute text-[13px] font-semibold text-zinc-900">
          {clamped}%
        </span>
      </div>
      <span className="line-clamp-1 max-w-[105px] text-center text-xs font-medium text-zinc-600 group-hover:text-zinc-950">
        {label}
      </span>
    </button>
  );
};
