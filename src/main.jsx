import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import Workspace from "./Workspace";
import "@fontsource-variable/inter";
import "./style.css";
import React, { useEffect, useState } from "react";
import {
  Plus,
  UserPlus,
  LogOut,
  Layers,
  Check,
  Copy,
  ArrowRight,
} from "lucide-react";
import { Brand, Form, Dialog } from "./shared";
import { api } from "./api";

function App() {
  const [state, set] = useState(),
    [error, fail] = useState(""),
    [register, toggle] = useState(false),
    [modal, show] = useState(""),
    [space, select] = useState(localStorage.space),
    [code, invite] = useState("");
  const [socket, setSocket] = useState();
  async function load(preferred) {
    const data = await api("me");
    select(
      data.spaces.find((x) => x._id === (preferred || localStorage.space))
        ?._id || data.spaces[0]?._id,
    );
    set(data);
  }
  useEffect(() => {
    load().catch((e) => fail(e.message));
  }, []);
  useEffect(() => {
    if (!state?.user) return;
    const s = io({ transports: ["websocket"] });
    setSocket(s);
    s.on("removed", () => location.reload());
    s.on("connect_error", (err) => {
      if (!s.active) location.reload();
    });
    s.on("disconnect", (reason) => {
      if (reason === "io server disconnect") location.reload();
    });
    return () => s.disconnect();
  }, [state?.user?._id]);
  const [ready, connected] = useState(false);
  useEffect(() => {
    const s = socket;
    if (!s) return;
    connected(s.connected);
    const up = () => connected(true),
      down = () => connected(false);
    s.on("connect", up).on("disconnect", down);
    return () => {
      s.off("connect", up).off("disconnect", down);
    };
  }, [socket]);
  useEffect(() => {
    if (space) localStorage.space = space;
  }, [space]);
  useEffect(() => {
    const close = (e) => {
      if (e.key === "Escape") show("");
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  if (!state)
    return <div className="center">{error || "Opening ChatWithMe…"}</div>;
  if (!state.user)
    return (
      <div className="center">
        <section className="card">
          <Brand />
          <Form
            title={register ? "Create account" : "Welcome back"}
            action={register ? "Create account" : "Sign in"}
            submit={async (data) => {
              await api("auth/" + (register ? "register" : "login"), data);
              await load();
            }}
          >
            {register && (
              <input
                required
                placeholder="Full name"
                name="name"
                maxLength="40"
              />
            )}
            <input
              type="email"
              autoComplete="username"
              name="email"
              placeholder="Email address"
              required
            />
            <input
              type="password"
              autoComplete={register ? "new-password" : "current-password"}
              name="password"
              placeholder="Password (12+ characters)"
              minLength="12"
              maxLength="128"
              required
            />
          </Form>
          <button className="link" onClick={() => toggle(!register)}>
            {register ? "Already registered? Sign in" : "Create an account"}
          </button>
          {state.demo && (
            <button
              className="demo"
              onClick={async () => {
                try {
                  await api("auth/demo", {});
                  await load();
                } catch (e) {
                  fail(e.message);
                }
              }}
            >
              Explore demo workspace <ArrowRight />
            </button>
          )}
          {error}
        </section>
      </div>
    );
  const logout = async () => {
    await api("logout", {});
    location.reload();
  };
  const switcher = (
    <>
      <h2>Workspaces</h2>
      {state.spaces.map((x) => (
        <button
          key={x._id}
          onClick={() => {
            select(x._id);
            show("");
          }}
        >
          <Layers />
          {x.name}
          {space === x._id && <Check />}
        </button>
      ))}
      <button onClick={() => show("spaces")}>
        <Plus />
        Create workspace
      </button>
      <button onClick={() => show("join")}>
        <UserPlus />
        Join with code
      </button>
      <button onClick={logout}>
        <LogOut />
        Sign out
      </button>
    </>
  );
  return (
    <>
      {space && !socket ? (
        <div className="center">Connecting…</div>
      ) : space && socket ? (
        <Workspace
          key={space}
          {...{
            space,
            user: state.user,
            s: socket,
            ready,
            show: (key) => {
              invite("");
              show(key);
            },
            logout,
          }}
        />
      ) : (
        <div className="center">
          <section className="card">
            <Brand />
            {switcher}
          </section>
        </div>
      )}
      {modal && (
        <Dialog close={() => show("")}>
          {modal === "switch" ? (
            switcher
          ) : modal === "invite" ? (
            <>
              <h2>Invite a teammate</h2>
              <p>
                Send this single-use code to a teammate. It expires in 24 hours.
                They can enter it under Join with code.
              </p>
              {code ? (
                <>
                  <input
                    readOnly
                    value={code}
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    className="primary"
                    onClick={async (e) => {
                      const btn = e.currentTarget;
                      await navigator.clipboard.writeText(code);
                      btn.innerText = "Copied";
                    }}
                  >
                    <Copy />
                    Copy code
                  </button>
                </>
              ) : (
                <Form
                  title=""
                  action="Generate code"
                  submit={async () =>
                    invite((await api("spaces/" + space + "/invite", {})).code)
                  }
                />
              )}
            </>
          ) : (
            <Form
              title={
                modal === "join"
                  ? "Join workspace"
                  : modal === "spaces"
                    ? "Create workspace"
                    : "Create channel"
              }
              submit={async (data) => {
                const result = await api(
                  modal === "channel" ? "spaces/" + space + "/channel" : modal,
                  data,
                );
                if (modal !== "channel") await load(result._id);
                show("");
              }}
            >
              {modal === "join" ? (
                <input
                  autoFocus
                  required
                  name="code"
                  placeholder="Invite code"
                />
              ) : (
                <input
                  autoFocus
                  required
                  name="name"
                  pattern={
                    modal === "channel" ? "[a-z0-9\\-]{1,30}" : undefined
                  }
                  maxLength={modal === "channel" ? 30 : 40}
                  placeholder={
                    modal === "channel"
                      ? "lowercase-with-hyphens"
                      : "Workspace name"
                  }
                />
              )}
            </Form>
          )}
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
