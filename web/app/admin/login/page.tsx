// web/app/admin/login/page.tsx  ->  /admin/login
"use client";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { login } from "@/lib/admin-api";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/use-load";
import { Button, ErrorBox, Field, inputClass } from "@/components/admin/ui";
import { HotelDoodles } from "@/components/admin/HotelDoodles";
import { PARTNERS } from "@/lib/partners";

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();                       // stop the browser reloading the page
    setError("");
    setBusy(true);
    try {
      await login(username, password);
      // Only follow "next" if it points inside the admin area.
      router.replace(next && next.startsWith("/admin") ? next : "/admin");
    } catch (err) {
      if (err instanceof ApiError && err.code === "invalid_credentials") setError("Wrong username or password.");
      else setError(errorMessage(err));        // includes 429 too_many_attempts
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="relative w-full max-w-sm space-y-4 rounded-2xl border border-white/60 bg-white/95 p-6 shadow-xl backdrop-blur">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#B9942C]">Epikaizo Guesthouse</p>
        <h1 className="text-2xl font-bold text-[#3E160C]">Staff login</h1>
      </div>
      {error && <ErrorBox message={error} />}
      <Field label="Username">
        <input className={inputClass} autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} />
      </Field>
      <Field label="Password">
        <input className={inputClass} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Button type="submit" busy={busy}>Log in</Button>
      {process.env.NEXT_PUBLIC_USE_MOCKS === "true" && (
        <p className="text-sm text-stone-500">Practice mode: username tina (manager) or jeanite (staff), password password123.</p>
      )}
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#efe6d8] p-4">
      {/* Hotel doodles, like a chat-app wallpaper */}
      <HotelDoodles className="text-[#3E160C]/[0.13]" />

      {/* Meridian watermark: the "Meridian." wordmark from Meridian_Logo.docx, faint and tilted. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 flex select-none items-center justify-center opacity-[0.07]">
        <MeridianLogo className="-rotate-12 text-[22vw] sm:text-[16vw]" />
      </div>

      {/* useSearchParams needs a Suspense wrapper in Next.js */}
      <Suspense>
        <LoginForm />
      </Suspense>

      <section aria-label="Connected services" className="relative mt-8 w-full max-w-2xl text-center">
        <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-[#3E160C]/70">Connected services</p>
        <ul className="flex flex-wrap justify-center gap-2">
          {PARTNERS.map((p) => (
            <li key={p.name} title={p.status === "live" ? `${p.what} (connected)` : `${p.what} (planned)`}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm backdrop-blur ${p.status === "live" ? "border-[#3E160C]/20 bg-white/85 text-[#3E160C]" : "border-dashed border-[#3E160C]/25 bg-white/50 text-[#3E160C]/60"}`}>
              <span className={`h-2 w-2 rounded-full ${p.status === "live" ? "bg-green-600" : "bg-stone-400"}`} aria-hidden />
              <span className="font-medium">{p.name}</span>
              <span className="text-xs opacity-70">· {p.what}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-[#3E160C]/60">Green = in use now. Grey = planned.</p>
      </section>

      <p className="relative mt-6 flex items-center gap-2 text-xs text-[#3E160C]/70">
        Designed and built by <MeridianLogo className="text-base" />
      </p>
    </main>
  );
}

// Meridian's logo (from Meridian_Logo.docx): "Meridian" in bold Century Schoolbook,
// navy #1D3658, with a gold #CBA84D full stop. Drawn as text so it stays sharp at any size.
function MeridianLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-block font-bold leading-none ${className}`} style={{ fontFamily: '"Century Schoolbook", "TeX Gyre Schola", "New Century Schoolbook", Georgia, serif' }}>
      <span className="text-[#1D3658]">Meridian</span><span className="text-[#CBA84D]">.</span>
    </span>
  );
}
