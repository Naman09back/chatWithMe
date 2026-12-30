import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createServer } from "node:http";
import {
  randomUUID as id,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { MongoClient } from "mongodb";
import { Server } from "socket.io";
import { z } from "zod";
import { seed } from "./seed.js";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
const name = z.string().trim().min(1).max(40);
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(12).max(128),
});
const scope = z.object({ space: z.uuid(), room: z.string().max(80) });
const emojis = z.enum(["👍", "🔥", "💜", "👋", "😂", "🎉", "🙌", "❤️"]);
const requireThat = (condition, status = 403, message = "Access denied") => {
  if (!condition) throw Object.assign(Error(message), { status });
};
function failure(error) {
  if (error instanceof z.ZodError)
    return [400, "Check your input and try again."];
  if (error.code === 11000) return [409, "Already exists"];
  if (error.status >= 400 && error.status < 500)
    return [error.status, error.expose ? "Invalid request" : error.message];
  console.error(error.name, error.code);
  return [500, "Something went wrong. Try again."];
}

export async function start({
  uri,
  demo = false,
  storage,
  port = Number(process.env.PORT || 3000),
  host = "127.0.0.1",
  origin,
}) {
  const client = await new MongoClient(uri).connect();
  const db = client.db();
  const [users, sessions, spaces, messages, files, invites] = [
    "users",
    "sessions",
    "spaces",
    "messages",
    "files",
    "invites",
  ].map((n) => db.collection(n));
  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true, sparse: true }),
    spaces.createIndex({ members: 1 }),
    messages.createIndex({ space: 1, room: 1, time: -1, _id: -1 }),
    messages.createIndex({ file: 1 }, { unique: true, sparse: true }),
    ...[sessions, invites].map((c) =>
      c.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    ),
  ]);
  const app = express(),
    http = createServer(app);
  if (!demo && process.env.TRUST_PROXY_HOPS === "1") app.set("trust proxy", 1);
  const io = new Server(http, {
    maxHttpBufferSize: 16384,
    serveClient: false,
    allowRequest: (req, done) => done(null, req.headers.origin === origin),
  });
  const secure = origin?.startsWith("https:");
  const cookie = secure ? "__Host-chat" : "chat";
  const sid = (req) =>
    hash(
      req.headers.cookie
        ?.split("; ")
        .find((part) => part.startsWith(cookie + "="))
        ?.slice(cookie.length + 1) || "",
    );
  async function authenticate(req) {
    const session = await sessions.findOne({
      _id: sid(req),
      expires: { $gt: new Date() },
    });
    requireThat(session, 401, "Sign in to continue");
    return session;
  }
  const member = async (space, user) => {
    const ws = await spaces.findOne({
      _id: z.uuid().parse(space),
      members: user,
    });
    requireThat(ws);
    return ws;
  };
  async function access(input, user) {
    const { space, room } = scope.parse(input);
    const ws = await member(space, user);
    let recipients = ws.members;
    if (room.startsWith("dm:")) {
      recipients = room.slice(3).split(":");
      requireThat(
        recipients.length === 2 &&
          recipients.includes(user) &&
          recipients.every((u) => ws.members.includes(u)) &&
          recipients[0] < recipients[1],
      );
    } else requireThat(ws.channels.includes(room));
    return { filter: { space, room }, recipients };
  }
  const online = (user) => !!io.sockets.adapter.rooms.get(user)?.size;
  const notify = async (user) => {
    const all = await spaces.find({ members: user }).toArray();
    for (const ws of all)
      io.to(ws.members).emit("presence", {
        space: ws._id,
        user,
        online: online(user),
      });
  };
  io.use(async (socket, next) => {
    try {
      socket.data = await authenticate(socket.request);
      next();
    } catch {
      next(Error("Sign in to continue"));
    }
  });
  io.on("connection", (socket) => {
    const { user, expires, _id } = socket.data;
    socket.join([user, _id]);
    const timer = setTimeout(
      () => socket.disconnect(true),
      expires - Date.now(),
    );
    notify(user).catch(console.error);
    socket.on("disconnect", () => {
      clearTimeout(timer);
      notify(user).catch(console.error);
    });
    let count = 0,
      reset = 0;
    function event(key, fn) {
      socket.on(key, async (input, ack) => {
        if (typeof ack !== "function") return;
        try {
          if (Date.now() > reset) {
            count = 0;
            reset = Date.now() + 10000;
          }
          requireThat(++count <= 45, 429, "Slow down and try again");
          await authenticate(socket.request);
          const { filter, recipients } = await access(input, user);
          await fn(input, filter, recipients);
          ack({ ok: true });
        } catch (e) {
          ack({ error: failure(e)[1] });
        }
      });
    }
    event("typing", async (_, filter, recipients) =>
      socket.to(recipients).emit("typing", { ...filter, user }),
    );
    event("send", async (input, filter, recipients) => {
      const { text, file, reply } = z
        .object({
          text: z.string().trim().max(4000),
          file: z.uuid().optional(),
          reply: z.uuid().optional(),
        })
        .parse(input);
      requireThat(text || file, 400, "Write a message first");
      const message = {
        ...filter,
        _id: id(),
        author: user,
        time: new Date(),
        text,
        reactions: {},
      };
      if (reply) {
        const parent = await messages.findOne({ ...filter, _id: reply });
        requireThat(parent);
        message.reply = {
          author: parent.author,
          text: parent.text.slice(0, 100) || parent.attachment?.name || "Image",
        };
      }
      if (file) {
        const record = await files.findOne({ ...filter, _id: file, user });
        requireThat(record);
        requireThat(
          demo ? record.data : await storage.verified(record),
          400,
          "Incomplete upload",
        );
        message.file = file;
        message.attachment = { name: record.name, size: record.size };
      }
      await messages.insertOne(message);
      io.to(recipients).emit("message", message);
    });
    event("react", async (input, filter, recipients) => {
      const emoji = emojis.parse(input.emoji),
        path = "reactions." + emoji,
        prev = { $ifNull: ["$" + path, []] };
      const updated = await messages.findOneAndUpdate(
        { ...filter, _id: z.uuid().parse(input.id) },
        [
          {
            $set: {
              [path]: {
                $cond: [
                  { $in: [user, prev] },
                  { $setDifference: [prev, [user]] },
                  { $concatArrays: [prev, [user]] },
                ],
              },
            },
          },
        ],
        { returnDocument: "after" },
      );
      requireThat(updated);
      io.to(recipients).emit("reaction", updated);
    });
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          upgradeInsecureRequests: secure ? [] : null,
          connectSrc: ["'self'", ...(demo ? [] : ["https://*.amazonaws.com"])],
        },
      },
      strictTransportSecurity: secure || false,
    }),
  );

  app.get("/health", async (req, res) => {
    await db.command({ ping: 1 });
    res.json({ ok: true });
  });
  const api = express.Router();
  app.use("/api", api);
  const limit = (max, windowMs = 60000) =>
    rateLimit({
      windowMs,
      limit: max,
      message: { error: "Too many requests. Please wait." },
    });
  api.use(
    limit(300),
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (req.method !== "GET") requireThat(req.headers.origin === origin);
      next();
    },
    express.json({ limit: "16kb" }),
  );
  async function login(res, user) {
    const token = secret(),
      maxAge = 7 * 86400000;
    await sessions.insertOne({
      _id: hash(token),
      user,
      expires: new Date(Date.now() + maxAge),
    });
    res.cookie(cookie, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: !!secure,
      maxAge,
      path: "/",
    });
    res.json({ ok: true });
  }
  api.post("/auth/:action", limit(15, 900000), async (req, res) => {
    const action = req.params.action;
    if (demo && action === "demo") {
      const user = { _id: id(), name: "Alex Morgan" };
      await users.insertOne(user);
      await seed(db, user);
      return login(res, user._id);
    }
    const { email, password } = credentials.parse(req.body);
    if (action === "register") {
      const salt = secret(),
        digest = await derive(password, salt),
        user = {
          _id: id(),
          name: name.parse(req.body.name),
          email,
          salt,
          digest: digest.toString("hex"),
        };
      await users.insertOne(user);
      return login(res, user._id);
    }
    requireThat(action === "login", 404);
    const user = await users.findOne({ email });
    const digest = await derive(password, user?.salt || secret());
    requireThat(
      user && timingSafeEqual(digest, Buffer.from(user.digest, "hex")),
      401,
      "Invalid email or password",
    );
    return login(res, user._id);
  });
  api.get("/me", async (req, res) => {
    const session = await sessions.findOne({
      _id: sid(req),
      expires: { $gt: new Date() },
    });
    const user = session
      ? await users.findOne({ _id: session.user }, { projection: { name: 1 } })
      : null;
    res.json({
      demo,
      user,
      spaces: user
        ? await spaces
            .find({ members: user._id }, { projection: { name: 1 } })
            .toArray()
        : [],
    });
  });
  api.use(async (req, res, next) => {
    req.session = await authenticate(req);
    req.user = req.session.user;
    next();
  });
  api.post("/logout", async (req, res) => {
    await sessions.deleteOne({ _id: req.session._id });
    io.in(req.session._id).disconnectSockets();
    res.clearCookie(cookie, {
      secure: !!secure,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    res.json({ ok: true });
  });
  api.post("/spaces", limit(10), async (req, res) => {
    const ws = {
      _id: id(),
      owner: req.user,
      name: name.parse(req.body.name),
      members: [req.user],
      channels: ["general"],
    };
    await spaces.insertOne(ws);
    res.json(ws);
  });
  api.get("/spaces/:space", async (req, res) => {
    const ws = await member(req.params.space, req.user);
    const people = await users
      .find({ _id: { $in: ws.members } }, { projection: { name: 1 } })
      .toArray();
    people.sort(
      (a, b) => ws.members.indexOf(a._id) - ws.members.indexOf(b._id),
    );
    res.json({
      ...ws,
      members: people.map((u) => ({ ...u, online: online(u._id) })),
    });
  });
  api.post("/spaces/:space/channel", async (req, res) => {
    const ws = await member(req.params.space, req.user);
    const channel = z
      .string()
      .regex(/^[a-z0-9-]{1,30}$/)
      .parse(req.body.name);
    const result = await spaces.updateOne(
      {
        _id: ws._id,
        channels: { $ne: channel },
        "channels.99": { $exists: false },
      },
      { $push: { channels: channel } },
    );
    requireThat(result.modifiedCount, 409, "Channel exists or limit reached");
    io.to(ws.members).emit("refresh", ws._id);
    res.json({ ok: true });
  });
  api.post("/spaces/:space/remove", async (req, res) => {
    const ws = await member(req.params.space, req.user);
    const target = z.uuid().parse(req.body.user);
    requireThat(
      ws.owner === req.user &&
        target !== req.user &&
        ws.members.includes(target),
    );
    await spaces.updateOne({ _id: ws._id }, { $pull: { members: target } });
    io.to(target).emit("removed", ws._id);
    io.to(ws.members.filter((id) => id !== target)).emit("refresh", ws._id);
    res.json({ ok: true });
  });
  api.post("/spaces/:space/invite", limit(15), async (req, res) => {
    const ws = await member(req.params.space, req.user);
    requireThat(ws.owner === req.user);
    const code = secret();
    await invites.insertOne({
      _id: hash(code),
      space: ws._id,
      expires: new Date(Date.now() + 86400000),
    });
    res.json({ code });
  });
  api.post("/join", async (req, res) => {
    const invite = await invites.findOneAndDelete({
      _id: hash(z.string().length(64).parse(req.body.code)),
      expires: { $gt: new Date() },
    });
    requireThat(invite, 400, "Invite is invalid or expired");
    const ws = await spaces.findOneAndUpdate(
      { _id: invite.space, "members.99": { $exists: false } },
      { $addToSet: { members: req.user } },
      { returnDocument: "after" },
    );
    requireThat(ws, 409, "Workspace full");
    io.to(ws.members).emit("refresh", ws._id);
    res.json({ _id: ws._id });
  });
  api.get("/messages", async (req, res) => {
    const { filter } = await access(req.query, req.user);
    const { before, q, attachments } = z
      .object({
        before: z.uuid().optional(),
        q: z.string().max(80).optional(),
        attachments: z.literal("1").optional(),
      })
      .parse(req.query);
    if (before) {
      const last = await messages.findOne({ ...filter, _id: before });
      requireThat(last);
      filter.$or = [
        { time: { $lt: last.time } },
        { time: last.time, _id: { $lt: before } },
      ];
    }
    if (q)
      filter.text = {
        $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    if (attachments) filter.file = { $exists: true };
    res.json(
      (
        await messages
          .find(filter)
          .sort({ time: -1, _id: -1 })
          .limit(50)
          .toArray()
      ).reverse(),
    );
  });
  api.post("/files", limit(20), async (req, res) => {
    const { filter } = await access(req.body, req.user);
    const details = z
      .object({
        name: z
          .string()
          .regex(/^[\w .()-]{1,110}\.(png|jpe?g|pdf|txt|webp|csv|zip)$/i),
        size: z.int().min(1).max(10485760),
        type: z.enum([
          "image/png",
          "image/jpeg",
          "image/webp",
          "application/pdf",
          "text/plain",
          "text/csv",
          "application/zip",
          "application/x-zip-compressed",
        ]),
      })
      .parse(req.body);
    const file = {
      ...details,
      ...filter,
      _id: id(),
      user: req.user,
      created: new Date(),
    };
    const upload = demo
      ? {
          url: "/api/files/" + file._id,
          headers: { "Content-Type": "application/octet-stream" },
        }
      : await storage.prepare(file);
    await files.insertOne(file);
    res.json({ ...upload, id: file._id });
  });
  if (demo)
    api.put("/files/:id", express.raw({ limit: "10mb" }), async (req, res) => {
      requireThat(Buffer.isBuffer(req.body), 400, "File required");
      const result = await files.updateOne(
        {
          _id: req.params.id,
          user: req.user,
          size: req.body?.length,
          data: { $exists: false },
        },
        { $set: { data: req.body } },
      );
      requireThat(result.modifiedCount);
      res.json({ ok: true });
    });
  api.get("/files/:id", async (req, res) => {
    const file = await files.findOne({ _id: req.params.id });
    requireThat(file);
    const { filter } = await access(file, req.user);
    requireThat(await messages.findOne({ ...filter, file: file._id }));
    if (demo)
      return res
        .attachment(file.name)
        .type("application/octet-stream")
        .send(file.data.buffer);
    await storage.download(file, res);
  });
  app.use(express.static("dist"));
  app.use((err, req, res, next) => {
    const [code, error] = failure(err);
    res.status(code).json({ error });
  });
  await new Promise((resolve, reject) =>
    http.once("error", reject).listen(port, host, resolve),
  );
  origin ??= "http://127.0.0.1:" + http.address().port;
  console.log("ChatWithMe running at " + origin);
  return {
    origin,
    close: async () => {
      await new Promise((resolve) => io.close(resolve));
      await client.close();
    },
  };
}
