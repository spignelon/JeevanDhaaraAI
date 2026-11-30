import { Link } from "react-router-dom";
import { ArrowRight, AudioLines, BrainCircuit, Languages, MapPin, ShieldAlert, Stethoscope, Video } from "lucide-react";
import { Badge, Button, Card, Eyebrow } from "../components/ui";
import LottiePlayer from "../components/LottiePlayer";
import { LANGUAGES } from "../lib/languages";
import { useInstall } from "../lib/pwa";

const STEPS = [
  { icon: AudioLines, title: "Dictate or type", text: "Describe how you feel in your own language. Click the box and dictate with the Wispr Flow app on your computer, or just type, then press Send." },
  { icon: BrainCircuit, title: "It asks, you answer", text: "A local AI model asks a few short follow-up questions and speaks each one aloud: how long, how bad, where, fever or breathing trouble." },
  { icon: ShieldAlert, title: "Right help, fast", text: "Emergency: an ambulance is dispatched and shown on a live map. Otherwise you hear which doctor to see." },
];

const FEATURES = [
  { icon: Languages, title: "7 languages", text: "Hindi, Tamil, Bengali, Kannada, Telugu, Marathi and English, including mixed speech like Hinglish." },
  { icon: Stethoscope, title: "Doctor dashboard", text: "Structured English reports reach the doctor before the visit, with Emergency SOS cases first." },
  { icon: Video, title: "Video consultation", text: "A doctor can start a video call straight from a patient's record. No ids to type." },
  { icon: MapPin, title: "Live ambulance map", text: "Location is shared on an emergency and the ambulance is tracked toward the patient." },
];

export default function Home() {
  const { canInstall, install } = useInstall();
  return (
    <div>
      <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 md:pt-14">
        <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <Badge tone="teal"><AudioLines className="size-3.5" /> Voice-first healthcare</Badge>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-sky-950 sm:text-5xl lg:text-6xl">
              Tell us how you feel, <span className="text-teal-500">in your own language.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
              JeevanDhaara AI reads what you say or type, asks a few follow-up questions out loud, and either sends help or tells you which doctor to see.
              It runs on a local model, with no account and no API key.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/triage">
                <Button size="lg">Start Triage <ArrowRight className="size-5" /></Button>
              </Link>
              <Link to="/doctor">
                <Button size="lg" variant="outline"><Stethoscope className="size-5" /> Doctor dashboard</Button>
              </Link>
              {canInstall && <Button size="lg" variant="soft" onClick={install}>Install app</Button>}
            </div>
            <div className="mt-8 flex flex-wrap gap-2">
              {LANGUAGES.map((l) => (
                <Link key={l.code} to={`/triage?lang=${l.code}`} className="rounded-full border border-sky-200 bg-white px-4 py-1.5 text-sm font-bold text-sky-900 shadow-sm hover:border-teal-400 hover:bg-teal-50">
                  {l.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-br from-teal-100/70 via-sky-100 to-white blur-2xl" />
            <Card className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-white to-sky-50 p-4 sm:p-6">
              <LottiePlayer name="doctor" className="mx-auto aspect-[4/3] w-full max-w-lg" />
            </Card>
            <div className="absolute -bottom-4 left-4 rounded-2xl border border-sky-100 bg-white px-4 py-3 shadow-card sm:left-8">
              <p className="text-xs font-semibold text-slate-500">If it is serious</p>
              <p className="flex items-center gap-2 font-bold text-red-600"><ShieldAlert className="size-4" /> Ambulance alert in seconds</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <Eyebrow>How it works</Eyebrow>
        <h2 className="mt-2 text-3xl font-extrabold text-sky-950">A conversation, not a form</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <Card key={title} className="p-6">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-2xl bg-teal-50 text-teal-600"><Icon className="size-5" /></span>
                <span className="text-sm font-bold text-teal-600">Step {i + 1}</span>
              </div>
              <h3 className="mt-4 text-lg font-bold text-sky-950">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-600">{text}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-6xl px-4 sm:px-6">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <Card key={title} className="p-6">
              <Icon className="size-6 text-teal-500" />
              <h3 className="mt-3 font-bold text-sky-950">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
            </Card>
          ))}
        </div>
      </section>

      <footer className="mx-auto mt-20 max-w-6xl px-4 pb-6 text-center text-sm text-slate-500 sm:px-6">
        <p>JeevanDhaara AI is an intake and routing aid, not a diagnosis. In an emergency call <a href="tel:112" className="font-bold text-red-600">112</a>.</p>
        <p className="mt-1">Built by Pushpender Singh, Ujjawal Saini and Yashika Gupta.</p>
      </footer>
    </div>
  );
}
