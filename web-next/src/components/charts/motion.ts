import { useEffect, useState } from "react";

/**
 * Charts draw at once when they arrive and animate only what changes after: a
 * state toggled on the CFD, a series rescaling. "auto" is Recharts' own switch,
 * off under prefers-reduced-motion.
 */
export function useChangeMotion() {
  const [arrived, setArrived] = useState(false);
  // After the first paint, so the arrival itself never animates.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setArrived(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return {
    isAnimationActive: arrived ? ("auto" as const) : false,
    animationDuration: 320,
    animationEasing: "ease-out" as const,
  };
}
