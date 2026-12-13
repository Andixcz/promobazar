"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import { cn } from "@/lib/utils";

export function ExpandableBrief({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;

    const measure = () => {
      setOverflows(el.scrollHeight > el.clientHeight + 1);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className="space-y-2.5">
      <p
        ref={ref}
        className={cn(
          "whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-zinc-200",
          !expanded && "line-clamp-6",
        )}
      >
        {text}
      </p>
      {overflows || expanded ? (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 text-xs font-medium text-cyan underline-offset-2 hover:underline"
        >
          {expanded ? (
            <>
              Skrýt zadání
              <ChevronUp className="size-3.5" aria-hidden />
            </>
          ) : (
            <>
              Zobrazit zadání
              <ChevronDown className="size-3.5" aria-hidden />
            </>
          )}
        </button>
      ) : null}
    </div>
  );
}
