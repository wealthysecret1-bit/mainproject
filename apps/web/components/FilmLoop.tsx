"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A muted motion loop. It starts only from script, only on screen and only when
 * the visitor has not asked for reduced motion; without script the poster (the
 * film's final frame) stands in. A visible button pauses and resumes it.
 */
type Cut = { src: string; poster: string };

/** `wide` is the 16:9 cut; `tall` is the 4:5 cut phones get, so the figures stay readable. */
export function FilmLoop({ wide, tall, label }: { wide: Cut; tall: Cut; label: string }) {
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
      {/* Poster is the frame's background, so phones and desktops each get their own; preload="none" keeps it showing until play. */}
      <div className="film-frame" style={{ "--poster": `url(${wide.poster})`, "--poster-tall": `url(${tall.poster})` } as React.CSSProperties}>
        <video ref={ref} muted loop playsInline preload="none" aria-label={label}>
          <source src={tall.src} type="video/mp4" media="(max-width: 40rem)" />
          <source src={wide.src} type="video/mp4" />
        </video>
      </div>
      {/* The film carries its own note; the label stays on the video for screen readers. */}
      <div className="film-ctl">
        {canPlay && (
          <button type="button" className="btn btn-small" onClick={toggle} aria-pressed={held}>
            {held ? "Play" : "Pause"}
          </button>
        )}
      </div>
    </figure>
  );
}
