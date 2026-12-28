"use client";

import { useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { Ask, Card, ErrorNote, PasswordField, TextField, primaryBtn, quietBtn } from "./ui";

export type StaffUser = { id: string; email: string; full_name: string };

const OFFLINE = "We couldn’t reach Foodo. Check your connection and try again.";

export function StaffSection({ staff, onStaff, onRetry }: {
  /** undefined = we couldn't check, which must never look like "no one". */
  staff: StaffUser | null | undefined;
  onStaff: (s: StaffUser | null) => void;
  onRetry: () => void;
}) {
  const [mode, setMode] = useState<"idle" | "add" | "password" | "remove">("idle");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");

  function open(next: typeof mode) {
    setMode(next);
    setProblem("");
    setDone("");
    setPassword("");
    setShow(false);
  }

  /** Runs one change; `failed` turns a refusal into words. */
  async function send(url: string, method: string, body: unknown, failed: (status: number, error: string) => string) {
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch(url, {
        method,
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;
      setProblem(failed(res.status, String(data.error ?? "")));
    } catch {
      setProblem(OFFLINE);
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setProblem("Enter their name.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setProblem("Check their email address.");
    if (password.length < 8) return setProblem("Use at least 8 characters for the password.");
    const data = await send("/api/dashboard/staff/create", "POST", { email: email.trim(), password, fullName: name.trim() }, (status, error) =>
      status === 409
        ? "You already have a staff login. Remove it first to add another."
        : /already|registered|exists/i.test(error)
          ? "That email already has a Foodo login. Use another one."
          : /weak|pwned|guess/i.test(error)
            ? "That password is easy to guess. Try a longer one."
            : "We couldn’t add them. Try again.",
    );
    if (!data) return;
    onStaff({ id: data.staff.id, email: data.staff.email, full_name: data.staff.fullName });
    setName("");
    setEmail("");
    open("idle");
    setDone("They can sign in now, with that email and password.");
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setProblem("Use at least 8 characters.");
    const data = await send("/api/dashboard/staff/reset-password", "POST", { newPassword: password }, (_, error) =>
      /weak|pwned|guess/i.test(error) ? "That password is easy to guess. Try a longer one." : "We couldn’t change the password. Try again.",
    );
    if (!data) return;
    open("idle");
    setDone("Password changed. Tell them the new one.");
  }

  async function remove() {
    const data = await send("/api/dashboard/staff/delete", "DELETE", null, () => "We couldn’t remove them. Try again.");
    if (!data) return;
    onStaff(null);
    open("idle");
  }

  return (
    <Card title="Staff login" note="One login for your team. They see orders, the menu and payment links, never your money or settings.">
      {staff === undefined ? (
        <>
          <p className="text-[15px] leading-6 text-ink-700">We couldn’t check your staff login just now. Nothing has changed.</p>
          <button type="button" onClick={onRetry} className={quietBtn}>Try again</button>
        </>
      ) : staff ? (
        <>
          <div className="flex items-center gap-3.5 rounded-2xl bg-ink-50 p-4">
            <span aria-hidden className="flex size-11 flex-shrink-0 items-center justify-center rounded-full bg-leaf-100 text-[15px] font-bold text-leaf-800">
              {staff.full_name.split(/\s+/).map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink-900">{staff.full_name}</p>
              <p className="truncate text-[14px] text-ink-500">{staff.email}</p>
            </div>
          </div>
          {mode === "password" ? (
            <form onSubmit={changePassword} noValidate className="space-y-4">
              <PasswordField label="New password" value={password} onChange={setPassword} show={show} onShow={setShow} />
              {problem && <ErrorNote>{problem}</ErrorNote>}
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Saving…" : "Change password"}</button>
                <button type="button" disabled={busy} onClick={() => open("idle")} className={quietBtn}>Cancel</button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => open("password")} className={quietBtn}>Change password</button>
              <a href="/dashboard/frontline/orders" target="_blank" rel="noopener noreferrer" className={quietBtn}>
                See what they see <ExternalLink size={15} />
              </a>
              <button type="button" onClick={() => open("remove")} className="h-11 rounded-full px-4 text-[15px] font-semibold text-pepper-600 hover:bg-pepper-50 cursor-pointer">
                Remove
              </button>
            </div>
          )}
        </>
      ) : mode === "add" ? (
        <form onSubmit={add} noValidate className="space-y-4">
          <TextField label="Name" value={name} onChange={setName} maxLength={100} autoComplete="off" />
          <TextField label="Email" type="email" value={email} onChange={setEmail} autoComplete="off" hint="What they’ll sign in with." />
          <PasswordField label="Password" value={password} onChange={setPassword} show={show} onShow={setShow} />
          {problem && <ErrorNote>{problem}</ErrorNote>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Adding…" : "Add staff login"}</button>
            <button type="button" disabled={busy} onClick={() => open("idle")} className={quietBtn}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => open("add")} className={primaryBtn}>Add staff login</button>
      )}

      {done && (
        <p role="status" className="flex items-center gap-1.5 text-[14px] font-medium text-success-700">
          <Check size={16} className="flex-shrink-0" /> {done}
        </p>
      )}

      {mode === "remove" && staff && (
        <Ask
          title={`Remove ${staff.full_name}?`}
          onClose={() => !busy && open("idle")}
          actions={
            <>
              <button
                type="button"
                disabled={busy}
                onClick={remove}
                className="h-12 rounded-full bg-danger text-[15px] font-semibold text-on-danger hover:bg-danger-hover disabled:opacity-60 cursor-pointer"
              >
                {busy ? "Removing…" : "Remove"}
              </button>
              <button type="button" disabled={busy} onClick={() => open("idle")} className={quietBtn}>Keep them</button>
            </>
          }
        >
          They won’t be able to sign in any more. This can’t be undone, but you can add them again.
          {problem && <ErrorNote>{problem}</ErrorNote>}
        </Ask>
      )}
    </Card>
  );
}
