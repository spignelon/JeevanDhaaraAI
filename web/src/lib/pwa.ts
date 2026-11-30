import { useSyncExternalStore } from "react";

// Install prompt: Chrome/Edge on desktop and Android fire beforeinstallprompt early, so capture it at load time.
interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: InstallEvent | null = null;
let installed = typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallEvent; emit(); });
  window.addEventListener("appinstalled", () => { installed = true; deferred = null; emit(); });
}

export function useInstall() {
  const canInstall = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => !!deferred && !installed
  );
  return {
    canInstall,
    installed,
    install: async () => { if (!deferred) return; await deferred.prompt(); await deferred.userChoice; deferred = null; emit(); },
  };
}

export function registerServiceWorker() {
  // Production only: a service worker would serve stale modules during development.
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
  }
}
