"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, runCalculator, type CalculatorType, type Illustration } from "./api";

type State<O> =
  | { status: "loading"; result: Illustration<O> | null }
  | { status: "ready"; result: Illustration<O> }
  | { status: "error"; message: string; result: Illustration<O> | null };

/**
 * Calls the API whenever `body` changes, debounced so dragging a slider
 * stores one illustration, not dozens. Earlier in-flight requests are aborted.
 */
export function useCalculator<O>(type: CalculatorType, body: unknown, debounceMs = 450): State<O> {
  const key = JSON.stringify(body);
  const [state, setState] = useState<State<O>>({ status: "loading", result: null });
  const last = useRef<Illustration<O> | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: "loading", result: last.current });
    const t = setTimeout(() => {
      runCalculator<O>(type, JSON.parse(key), ctrl.signal)
        .then((result) => {
          last.current = result;
          setState({ status: "ready", result });
        })
        .catch((err: unknown) => {
          if ((err as Error).name === "AbortError") return;
          const message = err instanceof ApiError ? err.message : "Something went wrong.";
          setState({ status: "error", message, result: last.current });
        });
    }, debounceMs);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [type, key, debounceMs]);

  return state;
}
