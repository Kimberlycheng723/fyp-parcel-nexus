import "dotenv/config";

import { createServer } from "node:http";

import app from "./app.js";
import { initializeSocketServer } from "./realtime/socket.js";
import { startNotificationScheduler } from "./services/notificationScheduler.service.js";
import { startTracePhotoIndexer } from "./services/parcelTraceSimilar.service.js";
import { startCollectionVerificationScheduler } from "./services/collectionVerificationScheduler.service.js";

// A guessable signing secret would let anyone create valid sign-ins, so production refuses to start with one.
if (process.env.NODE_ENV === "production") {
  const secret = process.env.JWT_ACCESS_SECRET || "";
  if (secret.length < 32 || secret.startsWith("replace_with")) {
    console.error("JWT_ACCESS_SECRET must be a random value of at least 32 characters in production. Generate one with: openssl rand -hex 48");
    process.exit(1);
  }
}

const port = process.env.PORT || 5000;
const httpServer = createServer(app);

initializeSocketServer(httpServer);
startNotificationScheduler();
startCollectionVerificationScheduler();
startTracePhotoIndexer();

httpServer.listen(port, () => {
  console.log(`Parcel Nexus backend running on port ${port}`);
});
