/**
 * A figure set like a departure board: each character sits in its own cell and
 * drops into place, left to right, whenever it changes. Unchanged characters
 * keep their key, so only the digits that moved animate. The whole figure is
 * one accessible string.
 */
export function Flap({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className ? `flap ${className}` : "flap"}>
      <span className="visually-hidden">{text}</span>
      <span className="flap-cells" aria-hidden="true">
        {Array.from(text).map((ch, i, all) => {
          const pos = all.length - i; // key from the right, so a new leading digit doesn't re-key the rest
          return (
            <span className="flap-cell" key={pos} style={{ ["--i" as string]: i }}>
              <span key={ch}>{ch}</span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
