import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { io } from "socket.io-client";
import { MongoMemoryServer } from "mongodb-memory-server";
import { start } from "../server/app.js";
import { dm } from "../src/api.js";
import { s3Storage } from "../server/storage.js";

test("workspace and conversation boundaries", { timeout: 60000 }, async (t) => {
  const db = await MongoMemoryServer.create();
  const app = await start({ uri: db.getUri("test"), demo: true, port: 0 });
  const cookies = {},
    connections = [];
  t.after(async () => {
    for (const s of connections) s.disconnect();
    await app.close();
    await db.stop();
  });
  const request = async (
    user,
    path,
    body,
    status = 200,
    origin = app.origin,
  ) => {
    const res = await fetch(app.origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Cookie: cookies[user] || "",
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, path);
    if (res.headers.has("set-cookie"))
      cookies[user] = res.headers.get("set-cookie").split(";")[0];
    return res.json();
  };
  const ids = {};
  for (const name of ["Alice", "Bob", "Carol", "Dave"]) {
    const data = {
      name,
      email: name + "@example.org",
      password: "A long password 123",
    };
    await request(name, "auth/register", data);
    ids[name] = (await request(name, "me")).user._id;
  }
  const space = (await request("Alice", "spaces", { name: "Team" }))._id;
  const base = "spaces/" + space;
  const general = { space, room: "general" },
    history = "messages?" + new URLSearchParams(general);
  await t.test("anonymous and cross-origin requests are rejected", async () => {
    await request("guest", base, undefined, 401);
    await request(
      "Alice",
      base + "/channel",
      { name: "test" },
      403,
      "https://example.com",
    );
  });
  await t.test("only owners issue single-use invitations", async () => {
    for (const user of ["Bob", "Carol"]) {
      const invite = await request("Alice", base + "/invite", {});
      await request(user, "join", invite);
      await request("Dave", "join", invite, 400);
    }
    await request("Bob", base + "/invite", {}, 403);
    await request("Dave", base, undefined, 403);
  });
  const connect = async (user) => {
    const s = io(app.origin, {
      transports: ["websocket"],
      extraHeaders: { Cookie: cookies[user], Origin: app.origin },
      forceNew: true,
      reconnection: false,
    });
    connections.push(s);
    await once(s, "connect", { signal: AbortSignal.timeout(5000) });
    return s;
  };
  const alice = await connect("Alice"),
    bob = await connect("Bob"),
    carol = await connect("Carol"),
    dave = await connect("Dave");
  const received = [];
  carol.on("message", (m) => received.push(m.text));
  const next = (s, key) =>
    once(s, key, { signal: AbortSignal.timeout(3000) }).then(([m]) => m);
  await t.test(
    "messages, presence, typing and reactions update across clients",
    async () => {
      assert.equal(
        (await request("Alice", base)).members.filter((m) => m.online).length,
        3,
      );
      const typing = next(alice, "typing");
      await bob.emitWithAck("typing", general);
      assert.equal((await typing).user, ids.Bob);
      const event = next(bob, "message");
      assert.ok(
        (await alice.emitWithAck("send", { ...general, text: "hello [team]" }))
          .ok,
      );
      const msg = await event;
      const reaction = next(alice, "reaction");
      await bob.emitWithAck("react", { ...general, id: msg._id, emoji: "🔥" });
      assert.deepEqual((await reaction).reactions["🔥"], [ids.Bob]);
      assert.equal(
        (await request("Bob", history + "&q=%5Bteam%5D"))[0]._id,
        msg._id,
      );
    },
  );
  const privateRoom = { space, room: dm(ids.Alice, ids.Bob) };
  const file = {
    ...privateRoom,
    name: "notes.txt",
    size: 5,
    type: "text/plain",
  };
  await t.test(
    "DM attachments require participation and a completed upload",
    async () => {
      await request("Carol", "files", file, 403);
      await request("Bob", "files", { ...file, size: 10485761 }, 400);
      await request("Bob", "files", { ...file, name: "x.html" }, 400);
      const { id, url } = await request("Bob", "files", file);
      const message = { ...privateRoom, text: "private", file: id };
      assert.ok((await bob.emitWithAck("send", message)).error);
      const put = async (name) =>
        (
          await fetch(app.origin + url, {
            method: "PUT",
            headers: {
              Cookie: cookies[name],
              Origin: app.origin,
              "Content-Type": "application/octet-stream",
            },
            body: "hello",
          })
        ).status;
      assert.equal(await put("Alice"), 403);
      assert.equal(await put("Bob"), 200);
      assert.equal(await put("Bob"), 403);
      const event = next(alice, "message");
      assert.ok((await bob.emitWithAck("send", message)).ok);
      const msg = await event;
      assert.ok(
        (
          await alice.emitWithAck("send", {
            ...general,
            text: "leak",
            reply: msg._id,
          })
        ).error,
      );
      assert.ok((await carol.emitWithAck("send", message)).error);
      await request(
        "Carol",
        "messages?" + new URLSearchParams(privateRoom),
        undefined,
        403,
      );
      await request("Carol", "files/" + id, undefined, 403);
      const res = await fetch(app.origin + url, {
        headers: { Cookie: cookies.Alice },
      });
      assert.equal(await res.text(), "hello");
      assert.deepEqual(received, ["hello [team]"]);
    },
  );
  await t.test("non-members cannot read, post or upload", async () => {
    await request("Dave", history, undefined, 403);
    await request("Dave", "files", { ...file, ...general }, 403);
    assert.ok(
      (await dave.emitWithAck("send", { ...general, text: "no" })).error,
    );
    assert.ok(
      (
        await alice.emitWithAck("send", {
          ...general,
          room: "missing",
          text: "no",
        })
      ).error,
    );
  });
  await t.test(
    "member removal revokes existing sockets and history access",
    async () => {
      await request("Bob", base + "/remove", { user: ids.Carol }, 403);
      await request("Alice", base + "/remove", { user: ids.Carol });
      await request("Carol", history, undefined, 403);
      assert.ok(
        (await carol.emitWithAck("send", { ...general, text: "blocked" }))
          .error,
      );
    },
  );
  await t.test("logout invalidates sessions and closes sockets", async () => {
    const gone = next(bob, "disconnect");
    await request("Bob", "logout", {});
    await gone;
    await request("Bob", history, undefined, 401);
    await request("Bob", "auth/login", {
      email: "bob@example.org",
      password: "A long password 123",
    });
    assert.equal((await request("Bob", history)).length, 1);
  });
});
test("S3 upload signature binds length, type and write-once condition", async () => {
  process.env.AWS_ACCESS_KEY_ID = "dummy";
  process.env.AWS_SECRET_ACCESS_KEY = "dummy";
  const { url } = await s3Storage("test-bucket", "us-east-1").prepare({
    _id: "file",
    type: "text/plain",
    size: 32,
  });
  const params = new URL(url).searchParams;
  assert.equal(params.get("X-Amz-Expires"), "120");
  for (const key of ["content-type", "content-length", "if-none-match"])
    assert.ok(params.get("X-Amz-SignedHeaders").split(";").includes(key));
});
