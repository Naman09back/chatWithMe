import { MongoMemoryServer } from "mongodb-memory-server";
import { mkdirSync } from "node:fs";
import { start } from "./app.js";
mkdirSync(".data", { recursive: true });
const mongo = await MongoMemoryServer.create({
  instance: { dbPath: ".data", storageEngine: "wiredTiger" },
});
const app = await start({ uri: mongo.getUri("demo"), demo: true });
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, async () => {
    await app.close();
    await mongo.stop();
  });
