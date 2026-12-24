import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { DotNumber } from "./dot-number";

const TICKS = 33;

/** A share from 0 to 1, drawn as a ruler with one tall tick. */
function Ruler({ share, label }: { share: number; label: string }) {
  const marker = Math.round(Math.min(1, Math.max(0, share)) * (TICKS - 1));
  return (
    <div role="img" aria-label={label} title={label} className="flex h-5 items-end justify-between">
      {Array.from({ length: TICKS }, (_, index) => (
        <span
          key={index}
          className={cn(
            "w-px bg-white",
            index === marker ? "h-5 w-0.5" : index % 4 === 0 ? "h-2.5 opacity-90" : "h-1.5 opacity-60",
          )}
        />
      ))}
    </div>
  );
}

const pill = "rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[#111214]";

export function StatTile({
  tone,
  href,
  title,
  value,
  status,
  detail,
  progress,
  progressLabel,
}: {
  tone: "green" | "orange";
  href: string;
  title: string;
  /** Null when there is nothing to count yet. */
  value: number | null;
  status: string;
  detail?: string;
  progress: number;
  progressLabel: string;
}) {
  return (
    <section
      className={cn(
        "relative col-span-1 flex min-h-52 flex-col rounded-3xl p-4 lg:col-span-3",
        tone === "green" ? "tile-green" : "tile-orange",
      )}
    >
      <div className="flex items-center justify-between">
        <h2 className={pill}>{title}</h2>
        <Link
          href={href}
          aria-label={`Open ${title.toLowerCase()}`}
          className="flex size-8 items-center justify-center rounded-full bg-white/90 text-[#111214] transition-colors after:absolute after:inset-0 after:rounded-3xl hover:bg-white"
        >
          <ArrowUpRight className="size-4" />
        </Link>
      </div>
      <div
        data-testid={`tile-${tone}`}
        className="flex flex-1 items-center justify-center py-3 text-white"
      >
        <DotNumber value={value} className="h-16 max-w-full sm:h-[88px]" />
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-center gap-1.5">
        <span className={pill}>{status}</span>
        {detail && (
          <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-[#111214]">
            {detail}
          </span>
        )}
      </div>
      <Ruler share={progress} label={progressLabel} />
    </section>
  );
}
