import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Video } from "lucide-react";
import { getRequests, type DashboardRequest } from "../lib/api";
import CallRoom from "../components/CallRoom";
import { Button, Card, Eyebrow } from "../components/ui";

/** Doctor side of the video call: a short lobby, then the call. The patient answers on their open JeevanDhaara page. */
export default function Call() {
  const { callId = "" } = useParams();
  const nav = useNavigate();
  const [started, setStarted] = useState(false);
  const [rec, setRec] = useState<DashboardRequest | null>(null);
  useEffect(() => { getRequests().then((r) => setRec(r.find((x) => x.call_id === callId) ?? null)).catch(() => {}); }, [callId]);

  if (started) return <CallRoom role="doctor" callId={callId} onEnd={() => nav("/doctor")} />;
  return (
    <div className="mx-auto max-w-xl px-4 py-14 sm:px-6">
      <Link to="/doctor" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-sky-700 hover:text-teal-600"><ArrowLeft className="size-4" /> Dashboard</Link>
      <Card className="p-8 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-teal-50 text-teal-600"><Video className="size-8" /></span>
        <Eyebrow>Video consultation</Eyebrow>
        <h1 className="mt-2 text-2xl font-extrabold text-sky-950">{rec ? `Call ${rec.name}` : "Call the patient"}</h1>
        {rec && <p className="mt-2 break-words text-slate-600">{rec.complaint}</p>}
        <p className="mt-4 text-sm text-slate-500">The patient receives the call if JeevanDhaara is open on their device (their report page stays connected). Your browser will ask for camera and microphone access.</p>
        <Button size="lg" className="mt-7" onClick={() => setStarted(true)}><Video className="size-5" /> Start video call</Button>
      </Card>
    </div>
  );
}
