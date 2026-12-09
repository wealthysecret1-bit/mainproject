"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A muted motion loop. It starts only from script, only on screen and only when
 * the visitor has not asked for reduced motion; without script the poster (the
 * film's final frame) stands in. A visible button pauses and resumes it.
 */
export function FilmLoop({ src, poster, label }: { src: string; poster: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [held, setHeld] = useState(false);
  const [canPlay, setCanPlay] = useState(false);
  const heldRef = useRef(false);
  heldRef.current = held;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    setCanPlay(!reduce.matches);
    if (reduce.matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !heldRef.current) v.play().catch(() => {});
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, []);

  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (held) v.play().catch(() => {});
    else v.pause();
    setHeld(!held);
  };

  return (
    <figure className="film">
      <div className="film-frame">
        <video ref={ref} src={src} poster={poster} muted loop playsInline preload="metadata" aria-label={label} width={1600} height={900} />
      </div>
      <figcaption>
        <span>{label}</span>
        {canPlay && (
          <button type="button" className="btn btn-small" onClick={toggle} aria-pressed={held}>
            {held ? "Play" : "Pause"}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
