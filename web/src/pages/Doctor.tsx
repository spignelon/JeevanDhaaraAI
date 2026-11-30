import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, Clock, FileText, MapPin, RefreshCw, Siren, Stethoscope, Video, X } from "lucide-react";
import { getRequests, type DashboardRequest } from "../lib/api";
import { timeAgo } from "../lib/format";
import { Badge, Button, Card, Eyebrow, Spinner } from "../components/ui";

type Filter = "all" | "sos" | "routine";

export default function Doctor() {
  const [items, setItems] = useState<DashboardRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try { setItems(await getRequests()); setError(null); }
    catch { setError("Could not reach the server."); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const visible = useMemo(
    () => (items ?? []).filter((r) => !hidden.includes(r.call_id) && (filter === "all" || (filter === "sos") === (r.kind === "emergency"))),
    [items, hidden, filter]
  );
  const sos = (items ?? []).filter((r) => r.kind === "emergency").length;
  const total = (items ?? []).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>For doctors</Eyebrow>
          <h1 className="mt-1 text-3xl font-extrabold text-sky-950 sm:text-4xl">Incoming consultations</h1>
          <p className="mt-1 text-slate-500">Emergency SOS cases always come first. Refreshes every 10 seconds.</p>
        </div>
        <Button variant="outline" onClick={() => void load()} loading={busy}><RefreshCw className="size-4" /> Refresh</Button>
      </div>

      <div className="mt-8 grid grid-cols-3 gap-2 sm:gap-4">
        <Card className="p-5"><p className="text-sm text-slate-500">All cases</p><p className="text-3xl font-extrabold text-sky-950">{total}</p></Card>
        <Card className="border-red-100 p-5"><p className="flex items-center gap-1.5 text-sm text-red-600"><Siren className="size-4" /> Emergency SOS</p><p className="text-3xl font-extrabold text-red-600">{sos}</p></Card>
        <Card className="p-5"><p className="flex items-center gap-1.5 text-sm text-teal-600"><Stethoscope className="size-4" /> Routine</p><p className="text-3xl font-extrabold text-teal-600">{total - sos}</p></Card>
      </div>

      <div className="mt-6 inline-flex rounded-2xl border border-sky-100 bg-white p-1 shadow-sm">
        {(["all", "sos", "routine"] as Filter[]).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-xl px-5 py-2.5 text-sm font-bold capitalize transition ${filter === f ? "bg-teal-500 text-white shadow" : "text-sky-800 hover:bg-sky-50"}`}>
            {f === "sos" ? "SOS" : f}
          </button>
        ))}
      </div>

      {items === null && !error && <Spinner label="Loading cases…" />}
      {error && <p className="mt-8 rounded-2xl bg-red-50 px-5 py-4 text-red-700">{error}</p>}
      {items && visible.length === 0 && (
        <Card className="mt-8 p-12 text-center">
          <Stethoscope className="mx-auto size-12 text-slate-300" />
          <p className="mt-3 text-lg font-bold text-sky-950">No cases yet</p>
          <p className="text-slate-500">Completed patient consultations appear here automatically.</p>
          <Link to="/triage" className="mt-5 inline-block"><Button>Try a consultation</Button></Link>
        </Card>
      )}

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-2">
        {visible.map((r) => {
          const sosCase = r.kind === "emergency";
          const expanded = open === r.call_id;
          return (
            <Card key={r.call_id} className={`p-5 ${sosCase ? "border-2 border-red-300" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`grid size-12 shrink-0 place-items-center rounded-full text-lg font-extrabold ${sosCase ? "bg-red-100 text-red-600" : "bg-sky-100 text-sky-700"}`}>{r.name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0">
                    <p className="truncate text-lg font-bold text-sky-950">{r.name}</p>
                    <p className="truncate text-sm text-slate-500">{sosCase ? "Ambulance dispatched" : r.specialty} · {r.language.toUpperCase()}</p>
                  </div>
                </div>
                {sosCase ? <span className="sos-pulse rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold text-white">SOS</span> : <Badge tone="teal">Routine</Badge>}
              </div>

              <p className="mt-4 break-words rounded-2xl bg-sky-50/70 px-4 py-3 text-slate-700"><span className="text-xs font-bold uppercase tracking-wide text-slate-400">Chief complaint</span><br />{r.complaint}</p>

              {expanded && (
                <div className="mt-3 space-y-2 rounded-2xl bg-sky-50/70 px-4 py-3 text-sm text-slate-700">
                  {r.symptoms.length > 0 && <div className="flex flex-wrap gap-2">{r.symptoms.map((s) => <Badge key={s} tone="sky">{s}</Badge>)}</div>}
                  {r.summary && <p className="break-words leading-relaxed">{r.summary}</p>}
                  {r.location && <p className="flex items-start gap-1.5 break-words"><MapPin className="mt-0.5 size-4 shrink-0 text-teal-500" /> <span className="min-w-0">{r.location}</span></p>}
                  <p className="break-all text-xs text-slate-400">ID {r.call_id}</p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-sm text-slate-400"><Clock className="size-4" /> {timeAgo(r.created_at)}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => setHidden((h) => [...h, r.call_id])} aria-label="Dismiss" className="grid size-10 place-items-center rounded-xl bg-red-50 text-red-500 hover:bg-red-100"><X className="size-4" /></button>
                  <Button size="sm" variant="outline" onClick={() => setOpen(expanded ? null : r.call_id)}>
                    <FileText className="size-4" /> Report {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  </Button>
                  {sosCase && <Link to={`/emergency/${r.call_id}`}><Button size="sm" variant="outline"><MapPin className="size-4" /> Map</Button></Link>}
                  <Link to={`/call/${r.call_id}`}><Button size="sm"><Video className="size-4" /> Video call</Button></Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
