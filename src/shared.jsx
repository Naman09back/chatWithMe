import { createAvatar } from "@dicebear/core";
import * as faces from "@dicebear/notionists";
import React, { useEffect, useRef, useState } from "react";
import { X, ArrowRight } from "lucide-react";

const pictures = new Map();
export function Avatar({ user, size = 38, status = false }) {
  const seed = user?.name || "?";
  if (!pictures.has(seed))
    pictures.set(
      seed,
      createAvatar(faces, {
        seed,
        backgroundColor: [
          ["c5ddff", "ffcdb3", "c4eddc", "ffd987", "f6c9dd", "d5c7ff"][
            [...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 6
          ],
        ],
      }).toDataUri(),
    );
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      <img src={pictures.get(seed)} alt="" />
      {status && <i className={user?.online ? "green" : ""} />}
    </span>
  );
}
export function Icon({ label, children, ...props }) {
  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      {...props}
    >
      {children}
    </button>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <img width="31" src="/mark.svg" alt="" />
      ChatWithMe
    </div>
  );
}
export function Form({ title, submit, children, action = title }) {
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        set(true);
        fail("");
        try {
          await submit(Object.fromEntries(new FormData(e.target)));
        } catch (err) {
          fail(err.message);
        } finally {
          set(false);
        }
      }}
    >
      <h2>{title}</h2>
      {children}
      {error && <small role="alert">{error}</small>}
      <button className="primary" disabled={busy}>
        {busy ? "Please wait…" : action}
        <ArrowRight />
      </button>
    </form>
  );
}
export function Dialog({ children, close }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section className="card">
        <div className="cross">
          <Icon label="Close" onClick={close}>
            <X />
          </Icon>
        </div>
        {children}
      </section>
    </dialog>
  );
}
