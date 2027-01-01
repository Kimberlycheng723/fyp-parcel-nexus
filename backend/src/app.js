import cors from "cors";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import collectionPolicyRoutes from './routes/collectionPolicy.routes.js';
import condominiumInformationRoutes from './routes/condominiumInformation.routes.js';
import express from "express";
import helmet from "helmet";

import authRoutes from "./routes/auth.routes.js";
import auditRoutes from "./routes/audit.routes.js";
import chatbotRoutes from "./routes/chatbot.routes.js";
import courierRoutes from "./routes/courier.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import disputeRoutes from "./routes/dispute.routes.js";
import healthRoutes from "./routes/health.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import parcelRoutes from "./routes/parcel.routes.js";
import parcelPhotoRoutes from "./routes/parcelPhoto.routes.js";
import parcelTraceRoutes from "./routes/parcelTrace.routes.js";
import parcelRoomRoutes from "./routes/parcelRoom.routes.js";
import parcelCollectionRoutes from "./routes/parcelCollection.routes.js";
import parcelRegistrationRoutes from "./routes/parcelRegistration.routes.js";
import profileRoutes from "./routes/profile.routes.js";
import residentParcelRoutes from "./routes/residentParcel.routes.js";
import unitRoutes from "./routes/unit.routes.js";
import userRoutes from "./routes/user.routes.js";

const app = express();

// Behind a reverse proxy (Nginx in production), trust its forwarded client address so
// sign-in limits count each device separately. Left off when nothing sits in front.
if (/^\d+$/.test(process.env.TRUST_PROXY || '')) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// Only Parcel Nexus's own pages may call the API from a browser. Requests without an
// Origin (same-origin pages, health checks) are unaffected.
const allowedOrigins = new Set((process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',').map(origin => origin.trim().replace(/\/+$/, '')).filter(Boolean));

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      // Authenticated photo previews use browser-generated object URLs.
      imgSrc: ["'self'", "data:", "blob:"]
    }
  }
}));
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
  exposedHeaders: ["Content-Disposition"]
}));
// Apply the chatbot's smaller JSON limit before the shared parser consumes the body.
app.use("/api/chatbot", chatbotRoutes);
app.use(express.json({ limit: "2mb" }));
app.use("/uploads/parcels", parcelPhotoRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/audit-logs", auditRoutes);
app.use("/api/couriers", courierRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use('/api/issues', disputeRoutes);
app.use("/api/health", healthRoutes);
app.use("/api", notificationRoutes);
app.use("/api", parcelCollectionRoutes);
app.use("/api/parcels", parcelRoutes);
app.use("/api/parcel-trace", parcelTraceRoutes);
app.use("/api/parcel-rooms", parcelRoomRoutes);
app.use('/api/collection-policy', collectionPolicyRoutes);
app.use('/api/condominium-information', condominiumInformationRoutes);
app.use("/api/parcel-registration", parcelRegistrationRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/resident", residentParcelRoutes);
app.use("/api/units", unitRoutes);
app.use("/api/users", userRoutes);

// The shared-hosting package bundles the UI. Docker continues to serve it separately.
const frontendDirectory = fileURLToPath(new URL("../frontend-dist/", import.meta.url));
const frontendIndex = resolve(frontendDirectory, "index.html");
if (existsSync(frontendIndex)) {
  const serveFrontend = express.static(frontendDirectory, { index: false, redirect: false });
  app.use((req, res, next) => {
    if (/^\/(?:api|uploads|socket\.io)(?:\/|$)/.test(req.path)) return next();
    serveFrontend(req, res, next);
  });
  app.get("*", (req, res, next) => {
    if (/^\/(?:api|uploads|socket\.io|assets|\.[^/]*)(?:\/|$)/.test(req.path)
      || /\.[^/]+$/.test(req.path) || !req.accepts("html")) return next();
    res.set("Cache-Control", "no-cache");
    return res.sendFile(frontendIndex);
  });
}

app.use((req, res) => {
  res.status(404).json({
    message: "Route not found"
  });
});

app.use((error, req, res, next) => {
  // Log enough to find the cause without writing request bodies (passwords, personal data).
  console.error(`Unhandled error on ${req.method} ${req.originalUrl.split('?')[0]}:`, error);
  if (res.headersSent) return next(error);
  res.status(500).json({
    message: "Internal server error"
  });
});

export default app;
