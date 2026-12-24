import { cn } from "@/lib/utils";

/** The Orbit glyph. It takes the current text colour. */
export function OrbitGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("size-5", className)} aria-hidden="true">
      <circle cx="12" cy="12" r="3.4" fill="currentColor" />
      <path
        d="M12 3a9 9 0 0 1 9 9M12 21a9 9 0 0 1-9-9"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function OrbitMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-ink-contrast",
        className,
      )}
    >
      <OrbitGlyph className="size-[46%]" />
    </span>
  );
}

/** The round orange avatar that marks anything Orbit says. */
export function OrbitAvatar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "tile-orange flex size-10 shrink-0 items-center justify-center rounded-full text-white",
        className,
      )}
    >
      <OrbitGlyph className="size-1/2" />
    </span>
  );
}
