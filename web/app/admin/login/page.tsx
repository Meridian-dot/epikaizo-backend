// web/app/admin/login/page.tsx  ->  /admin/login
"use client";
import Image from "next/image";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { login } from "@/lib/admin-api";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/use-load";
import { Button, ErrorBox, Field, inputClass } from "@/components/admin/ui";
import { HotelDoodles } from "@/components/admin/HotelDoodles";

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
      <div className="text-center">
        <Image src="/logo.png" alt="Epikaizo Guest House" width={855} height={292} priority className="mx-auto h-auto w-64" />
        <h1 className="mt-3 font-display text-2xl text-[#3E160C]">Staff login</h1>
      </div>
      {error && <ErrorBox message={error} />}
      <Field label="Username">
        <input className={inputClass} autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} />
      </Field>
      <Field label="Password">
        <input className={inputClass} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="grid"><Button type="submit" busy={busy}>Log in</Button></div>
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

      {/* useSearchParams needs a Suspense wrapper in Next.js */}
      <Suspense>
        <LoginForm />
      </Suspense>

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
