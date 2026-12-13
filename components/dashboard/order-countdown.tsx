"use client";

import { useEffect, useState } from "react";

type Parts = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
};

function computeParts(targetMs: number, nowMs: number): Parts {
  const diff = Math.max(0, targetMs - nowMs);
  if (diff === 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, expired: false };
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function OrderCountdown({
  label,
  targetIso,
}: {
  label: string;
  targetIso: string;
}) {
  const targetMs = new Date(targetIso).getTime();
  const [parts, setParts] = useState<Parts | null>(null);

  useEffect(() => {
    const update = () => setParts(computeParts(targetMs, Date.now()));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  const cells = [
    { value: parts ? pad2(parts.days) : "--", unit: "Dny" },
    { value: parts ? pad2(parts.hours) : "--", unit: "Hod" },
    { value: parts ? pad2(parts.minutes) : "--", unit: "Min" },
    { value: parts ? pad2(parts.seconds) : "--", unit: "Sek" },
  ];

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-sm font-semibold text-white">{label}</p>
        {parts?.expired ? (
          <span className="text-xs font-medium text-error-soft">Po termínu</span>
        ) : null}
      </div>
      <div className="grid grid-cols-4 divide-x divide-white/[0.08] rounded-xl border border-white/[0.07] bg-void/60 py-2.5 text-center">
        {cells.map((cell) => (
          <div key={cell.unit} className="px-1">
            <p className="font-display text-lg font-bold tabular-nums text-white">
              {cell.value}
            </p>
            <p className="text-[11px] text-mist">{cell.unit}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
