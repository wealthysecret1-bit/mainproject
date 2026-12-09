import type { ReactNode } from "react";
import { formatIST, type Illustration } from "../lib/api";

/** Instrument header: the calculator's name and its status tag. */
export function InstHead({ name, tag, off = false }: { name: string; tag: string; off?: boolean }) {
  return (
    <div className="inst-head">
      <span>{name}</span>
      <span className={off ? "tag tag-off" : "tag"}>{tag}</span>
    </div>
  );
}

/** A labelled range with its value read out beside the name. */
export function Range({
  id,
  label,
  display,
  ...input
}: {
  id: string;
  label: string;
  display: ReactNode;
  min: number;
  max: number;
  step?: number;
  value: number | string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="rng" htmlFor={id}>
      <span className="rng-name">{label}</span>
      <output className="rng-val" htmlFor={id}>
        {display}
      </output>
      <input id={id} type="range" {...input} />
    </label>
  );
}

/** The foot of every result plate: disclaimer, error, and the stored reference. */
export function PlateFoot({
  r,
  fallback,
  error,
}: {
  r: Illustration<unknown> | null;
  fallback: string;
  error?: string;
}) {
  return (
    <div className="plate-foot">
      {error && (
        <p className="plate-error" role="alert">
          {error}
        </p>
      )}
      <p>{r ? r.labels[0] : fallback}</p>
      {r && (
        <p className="plate-ref">
          <span>Reference {r.id}</span>
          <span>{formatIST(r.computedAt)}</span>
        </p>
      )}
    </div>
  );
}

/** Assumptions, remaining labels and the formula version, for the full calculators. */
export function Assumptions({ r }: { r: Illustration<unknown> | null }) {
  if (!r) return null;
  return (
    <details className="inst-more">
      <summary>Assumptions and formula</summary>
      <ul>
        {[...r.assumptions, ...r.labels.slice(1), `Formula ${r.formulaId}, version ${r.formulaVersion}`].map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </details>
  );
}
