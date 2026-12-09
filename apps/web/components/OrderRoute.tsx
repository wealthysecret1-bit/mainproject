"use client";

import { useEffect, useRef, useState } from "react";

export type Stage = { state: string; clause: string; lines: [string, string][] };

/**
 * One example order, pinned beside four numbered stages. As each stage reaches
 * the middle of the screen the receipt updates in place and the cobalt marker
 * moves along the route. Without script the receipt shows the last stage and
 * every stage is simply there.
 */
export function OrderRoute({ stages }: { stages: Stage[] }) {
  const last = stages.length - 1;
  const [active, setActive] = useState(last);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    setActive(0);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const i = refs.current.indexOf(e.target as HTMLLIElement);
          if (i >= 0) setActive(i);
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const s = stages[active] ?? stages[last]!;

  return (
    <div className="route">
      <div className="route-pin">
        <div className="receipt" data-ui>
          <div className="receipt-head">
            <span>Example order: digital gold</span>
            <span className="receipt-state" key={s.state}>
              {s.state}
            </span>
          </div>
          <dl className="receipt-lines" key={active}>
            {s.lines.map(([k, v]) => (
              <div className="receipt-line" key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="receipt-track">
            <ol aria-label="Stages">
              {stages.map((t, j) => (
                <li key={t.state} className={j <= active ? "is-done" : undefined} aria-current={j === active ? "step" : undefined}>
                  {t.state}
                </li>
              ))}
            </ol>
            <span className="receipt-marker" aria-hidden="true" style={{ transform: `translateX(${active * 100}%)` }} />
          </div>
        </div>
      </div>

      <ol className="route-stages" role="list">
        {stages.map((t, i) => (
          <li
            key={t.state}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className={i === active ? "route-stage is-active" : "route-stage"}
          >
            <h3>
              {i + 1}. {t.state}
            </h3>
            <p>{t.clause}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
