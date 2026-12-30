import { start } from "./app.js";
import { s3Storage } from "./storage.js";
const { MONGO_URI, APP_ORIGIN, AWS_REGION, S3_BUCKET } = process.env;
if (
  !MONGO_URI ||
  !AWS_REGION ||
  !S3_BUCKET ||
  !APP_ORIGIN ||
  new URL(APP_ORIGIN).origin !== APP_ORIGIN
)
  throw Error(
    "Set MONGO_URI, AWS_REGION, S3_BUCKET and APP_ORIGIN (no trailing slash)",
  );
if (
  !APP_ORIGIN.startsWith("https://") &&
  !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(APP_ORIGIN)
)
  throw Error("HTTPS required");
const app = await start({
  uri: MONGO_URI,
  origin: APP_ORIGIN,
  storage: s3Storage(S3_BUCKET, AWS_REGION),
  host: "0.0.0.0",
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => app.close());
