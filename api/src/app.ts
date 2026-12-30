// Builds the Express app: security headers, CORS, JSON parsing, routes, errors.
// Kept separate from index.ts so tests can import the app without starting a server.
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { corsOrigins } from "./env.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { adminRouter } from "./routes/admin.js";
import { adminExtrasRouter } from "./routes/admin-extras.js";
import { adminOrdersRouter } from "./routes/admin-orders.js";
import { adminRequestsRouter } from "./routes/admin-requests.js";
import { authRouter } from "./routes/auth.js";
import { contentRouter } from "./routes/content.js";
import { healthRouter } from "./routes/health.js";
import { menuRouter } from "./routes/menu.js";
import { publicRouter } from "./routes/public.js";
import { publicRequestsRouter } from "./routes/public-requests.js";
import { roomsRouter } from "./routes/rooms.js";
import { serveUploads } from "./lib/uploads.js";
import { lapseOldRequests } from "./services/lapsed.js";

export function createApp() {
  const app = express();
  // Render puts one proxy in front of the API; trust it so req.ip is the visitor's
  // address (used by the booking-form and login limits).
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser()); // reads the admin session cookie

  app.use("/health", healthRouter);
  app.use("/rooms", roomsRouter);
  app.use("/menu", menuRouter);
  app.use("/content", contentRouter);
  app.use("/uploads", ...serveUploads); // uploaded photos
  app.use("/public", publicRouter); // shapes for the public website
  app.use("/public", publicRequestsRouter); // bookings and enquiries from the website

  // Admin login. /admin/login, /admin/logout and /admin/me are aliases of /auth/*.
  app.use("/auth", authRouter);
  app.use("/admin", authRouter);
  app.use("/admin", lapseOldRequests); // marks unanswered room requests as expired
  app.use("/admin", adminRequestsRouter); // event enquiries (needs a session)
  app.use("/admin", adminOrdersRouter); // food orders
  app.use("/admin", adminExtrasRouter); // notifications, period lists, blocked seats, diagnostics
  app.use("/admin", adminRouter); // everything else under /admin needs a session

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
