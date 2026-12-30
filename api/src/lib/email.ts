// Sends one email through Brevo's web API and records the result in email_log.
// A web API is used instead of SMTP because hosts often block the SMTP ports.
// Nothing here throws: an email problem must never break a booking.
import { db } from "../db/index.js";
import { emailLog } from "../db/schema.js";
import { env } from "../env.js";

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
export const SENDER_NAME = "Epikaizo Guest House";

export const emailsOn = () => Boolean(env.BREVO_API_KEY && env.EMAIL_FROM);

export type EmailKind = "staff_alert" | "guest_received" | "guest_decision";
export type Email = { kind: EmailKind; reference: string; to: string; subject: string; html: string; replyTo?: string };

export async function sendEmail(mail: Email): Promise<void> {
  if (!emailsOn()) return;
  let error = "";
  try {
    const res = await fetch(BREVO_URL, {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: SENDER_NAME, email: env.EMAIL_FROM },
        to: [{ email: mail.to }],
        ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {}),
        subject: mail.subject,
        htmlContent: mail.html,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      error = `${res.status} ${body?.message ?? res.statusText}`.slice(0, 300);
    }
  } catch (e) {
    error = e instanceof Error ? e.message.slice(0, 300) : "Unknown error";
  }
  if (error) console.error(`Email for ${mail.reference} (${mail.kind}) failed: ${error}`);
  await db
    .insert(emailLog)
    .values({ kind: mail.kind, reference: mail.reference, recipient: mail.to, subject: mail.subject, status: error ? "failed" : "sent", error })
    .catch((e) => console.error("Could not write to email_log:", e));
}
