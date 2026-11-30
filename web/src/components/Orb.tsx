import { useEffect, useRef } from "react";
import { MessageCircle, Pause } from "lucide-react";

export type OrbState = "idle" | "thinking" | "speaking" | "finished";

interface Props {
  state: OrbState;
  size?: number;
  onClick?: () => void;
  /** Subscribe to microphone level updates (0..1). The orb sets a CSS variable directly, with no React re-renders. */
  levelSource?: { current: ((l: number) => void) | null };
}

export default function Orb({ state, size = 220, onClick, levelSource }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!levelSource) return;
    levelSource.current = (l) => ref.current?.style.setProperty("--lvl", String(l));
    return () => { levelSource.current = null; };
  }, [levelSource]);

  const icon =
    state === "speaking" ? (
      <div className="bars"><span /><span /><span /><span /><span /></div>
    ) : state === "thinking" ? (
      <div className="dots"><span /><span /><span /></div>
    ) : state === "finished" ? (
      <Pause className="size-12 text-white" />
    ) : (
      <MessageCircle className="size-12 text-white" />
    );

  return (
    <div
      ref={ref}
      className="orb"
      data-state={state}
      style={{ ["--s" as string]: `${size}px` }}
      onClick={onClick}
      role="button"
      aria-label={state === "speaking" ? "Tap to interrupt" : state}
    >
      <span className="orb-ring two" />
      <span className="orb-ring" />
      <span className="orb-core" />
      <div className="relative z-10">{icon}</div>
    </div>
  );
}
