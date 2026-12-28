"use client";

import { useState } from "react";
import { ExternalLink, LogOut } from "lucide-react";
import { cn } from "@foodo/ui";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Card, ErrorNote, primaryBtn, quietBtn } from "./ui";

export type Agreement = { status: string; final_pdf_path: string | null };

const STATUS: Record<string, { label: string; tone: string; text: string }> = {
  draft: { label: "Being prepared", tone: "bg-ink-100 text-ink-700", text: "We’re getting it ready. You’ll be able to sign it here." },
  sent: { label: "Ready to sign", tone: "bg-saffron-100 text-saffron-800", text: "Read it through, then sign it online." },
  merchant_signed: { label: "Waiting for Foodo", tone: "bg-ink-100 text-ink-700", text: "You’ve signed. We’ll sign our side next." },
  completed: { label: "Signed", tone: "bg-success-100 text-success-700", text: "Signed by you and by Foodo." },
  declined: { label: "Declined", tone: "bg-pepper-100 text-pepper-700", text: "You declined this one. Contact Foodo to talk it through." },
  expired: { label: "Expired", tone: "bg-ink-100 text-ink-700", text: "The time to sign ran out. Contact Foodo for a new one." },
  voided: { label: "Cancelled", tone: "bg-ink-100 text-ink-700", text: "This one was cancelled. Contact Foodo for a new one." },
};

export function AccountSection({ agreement, onSignOut }: { agreement: Agreement | null; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [link, setLink] = useState("");
  const status = agreement && (STATUS[agreement.status] ?? STATUS.draft);

  async function sign() {
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch("/api/merchant/agreement");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.sign_url) {
        // Browsers can block a tab opened after a wait; then the link shows instead.
        if (!window.open(data.sign_url, "_blank")) setLink(data.sign_url);
      } else {
        setProblem("It isn’t ready to open yet. Try again in a minute.");
      }
    } catch {
      setProblem("We couldn’t reach Foodo. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <>
      <Card
        title="Merchant agreement"
        aside={status && <span className={cn("flex-shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold", status.tone)}>{status.label}</span>}
      >
        <p className="text-[15px] leading-6 text-ink-700">{status ? status.text : "Nothing to sign yet. It will show here when it’s ready."}</p>
        {agreement?.status === "sent" &&
          (link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className={primaryBtn}>Open agreement <ExternalLink size={15} /></a>
          ) : (
            <button type="button" onClick={sign} disabled={busy} className={primaryBtn}>{busy ? "Opening…" : "Read and sign"}</button>
          ))}
        {agreement?.status === "completed" && agreement.final_pdf_path && (
          <a href="/api/merchant/agreement/file" target="_blank" rel="noopener noreferrer" className={quietBtn}>See the agreement <ExternalLink size={15} /></a>
        )}
        {problem && <ErrorNote>{problem}</ErrorNote>}
      </Card>

      <Card title="Appearance" note="Dark is easier on the eyes in a late service. Only changes this device.">
        <ThemeToggle className="max-w-sm" />
      </Card>

      <button type="button" onClick={onSignOut} className={cn(quietBtn, "w-full bg-surface !text-pepper-600 lg:!hidden")}>
        <LogOut size={17} /> Sign out
      </button>
    </>
  );
}
