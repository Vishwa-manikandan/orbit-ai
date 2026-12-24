/** Digits on a 5 by 7 grid, one string per row. */
const GLYPHS: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["01110", "10001", "00001", "00110", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
};

const DOT = 0.86;

/** A number drawn in square dots. It is read out as plain text. */
export function DotNumber({ value, className }: { value: number | null; className?: string }) {
  const text = value === null ? "-" : String(value);
  const digits = [...text];
  return (
    <svg
      role="img"
      aria-label={value === null ? "No number yet" : text}
      viewBox={`0 0 ${digits.length * 6 - 1} 7`}
      className={className}
      fill="currentColor"
    >
      {digits.flatMap((digit, position) =>
        GLYPHS[digit].flatMap((row, y) =>
          [...row].map((on, x) =>
            on === "1" ? (
              <rect
                key={`${position}-${x}-${y}`}
                x={position * 6 + x}
                y={y}
                width={DOT}
                height={DOT}
              />
            ) : null,
          ),
        ),
      )}
    </svg>
  );
}
