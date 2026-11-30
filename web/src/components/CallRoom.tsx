import { useEffect, useRef, useState } from "react";
import type { MediaConnection } from "peerjs";
import { Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import { createPeer, peerIdFor } from "../lib/peer";
import { Button } from "./ui";

interface Props {
  role: "doctor" | "patient";
  callId: string;
  incoming?: MediaConnection; // patient side: the call that was accepted
  onEnd: () => void;
}

/** Full-screen video call (PeerJS / WebRTC). The doctor dials jd-<call_id>; the patient answers. */
export default function CallRoom({ role, callId, incoming, onEnd }: Props) {
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let peer: ReturnType<typeof createPeer> | null = null;
    let call: MediaConnection | null = null;
    let cancelled = false;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
      } catch {
        setError("Camera and microphone permission are needed for a video call.");
        return;
      }
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
      setLocal(stream);

      const attach = (c: MediaConnection) => {
        call = c;
        c.on("stream", (s) => setRemote(s));
        c.on("close", () => endRef.current());
        c.on("error", () => setError("The call was interrupted."));
      };

      if (role === "patient" && incoming) {
        incoming.answer(stream);
        attach(incoming);
        return;
      }
      peer = createPeer();
      peer.on("open", () => attach(peer!.call(peerIdFor(callId), stream!)));
      peer.on("error", (e) => {
        setError(e.type === "peer-unavailable"
          ? "The patient is not online right now. Ask them to open JeevanDhaara, then try again."
          : "Could not connect the call. Please try again.");
      });
    })();

    return () => {
      cancelled = true;
      call?.close();
      peer?.destroy();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [role, callId, incoming]);

  useEffect(() => { if (localRef.current) localRef.current.srcObject = local; }, [local]);
  useEffect(() => { if (remoteRef.current) remoteRef.current.srcObject = remote; }, [remote]);
  useEffect(() => {
    if (!remote) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [remote]);

  const toggle = (kind: "audio" | "video") => {
    const on = kind === "audio" ? !micOn : !camOn;
    local?.getTracks().filter((t) => t.kind === kind).forEach((t) => (t.enabled = on));
    kind === "audio" ? setMicOn(on) : setCamOn(on);
  };
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-sky-950 text-white">
      <div className="flex items-center justify-between px-5 py-4">
        <div>
          <p className="text-sm font-semibold text-teal-300">{role === "doctor" ? "Calling the patient" : "Video call with your doctor"}</p>
          <p className="text-xs text-sky-200/70">{remote ? `${mm}:${ss}` : error ? "Not connected" : "Connecting…"}</p>
        </div>
      </div>
      <div className="relative flex-1 overflow-hidden">
        {remote ? (
          <video ref={remoteRef} autoPlay playsInline className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center px-6 text-center">
            {error ? (
              <div className="max-w-sm space-y-4">
                <p className="text-lg font-semibold">{error}</p>
                <Button variant="outline" onClick={onEnd}>Close</Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="mx-auto size-24 animate-pulse rounded-full bg-teal-500/30 ring-8 ring-teal-500/10" />
                <p className="text-sky-100">{role === "doctor" ? "Waiting for the patient to answer…" : "Connecting…"}</p>
              </div>
            )}
          </div>
        )}
        <video ref={localRef} autoPlay playsInline muted className="absolute bottom-4 right-4 h-36 w-28 short:h-28 short:w-20 rounded-2xl border-2 border-white/30 bg-black object-cover shadow-xl sm:h-44 sm:w-32" />
      </div>
      <div className="safe-bottom flex items-center justify-center gap-4 px-4 py-5">
        <button onClick={() => toggle("audio")} aria-label="Toggle microphone" className={`grid size-14 place-items-center rounded-full ${micOn ? "bg-white/15" : "bg-red-500"}`}>
          {micOn ? <Mic /> : <MicOff />}
        </button>
        <button onClick={() => toggle("video")} aria-label="Toggle camera" className={`grid size-14 place-items-center rounded-full ${camOn ? "bg-white/15" : "bg-red-500"}`}>
          {camOn ? <Video /> : <VideoOff />}
        </button>
        <button onClick={onEnd} aria-label="End call" className="grid h-14 w-20 place-items-center rounded-full bg-red-600">
          <PhoneOff />
        </button>
      </div>
    </div>
  );
}
