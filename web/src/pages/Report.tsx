import { useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Home, RotateCcw, Video, Volume2 } from "lucide-react";
import { localize, pollStatus, type MedicalRecord, type StatusResponse } from "../lib/api";
import { getLanguage } from "../lib/languages";
import { rememberCall } from "../lib/peer";
import { speakOnce, stopSpeaking } from "../lib/speak";
import { Badge, Button, Card, Eyebrow, Spinner } from "../components/ui";
import LottiePlayer from "../components/LottiePlayer";

export default function Report() {
  const { callId = "" } = useParams();
  const [sp] = useSearchParams();
  const lang = getLanguage(sp.get("lang") || undefined);
  const [data, setData] = useState<StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [advice, setAdvice] = useState<string | null>(null);

  useEffect(() => {
    rememberCall(callId); // lets a doctor ring this patient from the dashboard while the page is open
    pollStatus(callId).then(setData).catch((e: Error) => setError(e.message));
    return () => stopSpeaking();
  }, [callId]);

  const record: MedicalRecord | null = data && typeof data.medical_record_details === "object" ? data.medical_record_details : null;
  const isEmergency = !!data && typeof data.emergency_details === "object" && !record;

  useEffect(() => {
    if (!record) return;
    let alive = true;
    localize(lang.code, record.ai_analysis, record.recommended_specialty).then((t) => {
      if (!alive) return;
      setAdvice(t);
      void speakOnce(t, lang);
    });
    return () => { alive = false; };
  }, [record?.call_id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isEmergency) return <Navigate to={`/emergency/${callId}?lang=${lang.code}`} replace />;
  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="text-lg font-semibold text-sky-950">{error}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={() => location.reload()}><RotateCcw className="size-4" /> Retry</Button>
          <Link to="/"><Button variant="outline">Home</Button></Link>
        </div>
      </div>
    );
  }
  if (!record) return <Spinner label="Preparing your report…" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Consultation report</Eyebrow>
          <h1 className="mt-1 text-3xl font-extrabold text-sky-950 sm:text-4xl">Your triage summary</h1>
        </div>
        <Badge tone="amber">AI summary, not a diagnosis</Badge>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-6">
          <Card className="overflow-hidden border-teal-200 bg-gradient-to-br from-teal-50 to-white p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-teal-700">{lang.ui.summaryTitle}</h2>
              <LottiePlayer name="DNA-Doctor" className="-mt-2 size-16 shrink-0" />
            </div>
            {advice ? (
              <p className="mt-3 break-words text-xl font-semibold leading-relaxed text-sky-950 sm:text-2xl">{advice}</p>
            ) : (
              <p className="mt-3 text-lg text-slate-400">Preparing advice in {lang.english}…</p>
            )}
            <Button className="mt-6" disabled={!advice} onClick={() => advice && void speakOnce(advice, lang)}>
              <Volume2 className="size-5" /> {lang.ui.replay}
            </Button>
          </Card>

          <Card className="flex items-start gap-4 p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sky-50 text-sky-600"><Video className="size-5" /></span>
            <div>
              <p className="font-bold text-sky-950">Want to talk to a doctor?</p>
              <p className="mt-0.5 text-sm text-slate-500">Keep this page open. A doctor can start a video call with you from the dashboard and you will see it ring here.</p>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-6">
            <h3 className="font-bold text-sky-950">Patient</h3>
            <dl className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-4 break-words text-sm">
              <div><dt className="text-slate-400">Name</dt><dd className="mt-0.5 font-semibold text-sky-950">{record.patient_information.name}</dd></div>
              <div><dt className="text-slate-400">Date</dt><dd className="mt-0.5 font-semibold text-sky-950">{record.patient_information.date}</dd></div>
              <div><dt className="text-slate-400">Duration</dt><dd className="mt-0.5 font-semibold text-sky-950">{record.patient_information.duration}</dd></div>
            </dl>
          </Card>
          <Card className="p-6">
            <h3 className="font-bold text-sky-950">Chief complaint</h3>
            <p className="mt-2 break-words leading-relaxed text-slate-700">{record.chief_complaint}</p>
            {record.reported_symptoms.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {record.reported_symptoms.map((s) => <Badge key={s} tone="sky">{s}</Badge>)}
              </div>
            )}
          </Card>
          <Card className="p-6">
            <h3 className="font-bold text-sky-950">AI analysis</h3>
            <p className="mt-2 break-words leading-relaxed text-slate-700">{record.ai_analysis}</p>
          </Card>
          <Card className="border-teal-200 bg-teal-50/60 p-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-teal-700">Recommended specialist</h3>
            <p className="mt-1 break-words text-2xl font-extrabold text-sky-950">{record.recommended_specialty}</p>
            <p className="mt-1 text-sm text-slate-500">Urgency: routine (not an emergency)</p>
          </Card>
        </div>
      </div>

      <div className="mt-10 flex flex-wrap justify-center gap-3">
        <Link to="/triage"><Button variant="outline"><RotateCcw className="size-4" /> New consultation</Button></Link>
        <Link to="/"><Button variant="ghost"><Home className="size-4" /> Home</Button></Link>
      </div>
    </div>
  );
}
