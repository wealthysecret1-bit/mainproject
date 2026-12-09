"use client";

import { useId } from "react";

/** A choice set of square cells sharing borders (radios in flow, so no page jump). */
export function Choice<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className="seg">
      <legend>{legend}</legend>
      <div className="seg-cells">
        {options.map((o) => (
          <span className="seg-cell" key={o.value}>
            <input
              type="radio"
              id={`${id}-${o.value}`}
              name={id}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <label htmlFor={`${id}-${o.value}`}>{o.label}</label>
          </span>
        ))}
      </div>
    </fieldset>
  );
}
