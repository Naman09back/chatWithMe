import Chat from "./Chat";
import React, { useEffect, useState } from "react";
import {
  Search,
  Hash,
  Plus,
  Users,
  Menu,
  Folder,
  UserPlus,
  LogOut,
  Layers,
  ChevronsUpDown,
} from "lucide-react";
import { Avatar, Icon, Brand } from "./shared";
import { api, dm } from "./api";

export default function Workspace({ space, user, s, ready, show, logout }) {
  const [ws, set] = useState(),
    [room, choose] = useState("general"),
    [menu, open] = useState(false),
    [panel, view] = useState(""),
    [unread, mark] = useState({}),
    [error, fail] = useState("");
  const me = user._id;
  function go(key) {
    choose(key);
    open(false);
    view("");
    mark((u) => ({ ...u, [key]: false }));
  }
  useEffect(() => {
    const reload = async (id) => {
      if (id === space)
        try {
          const data = await api("spaces/" + space);
          set(data);
          if (
            room.startsWith("dm:") &&
            !data.members.some((x) => dm(me, x._id) === room)
          )
            go("general");
          fail("");
        } catch (e) {
          fail(e.message);
        }
    };
    reload(space);
    const presence = (p) => {
      if (p.space === space)
        set(
          (w) =>
            w && {
              ...w,
              members: w.members.map((x) =>
                x._id === p.user ? { ...x, online: p.online } : x,
              ),
            },
        );
    };
    const incoming = (m) => {
      if (m.space === space && m.room !== room && m.author !== me)
        mark((u) => ({ ...u, [m.room]: true }));
    };
    s.on("refresh", reload).on("presence", presence).on("message", incoming);
    return () => {
      s.off("refresh", reload)
        .off("presence", presence)
        .off("message", incoming);
    };
  }, [ready, room]);
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        view("search");
      }
      if (e.key === "Escape") {
        view("");
        open(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  if (!ws) return <div className="center">{error || "Connecting…"}</div>;
  const others = ws.members.filter((x) => x._id !== me);
  const person = others.find((u) => dm(me, u._id) === room);
  const title = person?.name || room;
  const owner = me === ws.owner;
  function nav(key, icon, label) {
    return (
      <button
        key={key}
        className={room === key ? "selected" : ""}
        onClick={() => go(key)}
      >
        {icon}
        <span>{label}</span>
        {unread[key] && <b className="unread" />}
      </button>
    );
  }
  const invite = () => {
    open(false);
    show("invite");
  };
  return (
    <main>
      {menu && <div className="shade" onClick={() => open(false)} />}
      <aside className={menu ? "visible" : ""}>
        <Brand />
        <button className="workspace" onClick={() => show("switch")}>
          <span className="logo">
            <Layers size={19} />
          </span>
          <strong>{ws.name}</strong>
          <ChevronsUpDown />
        </button>
        <nav>
          <button
            onClick={() => {
              view("search");
              open(false);
            }}
          >
            <Search />
            Search<kbd>Ctrl K</kbd>
          </button>
          <button
            onClick={() => {
              view("files");
              open(false);
            }}
          >
            <Folder />
            Shared files
          </button>
          <div className="section">
            Channels
            <Icon label="Create channel" onClick={() => show("channel")}>
              <Plus />
            </Icon>
          </div>
          {ws.channels.map((ch) => nav(ch, <Hash />, ch))}
          <div className="section">
            Direct messages
            {owner && (
              <Icon label="Invite teammate" onClick={invite}>
                <Plus />
              </Icon>
            )}
          </div>
          {others.map((u) =>
            nav(dm(me, u._id), <Avatar user={u} size={26} status />, u.name),
          )}
          {!others.length && <p>Members will appear here.</p>}
        </nav>
        {owner && (
          <button className="invite" onClick={invite}>
            <UserPlus />
            Invite people
          </button>
        )}
        <footer>
          <Avatar user={{ ...user, online: ready }} status />
          <div>
            <strong>{user.name}</strong>
            <small>{ready ? "Online" : "Reconnecting…"}</small>
          </div>
          <Icon label="Sign out" onClick={logout}>
            <LogOut />
          </Icon>
        </footer>
      </aside>
      <section className="content">
        <header>
          <div className="mobile">
            <Icon label="Open navigation" onClick={() => open(true)}>
              <Menu />
            </Icon>
          </div>
          {person ? <Avatar user={person} status /> : <Hash size={23} />}
          <h1>{title}</h1>
          {!person && (
            <span className="topic">
              {room === "general"
                ? "Team updates and everyday chat"
                : "Workspace channel"}
            </span>
          )}
          <div className="spacer" />
          {!person && (
            <button
              className="people"
              title="View members"
              onClick={() => view("members")}
            >
              {ws.members.slice(0, 3).map((u) => (
                <Avatar user={u} key={u._id} size={28} />
              ))}
              <Users />
              {ws.members.length}
            </button>
          )}
          <Icon label="Search messages" onClick={() => view("search")}>
            <Search />
          </Icon>
          <Icon label="Shared files" onClick={() => view("files")}>
            <Folder />
          </Icon>
        </header>
        <Chat
          key={room}
          {...{ ws, space, room, me, s, ready, title, person, panel, view, go }}
        />
      </section>
    </main>
  );
}
