import Orbit from "./Orbit";
import React, { useEffect, useRef, useState } from "react";
import {
  Search,
  Paperclip,
  Smile,
  SendHorizontal,
  X,
  Reply,
  SmilePlus,
  FileText,
  MessageCircle,
  Download,
} from "lucide-react";
import { Avatar, Icon, Dialog } from "./shared";
import { api, dm, combine, emojis, upload } from "./api";

export default function Chat({
  ws,
  space,
  room,
  me,
  s,
  ready,
  title,
  person,
  panel,
  view,
  go,
}) {
  const [rows, set] = useState([]),
    [more, older] = useState(false),
    [text, write] = useState(""),
    [busy, sending] = useState(false),
    [file, attach] = useState(),
    [reply, quote] = useState(),
    [picker, pick] = useState(""),
    [error, fail] = useState(""),
    [typing, type] = useState(""),
    [query, search] = useState(""),
    [results, found] = useState([]);
  const feed = useRef(),
    input = useRef(),
    last = useRef(0),
    timer = useRef(),
    stick = useRef(true);
  const scope = { space, room },
    members = Object.fromEntries(ws.members.map((u) => [u._id, u]));
  const match = (m) => m.space === space && m.room === room;
  const request = (params) =>
    api("messages?" + new URLSearchParams({ ...scope, ...params }));
  const bottom = () =>
    requestAnimationFrame(() => {
      const el = feed.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  useEffect(() => {
    let stale = false;
    let pending = [];
    request({})
      .then((data) => {
        if (stale) return;
        set(combine(data, pending));
        pending = null;
        older(data.length === 50);
        bottom();
      })
      .catch((e) => fail(e.message));
    const receive = (m) => {
      if (!match(m)) return;
      pending?.push(m);
      set((prev) => combine(prev, m));
      type("");
      if (stick.current || m.author === me) bottom();
    };
    const react = (m) => {
      if (match(m)) {
        pending?.push(m);
        set((prev) => prev.map((x) => (x._id === m._id ? m : x)));
      }
    };
    const activity = (m) => {
      if (match(m)) {
        type(m.user);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => type(""), 2400);
      }
    };
    s.on("message", receive).on("typing", activity).on("reaction", react);
    return () => {
      stale = true;
      clearTimeout(timer.current);
      s.off("message", receive).off("typing", activity).off("reaction", react);
    };
  }, [ready]);
  useEffect(() => {
    let stale = false;
    found([]);
    if (panel !== "files" && !(panel === "search" && query.trim())) return;
    const timeout = setTimeout(
      () =>
        request(panel === "files" ? { attachments: "1" } : { q: query.trim() })
          .then((data) => {
            if (!stale) found(data.reverse());
          })
          .catch((e) => fail(e.message)),
      180,
    );
    return () => {
      stale = true;
      clearTimeout(timeout);
    };
  }, [panel, query]);
  async function emit(key, payload) {
    const result = await s
      .timeout(8000)
      .emitWithAck(key, { ...scope, ...payload });
    if (result.error) throw Error(result.error);
  }
  async function send() {
    if (busy || !ready || (!text.trim() && !file)) return;
    sending(true);
    fail("");
    pick("");
    try {
      const id = file ? await upload(scope, file) : undefined;
      await emit("send", { text, file: id, reply: reply?._id });
      write("");
      attach();
      quote();
    } catch (e) {
      fail(e.message);
    } finally {
      sending(false);
      input.current?.focus();
    }
  }
  function react(m, emoji) {
    pick("");
    emit("react", { id: m._id, emoji }).catch((e) => fail(e.message));
  }
  function choices(m) {
    return (
      <div className="picker">
        {emojis.map((x) => (
          <button
            key={x}
            onClick={() => {
              if (m) react(m, x);
              else {
                write((t) => t + x);
                pick("");
                input.current.focus();
              }
            }}
          >
            {x}
          </button>
        ))}
      </div>
    );
  }
  function attachment(m) {
    return (
      <a href={"/api/files/" + m.file}>
        <FileText />
        {m.attachment.name} · {Math.ceil(m.attachment.size / 1024)} KB
        <Download />
      </a>
    );
  }
  return (
    <>
      <div
        className="feed"
        ref={feed}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
        }}
        onClick={(e) => {
          if (!e.target.closest("button")) pick("");
        }}
      >
        {more && (
          <button
            className="link"
            onClick={async () => {
              try {
                const el = feed.current,
                  h = el.scrollHeight;
                const prev = await request({ before: rows[0]._id });
                set((old) => combine(prev, old));
                older(prev.length === 50);
                requestAnimationFrame(
                  () => (el.scrollTop += el.scrollHeight - h),
                );
              } catch (e) {
                fail(e.message);
              }
            }}
          >
            Load earlier messages
          </button>
        )}
        {!rows.length && (
          <div className="empty">
            <MessageCircle size={40} />
            <h2>{person ? title : "# " + title}</h2>Start the conversation
          </div>
        )}
        {rows.map((m, i) => {
          const u = members[m.author],
            date = new Date(m.time),
            day = date.toDateString();
          return (
            <React.Fragment key={m._id}>
              {(!i || day !== new Date(rows[i - 1].time).toDateString()) && (
                <div className="day">
                  <span>
                    {day === new Date().toDateString()
                      ? "Today"
                      : date.toLocaleDateString(undefined, {
                          dateStyle: "medium",
                        })}
                  </span>
                </div>
              )}
              <article>
                <Avatar user={u} size={40} />
                <div className="body">
                  <div className="by">
                    <strong>{u?.name || "Former member"}</strong>
                    {m.author === me && <em>You</em>}
                    <time>
                      {date.toLocaleTimeString("en-US", {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </time>
                  </div>
                  {m.reply && (
                    <blockquote>
                      {members[m.reply.author]?.name} · {m.reply.text}
                    </blockquote>
                  )}
                  {m.text && <p>{m.text}</p>}
                  {m.art && <Orbit />}
                  {m.file && attachment(m)}
                  <div className="reactions">
                    {Object.entries(m.reactions).map(
                      ([emoji, ids]) =>
                        ids.length > 0 && (
                          <button
                            key={emoji}
                            title={ids
                              .map((id) => members[id]?.name)
                              .join(", ")}
                            className={ids.includes(me) ? "mine" : ""}
                            onClick={() => react(m, emoji)}
                          >
                            {emoji} {ids.length}
                          </button>
                        ),
                    )}
                  </div>
                </div>
                <div className="actions">
                  <Icon
                    label="React"
                    onClick={() => pick(picker === m._id ? "" : m._id)}
                  >
                    <SmilePlus />
                  </Icon>
                  <Icon
                    label="Reply"
                    onClick={() => {
                      quote(m);
                      input.current.focus();
                    }}
                  >
                    <Reply />
                  </Icon>
                </div>
                {picker === m._id && choices(m)}
              </article>
            </React.Fragment>
          );
        })}
      </div>
      <div className="compose">
        {error && (
          <button className="error" onClick={() => fail("")}>
            {error}
            <X />
          </button>
        )}
        {reply && (
          <button onClick={() => quote()}>
            <Reply />
            {members[reply.author]?.name} · {reply.text.slice(0, 45)}
            <X />
          </button>
        )}
        {file && (
          <button onClick={() => attach()}>
            <FileText />
            {file.name}
            <X />
          </button>
        )}
        <div className="box">
          <label className="icon" title="Attach a file up to 10 MB">
            <Paperclip />
            <input
              aria-label="Attach file"
              type="file"
              disabled={busy}
              accept=".png,.jpg,.jpeg,.webp,.txt,.pdf,.csv,.zip"
              onChange={(e) => {
                attach(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </label>
          <textarea
            ref={input}
            rows="1"
            maxLength="4000"
            value={text}
            readOnly={busy}
            placeholder={"Message " + (person ? "" : "#") + title}
            onChange={(e) => {
              write(e.target.value);
              if (ready && Date.now() - last.current > 1500) {
                last.current = Date.now();
                emit("typing", {}).catch(() => {});
              }
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send();
              }
            }}
          />
          <Icon
            label="Emoji"
            onClick={() => pick(picker === "compose" ? "" : "compose")}
          >
            <Smile />
          </Icon>
          <button
            className="send"
            aria-label="Send message"
            disabled={busy || !ready}
            onClick={send}
          >
            <SendHorizontal />
          </button>
        </div>
        {picker === "compose" && choices()}
        <div className="hint">
          {!ready
            ? "Reconnecting…"
            : busy
              ? "Sending…"
              : typing
                ? members[typing]?.name + " is typing…"
                : "Enter to send · Shift + Enter for a new line"}
        </div>
      </div>
      {panel && (
        <Dialog close={() => view("")}>
          <h2>
            {panel === "members"
              ? "Members"
              : panel === "files"
                ? "Shared files"
                : "Search messages"}
          </h2>
          {panel === "members" ? (
            ws.members.map((u) => (
              <div className="member" key={u._id}>
                <button
                  disabled={u._id === me}
                  onClick={() => go(dm(me, u._id))}
                >
                  <Avatar user={u} status />
                  {u.name}
                  {u._id === ws.owner && <em>Owner</em>}
                </button>
                {me === ws.owner && u._id !== me && (
                  <Icon
                    label={"Remove " + u.name}
                    onClick={async () => {
                      if (
                        confirm("Remove " + u.name + " from this workspace?")
                      ) {
                        try {
                          await api("spaces/" + space + "/remove", {
                            user: u._id,
                          });
                        } catch (e) {
                          fail(e.message);
                        }
                        view("");
                      }
                    }}
                  >
                    <X />
                  </Icon>
                )}
              </div>
            ))
          ) : (
            <>
              <small>{title} · Latest 50 matches</small>
              {panel === "search" && (
                <input
                  autoFocus
                  placeholder="Search this conversation"
                  maxLength="80"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              )}
              {!results.length && (panel === "files" || query) && (
                <p>No matches</p>
              )}
              {results.map((m) => (
                <div key={m._id}>
                  <strong>{members[m.author]?.name}</strong>{" "}
                  <time>{new Date(m.time).toLocaleString()}</time>
                  <p>{m.text}</p>
                  {m.file && attachment(m)}
                </div>
              ))}
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
