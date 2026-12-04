"use client";

/**
 * SMS campaign composer. Not shown anywhere yet: the Messages tab is hidden
 * from Marketing until SMS campaigns go live (the API route is still gated by
 * SMS_CAMPAIGNS_COMING_SOON). Kept here, ready to mount when that flips.
 */
import { useState } from "react";
import { cn } from "@foodo/ui";
import { AlertTriangle, CheckCircle2, MessageSquare, Send } from "lucide-react";

type SmsAudience = "all" | "inactive_30" | "vip";

interface SmsResult {
  total: number;
  sent: number;
  failed: number;
}

export function SmsComposer({
  senderStatus,
  senderName,
  customerCounts,
}: {
  senderStatus: "pending" | "approved" | "rejected" | null;
  senderName: string | null;
  customerCounts: { all: number; inactive30: number; vip: number };
}) {
  const [audience, setAudience] = useState<SmsAudience>("all");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SmsResult | null>(null);
  const [error, setError] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);

  const MAX_CHARS = 612;

  const audienceCounts: Record<SmsAudience, number> = {
    all: customerCounts.all,
    inactive_30: customerCounts.inactive30,
    vip: customerCounts.vip,
  };
  const recipientCount = audienceCounts[audience];

  const charCount = message.length;
  const smsCount = charCount === 0 ? 1 : Math.ceil(charCount / 160);

  // Replace {name} with a sample for preview
  const previewText = message.replace(/\{name\}/gi, "Ahmed");

  async function handleSend() {
    setShowConfirm(false);
    setSending(true);
    setError("");
    setResult(null);

    const res = await fetch("/api/dashboard/marketing/sms-campaign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audience, message }),
    });

    const data = await res.json().catch(() => ({}));
    setSending(false);

    if (!res.ok) {
      setError(data.error ?? "Failed to send campaign. Please try again.");
      return;
    }

    setResult(data);
    setMessage("");
  }

  return (
    <div className="px-4 md:px-0 mt-4 space-y-4">
      {/* Sender status banner */}
      {senderStatus === "approved" && senderName ? (
        <div className="flex items-center gap-3 bg-success-50 border border-success-200 rounded-xl px-4 py-2.5">
          <CheckCircle2 size={14} className="text-success-600 flex-shrink-0" />
          <p className="text-xs text-success-700">
            Sending as{" "}
            <span className="font-semibold text-success-900">{senderName}</span>
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-3 bg-jasmine-50 border border-jasmine-200 rounded-xl px-4 py-3">
          <AlertTriangle size={16} className="text-jasmine-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-jasmine-800">Sender ID not yet approved</p>
            <p className="text-xs text-jasmine-700 mt-0.5">
              Messages will arrive from our platform sender name. Contact support to register your own branded Sender ID.
            </p>
          </div>
        </div>
      )}

      {/* Success result */}
      {result && (
        <div className="flex items-start gap-3 bg-success-50 border border-success-200 rounded-xl px-4 py-3">
          <CheckCircle2 size={16} className="text-success-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-success-800">Campaign sent</p>
            <p className="text-xs text-success-700 mt-0.5">
              {result.sent} delivered · {result.failed > 0 ? `${result.failed} failed · ` : ""}{result.total} total recipients
            </p>
          </div>
        </div>
      )}

      {/* Audience picker */}
      <div className="bg-surface rounded-2xl border border-ink-100 p-4">
        <p className="text-xs font-medium text-ink-500 mb-3">Who receives this?</p>
        <div className="space-y-2">
          {(
            [
              { value: "all", label: "All customers", hint: "Everyone who has ordered from you" },
              { value: "inactive_30", label: "Inactive 30+ days", hint: "Haven't placed an order in over a month" },
              { value: "vip", label: "VIP customers", hint: "Loyal customers with 3 or more orders" },
            ] as { value: SmsAudience; label: string; hint: string }[]
          ).map((opt) => (
            <button
              key={opt.value}
              onClick={() => setAudience(opt.value)}
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors text-left",
                audience === opt.value
                  ? "border-leaf-500 bg-leaf-50"
                  : "border-ink-100 hover:bg-ink-50"
              )}
            >
              {/* Radio dot */}
              <div
                className={cn(
                  "w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors",
                  audience === opt.value ? "border-leaf-500" : "border-ink-300"
                )}
              >
                {audience === opt.value && (
                  <div className="w-2 h-2 rounded-full bg-brand" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p
                  className={cn(
                    "text-sm font-medium",
                    audience === opt.value ? "text-leaf-700" : "text-ink-900"
                  )}
                >
                  {opt.label}
                </p>
                <p className="text-[11px] text-ink-400">{opt.hint}</p>
              </div>
              <span
                className={cn(
                  "text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0",
                  audience === opt.value
                    ? "bg-leaf-100 text-leaf-700"
                    : "bg-ink-100 text-ink-500"
                )}
              >
                {audienceCounts[opt.value]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Message composer */}
      <div className="bg-surface rounded-2xl border border-ink-100 p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-medium text-ink-500">Message</p>
          <span
            className={cn(
              "text-[11px] tabular-nums",
              charCount > MAX_CHARS ? "text-pepper-600 font-semibold" : "text-ink-400"
            )}
          >
            {charCount} / {MAX_CHARS} chars · {smsCount} SMS
          </span>
        </div>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={`Hi {name}! We have a special offer just for you — use code SAVE20 for 20% off your next order. Valid today only!`}
          rows={5}
          maxLength={MAX_CHARS}
          className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 text-sm focus:outline-none focus:border-leaf-500 bg-surface resize-none leading-relaxed"
        />
        <p className="text-[11px] text-ink-400 mt-2">
          Use{" "}
          <span className="font-mono bg-ink-50 px-1 rounded text-ink-700">
            {"{name}"}
          </span>{" "}
          to personalize with the customer&rsquo;s first name. Each SMS is 160 characters.
        </p>
      </div>

      {/* Live preview */}
      {message && (
        <div className="bg-ink-50 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-ink-500 mb-1.5">
            Preview · as seen by Ahmed
          </p>
          <p className="text-sm text-ink-700 leading-relaxed whitespace-pre-wrap">
            {previewText}
          </p>
        </div>
      )}

      {/* Error */}
      {error && (
        <p className="text-sm text-pepper-600 bg-pepper-100 rounded-xl px-3 py-2.5">
          {error}
        </p>
      )}

      {/* Send button */}
      <button
        disabled={!message.trim() || charCount > MAX_CHARS || recipientCount === 0 || sending}
        onClick={() => setShowConfirm(true)}
        className="w-full py-3 bg-brand text-white font-semibold rounded-xl hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 text-sm"
      >
        {sending ? (
          <>Sending…</>
        ) : (
          <>
            <Send size={15} />
            Send to {recipientCount} customer{recipientCount === 1 ? "" : "s"}
          </>
        )}
      </button>

      {recipientCount === 0 && (
        <p className="text-xs text-center text-ink-400">
          No customers in this segment yet.
        </p>
      )}

      {/* Confirmation modal */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/40 backdrop-blur-sm px-4"
          onClick={() => setShowConfirm(false)}
        >
          <div
            className="bg-surface rounded-2xl p-6 w-full max-w-sm shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-10 rounded-xl bg-leaf-50 flex items-center justify-center mb-4">
              <MessageSquare size={20} className="text-leaf-600" />
            </div>
            <h3 className="font-bold text-ink-900 text-base">Send this campaign?</h3>
            <p className="text-sm text-ink-500 mt-2 leading-relaxed">
              This will send an SMS to{" "}
              <span className="font-semibold text-ink-900">
                {recipientCount} customer{recipientCount === 1 ? "" : "s"}
              </span>
              . This action cannot be undone.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                onClick={() => setShowConfirm(false)}
                className="flex-1 py-2.5 rounded-xl border border-ink-200 text-ink-600 font-medium text-sm hover:bg-ink-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSend}
                className="flex-1 py-2.5 rounded-xl bg-brand text-white font-semibold text-sm hover:bg-brand-hover transition-colors"
              >
                Send now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
