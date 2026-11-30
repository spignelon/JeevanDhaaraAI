import { useEffect, useRef } from "react";

/** Plays a Lottie animation from /anim/<name>.json with lottie-web's light (SVG-only) build, loaded on demand. */
export default function LottiePlayer({ name, className = "" }: { name: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    let anim: { destroy: () => void } | undefined;
    Promise.all([import("lottie-web/build/player/lottie_light"), fetch(`/anim/${name}.json`).then((r) => r.json())])
      .then(([mod, data]) => {
        if (!alive || !ref.current) return;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lottie = ((mod as any).default ?? mod) as any;
        anim = lottie.loadAnimation({ container: ref.current, renderer: "svg", loop: true, autoplay: true, animationData: data });
      })
      .catch(() => { /* a missing animation must never break the page */ });
    return () => { alive = false; anim?.destroy(); };
  }, [name]);
  return <div ref={ref} className={className} aria-hidden="true" />;
}
