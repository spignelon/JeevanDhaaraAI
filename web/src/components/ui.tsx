import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "outline" | "danger" | "ghost" | "soft" | "success";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-teal-500 text-white shadow-lg shadow-teal-500/25 hover:bg-teal-600 active:bg-teal-700",
  outline: "border border-sky-200 bg-white text-sky-900 hover:bg-sky-50",
  danger: "bg-red-600 text-white shadow-lg shadow-red-600/25 hover:bg-red-700",
  success: "bg-emerald-600 text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-700",
  ghost: "text-sky-800 hover:bg-sky-100",
  soft: "bg-teal-50 text-teal-700 hover:bg-teal-100",
};
const SIZES = { sm: "h-10 px-3.5 text-sm", md: "h-11 px-5 text-[15px]", lg: "h-14 px-7 text-lg" };

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: keyof typeof SIZES;
  loading?: boolean;
}

export function Button({ variant = "primary", size = "md", loading, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className = "", children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`rounded-3xl border border-sky-100 bg-white shadow-card ${className}`}>
      {children}
    </div>
  );
}

export function Badge({ tone = "teal", children }: { tone?: "teal" | "red" | "sky" | "slate" | "amber"; children: ReactNode }) {
  const tones = {
    teal: "bg-teal-50 text-teal-700",
    red: "bg-red-50 text-red-600",
    sky: "bg-sky-50 text-sky-700",
    slate: "bg-slate-100 text-slate-600",
    amber: "bg-amber-50 text-amber-700",
  };
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${tones[tone]}`}>{children}</span>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-600">{children}</p>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-sky-700">
      <Loader2 className="size-9 animate-spin text-teal-500" />
      {label && <p className="text-sm font-medium">{label}</p>}
    </div>
  );
}
