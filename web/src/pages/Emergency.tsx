import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Clock, MapPin, Phone, ShieldAlert, Truck } from "lucide-react";
import { getRequests, pollStatus, type DashboardRequest, type EmergencyRecord } from "../lib/api";
import { distanceKm, timeAgo } from "../lib/format";
import { rememberCall } from "../lib/peer";
import { Badge, Button, Card, Eyebrow, Spinner } from "../components/ui";
import LiveMap from "../components/LiveMap";
import LottiePlayer from "../components/LottiePlayer";

const DEFAULT_PATIENT = { latitude: 28.5494, longitude: 77.2588 };

function Active({ callId }: { callId: string }) {
  const [rec, setRec] = useState<EmergencyRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    rememberCall(callId);
    pollStatus(callId).then((s) => {
      if (typeof s.emergency_details === "object") setRec(s.emergency_details);
      else setError("No emergency record found for this consultation.");
    }).catch((e: Error) => setError(e.message));
  }, [callId]);

  const patient = rec?.patient ?? DEFAULT_PATIENT;
  const amb = rec?.driver ?? { latitude: DEFAULT_PATIENT.latitude + 0.02, longitude: DEFAULT_PATIENT.longitude + 0.02, name: "Ambulance Driver", status: "en route" };
  const eta = useMemo(() => Math.max(3, Math.round((distanceKm(patient, amb) / 30) * 60)), [patient, amb]);

  if (error) return <div className="mx-auto max-w-md px-4 py-20 text-center text-lg font-semibold text-sky-950">{error}</div>;
  if (!rec) return <Spinner label="Dispatching help…" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 md:py-10">
      <div className="sos-pulse mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-red-700">
        <ShieldAlert className="size-6 shrink-0" />
        <div>
          <p className="text-lg font-extrabold">Emergency detected: help is on the way</p>
          <p className="text-sm text-red-600/80">An alert was sent and an ambulance has been dispatched. Stay where you are and keep your phone with you.</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card className="h-[420px] overflow-hidden p-2 lg:h-[560px]">
          <LiveMap patient={patient} ambulance={amb} ambulanceLabel={`Ambulance (${amb.name})`} />
        </Card>

        <div className="space-y-5">
          <Card className="p-6">
            <div className="flex items-center gap-4">
              <LottiePlayer name="ambulancia" className="size-20 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-slate-500">Estimated arrival</p>
                <p className="text-4xl font-extrabold text-sky-950">~{eta} min</p>
              </div>
            </div>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex items-start gap-3"><Truck className="mt-0.5 size-4 text-teal-500" /><div><dt className="text-slate-400">Driver</dt><dd className="font-semibold text-sky-950">{amb.name} ({amb.status})</dd></div></div>
              <div className="flex items-start gap-3"><MapPin className="mt-0.5 size-4 text-teal-500" /><div><dt className="text-slate-400">Location</dt><dd className="font-semibold text-sky-950">{patient === DEFAULT_PATIENT ? "Location not available" : rec.patient.location}</dd></div></div>
              {rec.chief_complaint && <div className="flex items-start gap-3"><ShieldAlert className="mt-0.5 size-4 text-red-500" /><div><dt className="text-slate-400">Reported</dt><dd className="font-semibold text-sky-950">{rec.chief_complaint}</dd></div></div>}
            </dl>
          </Card>
          <a href="tel:112" className="flex h-16 items-center justify-center gap-3 rounded-2xl bg-red-600 text-xl font-extrabold text-white shadow-lg shadow-red-600/30 hover:bg-red-700">
            <Phone className="size-6" /> Call 112
          </a>
          <Link to="/" className="block"><Button variant="outline" className="w-full">I am safe</Button></Link>
          <p className="text-center text-xs text-slate-400">The ambulance position is simulated in this prototype.</p>
        </div>
      </div>
    </div>
  );
}

function Hub() {
  const [cases, setCases] = useState<DashboardRequest[]>([]);
  useEffect(() => { getRequests().then((r) => setCases(r.filter((c) => c.kind === "emergency").slice(0, 6))).catch(() => {}); }, []);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 md:py-16">
      <Eyebrow>Emergency</Eyebrow>
      <h1 className="mt-2 text-3xl font-extrabold text-sky-950 sm:text-4xl">If someone is in danger, call 112</h1>
      <p className="mt-3 max-w-xl text-slate-600">Describe what is happening to JeevanDhaara and it will alert help and show the ambulance on a map, or call the national emergency number right now.</p>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <a href="tel:112" className="flex h-24 items-center justify-center gap-3 rounded-3xl bg-red-600 text-2xl font-extrabold text-white shadow-lg shadow-red-600/30 hover:bg-red-700"><Phone className="size-7" /> Call 112</a>
        <Link to="/triage" className="flex h-24 items-center justify-center gap-3 rounded-3xl border-2 border-teal-300 bg-white text-xl font-extrabold text-sky-950 shadow-card hover:border-teal-500">Start triage by voice</Link>
      </div>
      {cases.length > 0 && (
        <div className="mt-12">
          <h2 className="font-bold text-sky-950">Recent emergency cases</h2>
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
            {cases.map((c) => (
              <Link key={c.call_id} to={`/emergency/${c.call_id}`} className="block min-w-0">
                <Card className="flex items-center justify-between gap-4 p-4 hover:border-red-200">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-sky-950">{c.name}</p>
                    <p className="truncate text-sm text-slate-500">{c.complaint}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-slate-400"><Clock className="size-3.5" />{timeAgo(c.created_at)}<Badge tone="red">SOS</Badge></span>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Emergency() {
  const { callId } = useParams();
  return callId ? <Active callId={callId} /> : <Hub />;
}
