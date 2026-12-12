import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function RecordSleeve({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative isolate aspect-[1.32] w-full", className)}>
      <svg aria-hidden viewBox="0 0 200 200" className="absolute top-[3%] right-0 h-[94%] w-[71.2%] text-primary drop-shadow-md">
        <circle cx="100" cy="100" r="99" fill="#211c23" stroke="#484249" />
        <g fill="none" stroke="white" strokeWidth=".65">
          {Array.from({ length: 19 }, (_, i) => (
            <circle key={i} cx="100" cy="100" r={36 + i * 3.25} opacity={i % 5 === 3 ? .38 : .12} />
          ))}
          <path d="M156 44 A79 79 0 0 1 176 79 M44 156 A79 79 0 0 1 24 121" strokeWidth="34" opacity=".08" />
        </g>
        <circle cx="100" cy="100" r="32" fill="currentColor" />
        <circle cx="100" cy="100" r="27" fill="none" stroke="white" strokeOpacity=".6" />
        <circle cx="100" cy="100" r="5" fill="#211c23" />
      </svg>
      <div className="absolute inset-y-0 left-0 w-[75.76%] overflow-hidden rounded-[5%] bg-muted shadow-lg ring-1 ring-foreground/10">
        {children}
      </div>
    </div>
  );
}
