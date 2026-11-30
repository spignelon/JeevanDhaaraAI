import { useSyncExternalStore } from "react";
import Peer from "peerjs";

/** The patient's peer id comes from the consultation id, so nobody has to type an id to start a video call. */
export const peerIdFor = (callId: string) => `jd-${callId}`;

const ICE = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];

/** Connects to the PeerJS server that nginx exposes at /peerjs (same origin, works over http and https). */
export function createPeer(id?: string): Peer {
  const secure = location.protocol === "https:";
  const opts = {
    host: location.hostname,
    port: Number(location.port) || (secure ? 443 : 80),
    path: "/peerjs",
    secure,
    config: { iceServers: ICE },
  };
  return id ? new Peer(id, opts) : new Peer(opts);
}

const KEY = "jd_active_call";
const EVENT = "jd-active-call";

export const activeCall = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** Remember the consultation this device belongs to, so a doctor can ring it. Wakes any listener right away. */
export function rememberCall(callId: string) {
  try { localStorage.setItem(KEY, callId); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVENT));
}

/** React hook: the active consultation id (null until a consultation exists on this device). */
export function useActiveCall(): string | null {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      window.addEventListener("storage", cb);
      return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
    },
    activeCall,
    () => null
  );
}
