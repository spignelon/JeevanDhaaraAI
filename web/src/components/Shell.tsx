import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import type { MediaConnection } from "peerjs";
import { Download, Home, Mic, Phone, PhoneCall, ShieldAlert, Stethoscope } from "lucide-react";
import { useInstall } from "../lib/pwa";
import { createPeer, peerIdFor, useActiveCall } from "../lib/peer";
import CallRoom from "./CallRoom";
import { Button } from "./ui";

const NAV = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/triage", label: "Start Triage", icon: Mic },
  { to: "/doctor", label: "Doctor", icon: Stethoscope },
  { to: "/emergency", label: "Emergency", icon: ShieldAlert },
];

function InstallButton({ compact }: { compact?: boolean }) {
  const { canInstall, install } = useInstall();
  if (!canInstall) return null;
  return (
    <Button variant="soft" size="sm" onClick={install} aria-label="Install the app">
      <Download className="size-4" />
      {!compact && "Install app"}
    </Button>
  );
}

/** Patient side: after a consultation the page registers jd-<call_id>, so a doctor can ring it from the dashboard. */
function IncomingCall() {
  const callId = useActiveCall();
  const [ring, setRing] = useState<MediaConnection | null>(null);
  const [live, setLive] = useState<MediaConnection | null>(null);

  useEffect(() => {
    if (!callId) return;
    const peer = createPeer(peerIdFor(callId));
    peer.on("call", (c) => setRing(c));
    peer.on("disconnected", () => { try { peer.reconnect(); } catch { /* destroyed */ } });
    peer.on("error", () => { /* id already taken by another tab, or server briefly away: stay quiet */ });
    return () => peer.destroy();
  }, [callId]);

  if (live && callId) return <CallRoom role="patient" callId={callId} incoming={live} onEnd={() => { live.close(); setLive(null); }} />;
  if (!ring) return null;
  return (
    <div className="fixed inset-0 z-[75] grid place-items-center bg-sky-950/70 p-6 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-2xl">
        <div className="mx-auto mb-5 grid size-20 animate-pulse place-items-center rounded-full bg-teal-100 text-teal-600">
          <PhoneCall className="size-9" />
        </div>
        <h2 className="text-xl font-bold text-sky-900">Your doctor is calling</h2>
        <p className="mt-1 text-sm text-slate-500">Video call from the JeevanDhaara doctor dashboard</p>
        <div className="mt-7 flex gap-3">
          <Button variant="danger" className="flex-1" onClick={() => { ring.close(); setRing(null); }}>Decline</Button>
          <Button variant="success" className="flex-1" onClick={() => { setLive(ring); setRing(null); }}>Accept</Button>
        </div>
      </div>
    </div>
  );
}

export default function Shell() {
  const { pathname } = useLocation();
  const immersive = pathname.startsWith("/triage");
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-sky-100 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-3 sm:gap-6 sm:px-6">
          <Link to="/" className="shrink-0" aria-label="JeevanDhaara AI home">
            <img src="/logo.png" alt="JeevanDhaara AI" className="h-9 w-auto min-[380px]:h-11 sm:h-12" />
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex">
            {NAV.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `rounded-xl px-4 py-2 text-sm font-semibold transition ${isActive ? "bg-teal-50 text-teal-700" : "text-sky-800 hover:bg-sky-50"}`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <InstallButton compact />
            <a href="tel:112" className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-red-600 px-3 text-sm sm:gap-2 sm:px-4 font-bold text-white shadow-md shadow-red-600/25 hover:bg-red-700">
              <Phone className="size-4" /> Call 112
            </a>
          </div>
        </div>
      </header>

      <main className={immersive ? "pb-[4.5rem] md:pb-0" : "pb-24 md:pb-12"}>
        <Outlet />
      </main>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-sky-100 bg-white/95 backdrop-blur md:hidden">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${isActive ? "text-teal-600" : "text-sky-700/70"}`
            }
          >
            <Icon className="size-5" />
            {label}
          </NavLink>
        ))}
      </nav>
      <IncomingCall />
    </div>
  );
}
