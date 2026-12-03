"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  Check,
  ChefHat,
  ClipboardList,
  Store,
  UsersRound,
} from "lucide-react";

const views = [
  {
    title: "Orders",
    Icon: ClipboardList,
    description:
      "See what’s paid, what’s cooking and what’s waiting for a rider.",
  },
  {
    title: "Customers",
    Icon: UsersRound,
    description: "Look up a regular’s orders before you send their next offer.",
  },
  {
    title: "Sales",
    Icon: BarChart3,
    description:
      "Compare trading days and see which dishes earn their place on the menu.",
  },
];
const tickets = [
  {
    order: "1042",
    name: "Tolu A.",
    time: "12:40pm",
    dish: "2 × Jollof & chicken",
    drink: "1 × Zobo",
    amount: "14,200",
    status: "Preparing",
  },
  {
    order: "1041",
    name: "Amaka O.",
    time: "12:32pm",
    dish: "1 × Ofada rice & stew",
    drink: "1 × Zobo",
    amount: "7,800",
    status: "Ready",
  },
  {
    order: "1040",
    name: "Chidi E.",
    time: "12:18pm",
    dish: "2 × Beef suya",
    drink: "2 × Zobo",
    amount: "12,000",
    status: "Delivered",
  },
];
const customers = [
  {
    name: "Tolu A.",
    initials: "TA",
    orders: 8,
    spend: "76,400",
    favourite: "Jollof & chicken",
  },
  {
    name: "Amaka O.",
    initials: "AO",
    orders: 5,
    spend: "39,000",
    favourite: "Ofada rice & stew",
  },
  {
    name: "Chidi E.",
    initials: "CE",
    orders: 3,
    spend: "36,000",
    favourite: "Beef suya",
  },
];
const week = [64000, 78000, 72000, 98000, 124000, 152000, 96000];
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const money = (value: number) => "₦ " + value.toLocaleString("en-NG");

export function PlatformPreview() {
  const [view, setView] = useState(0),
    [selected, setSelected] = useState(0),
    [day, setDay] = useState(5);
  const ticket = tickets[selected],
    customer = customers[selected];
  return (
    <section className="platform" id="platform">
      <div className="product-intro">
        <p className="kicker">
          <Store size={16} /> Restaurant dashboard
        </p>
        <h2>See what needs your attention.</h2>
        <p>
          During service, that’s the next order on the pass. After closing, it’s
          which dishes sold and who came back.
        </p>
        <div className="view-switch" aria-label="Dashboard preview">
          {views.map(({ title, Icon, description }, i) => (
            <button
              key={title}
              aria-pressed={view === i}
              onClick={() => {
                setView(i);
                setSelected(0);
              }}
            >
              <Icon size={21} />
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </div>
      </div>
      <div className="desk-mat">
        <div className="desk-window">
          <div className="desk-bar">
            <span className="desk-brand">
              <ChefHat size={17} /> Nkechi’s Kitchen
            </span>
            <span className="sample">Sample workspace</span>
          </div>
          <div className="desk-body">
            <div className="desk-title">
              <div>
                <small>{view === 2 ? "Weekly report" : "Lunch service"}</small>
                <h3>
                  {["Order queue", "Customer book", "Sales overview"][view]}
                </h3>
              </div>
              <span className="desk-count">
                {view === 0
                  ? "3 orders"
                  : view === 1
                    ? "3 customers"
                    : "7 days"}
              </span>
            </div>
            {view === 0 && (
              <>
                <div className="desk-rows">
                  {tickets.map((t, i) => (
                    <button
                      key={t.order}
                      aria-pressed={i === selected}
                      onClick={() => setSelected(i)}
                    >
                      <span>
                        <b>#{t.order}</b>
                        <small>
                          {t.time} · {t.name}
                        </small>
                      </span>
                      <span className={"order-pill tone-" + i}>{t.status}</span>
                    </button>
                  ))}
                </div>
                <div className="detail-slip">
                  <div className="slip-heading">
                    <strong>Kitchen ticket #{ticket.order}</strong>
                    <span>
                      <Check size={12} /> Paid
                    </span>
                  </div>
                  <p>
                    {ticket.dish}
                    <br />
                    {ticket.drink}
                  </p>
                  <div className="slip-total">
                    <span>Order total</span>
                    <b>₦ {ticket.amount}</b>
                  </div>
                </div>
              </>
            )}
            {view === 1 && (
              <>
                <div className="desk-rows">
                  {customers.map((c, i) => (
                    <button
                      key={c.name}
                      aria-pressed={selected === i}
                      onClick={() => setSelected(i)}
                    >
                      <span className="customer-id">
                        <i>{c.initials}</i>
                        <b>{c.name}</b>
                      </span>
                      <span>{c.orders} orders</span>
                    </button>
                  ))}
                </div>
                <div className="detail-slip">
                  <div className="slip-heading">
                    <strong>{customer.name}’s order history</strong>
                  </div>
                  <p>
                    Most ordered dish
                    <br />
                    <b>{customer.favourite}</b>
                  </p>
                  <div className="slip-total">
                    <span>Total spend</span>
                    <b>₦ {customer.spend}</b>
                  </div>
                </div>
              </>
            )}
            {view === 2 && (
              <>
                <div className="sales-total">
                  <small>Sales this week</small>
                  <strong>{money(week.reduce((a, b) => a + b, 0))}</strong>
                </div>
                <div className="sales-bars">
                  {week.map((value, i) => (
                    <button
                      key={i}
                      aria-label={days[i] + ", " + money(value)}
                      aria-pressed={day === i}
                      onClick={() => setDay(i)}
                    >
                      <span style={{ height: (value / 152000) * 100 + "%" }} />
                      <small>{days[i]}</small>
                    </button>
                  ))}
                </div>
                <div className="slip-total">
                  <span>{days[day]} sales</span>
                  <b>{money(week[day])}</b>
                </div>
                <div className="best-dish">
                  <small>Top dish this week</small>
                  <b>Jollof &amp; chicken</b>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
