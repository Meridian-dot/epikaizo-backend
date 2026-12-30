// Reads and checks environment variables once, at startup.
// If something required is missing, the API refuses to start and says what is wrong,
// instead of failing later with a confusing error.
import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
  // Comma-separated list of sites allowed to call the API, e.g. the Next.js app.
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  // Folder for uploaded photos (relative to api/). Not committed.
  UPLOAD_DIR: z.string().default("uploads"),
  // The API address browsers use, for photo links. Default: http://localhost:PORT
  PUBLIC_API_URL: z.union([z.literal(""), z.string().url()]).optional(),
  // Cloudinary account for photo storage, from the Cloudinary dashboard:
  // cloudinary://<api_key>:<api_secret>@<cloud_name>
  // Required on Render (its disk is wiped on every restart). Leave empty locally
  // to keep photos in UPLOAD_DIR instead.
  CLOUDINARY_URL: z.union([z.literal(""), z.string().startsWith("cloudinary://")]).optional(),
  // Set by Render itself: the service's https address. Used for photo links when PUBLIC_API_URL is empty.
  RENDER_EXTERNAL_URL: z.union([z.literal(""), z.string().url()]).optional(),
  // Booking emails, sent through Brevo (brevo.com). Emails are off until both BREVO_API_KEY
  // and EMAIL_FROM are set. EMAIL_FROM must be a sender verified in Brevo.
  BREVO_API_KEY: z.string().optional(),
  EMAIL_FROM: z.union([z.literal(""), z.string().email()]).optional(),
  // Who is told about new bookings, comma-separated. Empty = the email on the dashboard's Settings page.
  BOOKING_ALERT_EMAILS: z.string().optional(),
  // The dashboard's address, for the link in staff emails, e.g. https://admin.example.com
  DASHBOARD_URL: z.union([z.literal(""), z.string().url()]).optional(),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGIN.split(",").map((o) => o.trim());
