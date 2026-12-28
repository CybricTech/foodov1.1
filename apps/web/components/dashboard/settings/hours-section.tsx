"use client";

import { useState } from "react";
import { CalendarOff, X } from "lucide-react";
import { cn } from "@foodo/ui";
import type { OpeningHours } from "@foodo/utils";
import { clock, copyHoursToAll, DAYS, DEFAULT_HOURS, daysOffLabel, daysOffRange, type ScheduleForm } from "@/lib/settings-form";
import { Card, ErrorNote, Switch, SwitchRow, TextField, inputCls, primaryBtn, quietBtn, useForm } from "./ui";

export function HoursSection({ acceptsOrders }: { acceptsOrders: boolean }) {
  const { form, set, error } = useForm();
  const [copied, setCopied] = useState("");
  const hours = form.hours;

  const setDay = (key: string, patch: Partial<OpeningHours[string]>) => {
    setCopied("");
    set("hours", { ...hours!, [key]: { ...(hours![key] ?? { ...DEFAULT_HOURS[key], enabled: false }), ...patch } });
  };

  return (
    <>
      {!acceptsOrders && (
        <Card title="Your store is closed" note="Customers see this until you open again.">
          <TextField
            label="Message to customers"
            multiline
            maxLength={200}
            value={form.closureMessage}
            onChange={(v) => set("closureMessage", v)}
            placeholder="Taking a short break. Back tomorrow at noon."
          />
        </Card>
      )}

      <Card title="Opening hours" note="Customers can’t order outside these hours.">
        {!hours ? (
          <div className="rounded-2xl bg-ink-50 p-4">
            <p className="text-[15px] leading-6 text-ink-700">You haven’t set any hours, so customers can order at any time.</p>
            <button type="button" onClick={() => set("hours", DEFAULT_HOURS)} className={cn(primaryBtn, "mt-3")}>
              Set your hours
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-ink-100">
            {DAYS.map(({ key, label }) => {
              const day = hours[key] ?? { ...DEFAULT_HOURS[key], enabled: false };
              const timed = !!day.open && !!day.close;
              return (
                <li key={key} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Switch on={day.enabled} onChange={(enabled) => setDay(key, { enabled })} label={`Open on ${label}`} />
                    <span className={cn("w-24 text-[15px] font-medium", day.enabled ? "text-ink-900" : "text-ink-500")}>{label}</span>
                    {day.enabled ? (
                      <>
                        {timed && (
                          <button
                            type="button"
                            onClick={() => {
                              set("hours", copyHoursToAll(hours, key));
                              setCopied(key);
                            }}
                            aria-label={`Copy ${label}’s hours to every day`}
                            className="ml-auto min-h-9 flex-shrink-0 text-[13px] font-semibold text-leaf-700 hover:underline underline-offset-4 sm:order-last cursor-pointer"
                          >
                            {copied === key ? "Copied" : "Copy to all"}
                          </button>
                        )}
                        <div className="flex w-full items-center gap-2 sm:w-auto">
                          <input
                            type="time"
                            aria-label={`${label} opens`}
                            value={day.open}
                            onChange={(e) => setDay(key, { open: e.target.value })}
                            className={cn(inputCls, "min-w-0 flex-1 sm:w-[124px] sm:flex-none")}
                          />
                          <span className="text-[14px] text-ink-500">to</span>
                          <input
                            type="time"
                            aria-label={`${label} closes`}
                            value={day.close}
                            onChange={(e) => setDay(key, { close: e.target.value })}
                            className={cn(inputCls, "min-w-0 flex-1 sm:w-[124px] sm:flex-none")}
                          />
                        </div>
                      </>
                    ) : (
                      <span className="text-[14px] text-ink-500">Closed</span>
                    )}
                  </div>
                  {day.enabled && timed && day.close <= day.open && (
                    <p className="mt-1.5 text-[13px] text-ink-500 sm:pl-[168px]">
                      {day.close === day.open ? "Open 24 hours" : `Closes at ${clock(day.close)} the next morning`}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {error("hours") && <ErrorNote>{error("hours")}</ErrorNote>}
        <p role="status" className={cn("text-[13px] text-ink-500", !copied && "sr-only")}>
          {copied && "Every day now has the same hours. Closed days stay closed."}
        </p>
      </Card>

      <PreOrders />
    </>
  );
}

function PreOrders() {
  const { form, set, error } = useForm();
  const s = form.schedule;
  const update = (patch: Partial<ScheduleForm>) => set("schedule", { ...s, ...patch });
  return (
    <Card
      title="Pre-orders"
      note="Customers can order ahead for a time they choose, even while you’re closed. They pay when they order, and it joins your queue at the right time."
    >
      <SwitchRow title="Take pre-orders" on={s.enabled} onChange={(enabled) => update({ enabled })} />
      {s.enabled && (
        <>
          <div className="grid gap-4 border-t border-ink-100 pt-4 sm:grid-cols-2">
            <TextField label="How far ahead" hint="The furthest ahead a customer can order." after="hours" inputMode="numeric" value={s.horizonHours} onChange={(v) => update({ horizonHours: v })} />
            <TextField label="Notice you need" hint="The soonest a customer can choose." after="min" inputMode="numeric" value={s.noticeMinutes} onChange={(v) => update({ noticeMinutes: v })} />
            <div>
              <p id="slot-size" className="mb-1.5 text-[14px] font-medium text-ink-700">Time between slots</p>
              <div role="radiogroup" aria-labelledby="slot-size" className="grid h-11 grid-cols-3 rounded-full bg-ink-50 p-1">
                {[15, 30, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={s.slotMinutes === m}
                    onClick={() => update({ slotMinutes: m })}
                    className={cn(
                      "rounded-full text-[14px] font-semibold cursor-pointer",
                      s.slotMinutes === m ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900",
                    )}
                  >
                    {m === 60 ? "1 hour" : `${m} min`}
                  </button>
                ))}
              </div>
            </div>
            <TextField label="Orders per slot" hint="A reminder for you. Customers can still book." placeholder="No limit" inputMode="numeric" value={s.perSlot} onChange={(v) => update({ perSlot: v })} />
            <TextField label="Remind me before" after="min" inputMode="numeric" value={s.remindMinutes} onChange={(v) => update({ remindMinutes: v })} />
            <TextField label="Customers can cancel until" hint="Before their time. After that, only you can." after="min" inputMode="numeric" value={s.cancelMinutes} onChange={(v) => update({ cancelMinutes: v })} />
          </div>
          {error("schedule") && <ErrorNote>{error("schedule")}</ErrorNote>}
          <DaysOff ranges={s.daysOff} onChange={(daysOff) => update({ daysOff })} />
        </>
      )}
    </Card>
  );
}

function DaysOff({ ranges, onChange }: { ranges: ScheduleForm["daysOff"]; onChange: (r: ScheduleForm["daysOff"]) => void }) {
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [partDay, setPartDay] = useState(false);
  const [times, setTimes] = useState({ from: "09:00", to: "17:00" });
  const [problem, setProblem] = useState("");
  const today = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);
  const upcoming = ranges.filter((r) => Date.parse(r.to) > Date.now()).sort((a, b) => a.from.localeCompare(b.from));

  function add() {
    const range = daysOffRange(from, to || from, partDay ? times : undefined);
    if (!range) return setProblem(from ? "The end must be after the start." : "Choose the first day.");
    if (Date.parse(range.to) <= Date.now()) return setProblem("Those days have passed.");
    onChange([...upcoming, range]);
    setAdding(false);
    setFrom("");
    setTo("");
    setPartDay(false);
    setProblem("");
  }

  const box = "min-w-0 flex-1";
  return (
    <div className="border-t border-ink-100 pt-4">
      <p className="text-[15px] font-medium text-ink-900">Days off</p>
      <p className="mt-0.5 text-[13px] text-ink-500">Customers can’t choose these days for a pre-order.</p>
      {upcoming.length > 0 && (
        <ul className="mt-3 space-y-2">
          {upcoming.map((r) => (
            <li key={`${r.from}|${r.to}`} className="flex items-center justify-between gap-3 rounded-xl bg-ink-50 py-1 pl-3.5 pr-1 text-[15px] text-ink-900">
              {daysOffLabel(r)}
              <button
                type="button"
                onClick={() => onChange(upcoming.filter((x) => x !== r))}
                aria-label={`Remove ${daysOffLabel(r)}`}
                className="flex size-9 flex-shrink-0 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100 hover:text-ink-900 cursor-pointer"
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className="mt-3 space-y-3 rounded-2xl p-4 ring-1 ring-inset ring-ink-200">
          <div className="grid gap-3 sm:grid-cols-2">
            {([["First day", from, setFrom, today, "from"], ["Last day", to || from, setTo, from || today, "to"]] as const).map(([label, value, setValue, min, end]) => (
              <label key={label} className="block text-[14px] font-medium text-ink-700">
                {label}
                <span className="mt-1.5 flex gap-2">
                  <input type="date" min={min} value={value} onChange={(e) => setValue(e.target.value)} className={cn(inputCls, box)} />
                  {partDay && (
                    <input
                      type="time"
                      aria-label={end === "from" ? "Starts at" : "Ends at"}
                      value={times[end]}
                      onChange={(e) => setTimes((t) => ({ ...t, [end]: e.target.value }))}
                      className={cn(inputCls, box)}
                    />
                  )}
                </span>
              </label>
            ))}
          </div>
          <label className="flex min-h-9 items-center gap-2.5 text-[14px] text-ink-700 cursor-pointer">
            <input type="checkbox" checked={partDay} onChange={(e) => setPartDay(e.target.checked)} className="size-5 accent-leaf-600" />
            Only part of the day
          </label>
          {problem && <ErrorNote>{problem}</ErrorNote>}
          <div className="flex gap-2">
            <button type="button" onClick={add} className={primaryBtn}>Add</button>
            <button type="button" onClick={() => { setAdding(false); setProblem(""); }} className={quietBtn}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={cn(quietBtn, "mt-3")}>
          <CalendarOff size={17} /> Add days off
        </button>
      )}
    </div>
  );
}
