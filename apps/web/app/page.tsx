import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bike,
  Plus,
  Store,
} from "lucide-react";
import { KitchenStory } from "./_components/kitchen-story";
import { PlatformPreview } from "./_components/platform-preview";
import { DemoModal } from "./_components/demo-modal";
import {
  getCachedIndexableStorefronts,
  withFallback,
} from "@/lib/supabase/storefront-cache";
import { transformImage } from "@/lib/images";
import { storefrontHost, storefrontUrl } from "@/lib/site";
import "./foodo.css";

export const revalidate = 3600;

const problems = [
  {
    pain: "Orders get lost in your DMs.",
    fix: "Every order lands on one screen, with the address and the money.",
  },
  {
    pain: "“Please send your transfer screenshot.”",
    fix: "Customers pay when they order. You only cook paid orders.",
  },
  {
    pain: "The delivery app owns your customers.",
    fix: "Your page, your customers. See who orders and who comes back.",
  },
];

const questions = [
  [
    "How much does Foodo cost?",
    "We’ll go through the price for your restaurant on your demo call. That includes our fee, payment fees and delivery.",
  ],
  [
    "Do my customers need to download an app?",
    "No. They open your link and order in their browser, on any phone.",
  ],
  [
    "Can I use my own riders?",
    "Yes. Send the pickup and delivery details to your rider on WhatsApp, or book a rider from the order.",
  ],
  [
    "What do I need to get started?",
    "Your menu, a few photos and the bank account you want to be paid into. We’ll help you with the rest.",
  ],
];

export default async function LandingPage() {
  const restaurants = await withFallback(
    getCachedIndexableStorefronts(),
    [],
    "landing:storefronts",
  );

  return (
    <main className="foodo-home" id="top">
      <header className="foodo-nav">
        <a className="brand-link" href="#top" aria-label="Foodo home">
          <img src="/foodo/logo.svg" width="104" height="28" alt="Foodo" />
        </a>
        <nav aria-label="Main navigation">
          <a href="#how">How it works</a>
          <a href="#platform">Dashboard</a>
          <a href="/restaurants">Restaurants</a>
        </nav>
        <div className="nav-end">
          <a className="login" href="/dashboard/login">
            Sign in
          </a>
          <DemoModal className="demo-trigger nav-demo" compact />
        </div>
      </header>

      <KitchenStory />

      <section className="problems" aria-labelledby="problems-title">
        <p className="kicker">Why restaurants switch</p>
        <h2 id="problems-title">
          Selling online shouldn’t
          <br /> be this hard.
        </h2>
        <ol className="problem-list">
          {problems.map((p, i) => (
            <li key={p.pain}>
              <span className="problem-index">0{i + 1}</span>
              <p className="problem-pain">{p.pain}</p>
              <p className="problem-fix">
                <BadgeCheck size={18} aria-hidden="true" />
                {p.fix}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <PlatformPreview />

      <section className="steps" id="how" aria-labelledby="steps-title">
        <p className="kicker">How it works</p>
        <h2 id="steps-title">Start selling in three steps.</h2>
        <div className="steps-grid">
          <article>
            <div className="step-art menu-art" aria-hidden="true">
              <div className="menu-print">
                <small>nkechis.foodo.ng</small>
                <strong>Lunch menu</strong>
                <div>
                  Jollof &amp; chicken <b>₦6,500</b>
                </div>
                <div>
                  Chilled zobo <b>₦1,200</b>
                </div>
              </div>
            </div>
            <span className="step-number">1</span>
            <h3>Share your link.</h3>
            <p>
              Put it in your Instagram bio, your WhatsApp status or on a QR code
              at the counter. Customers order from their phone. No app to
              download.
            </p>
          </article>
          <article>
            <div className="step-art receipt-art" aria-hidden="true">
              <div className="receipt-print">
                <span>
                  <BadgeCheck size={17} /> Payment confirmed
                </span>
                <strong>₦14,200</strong>
                <div>
                  <small>Order #1042</small>
                  <small>Paid by card</small>
                </div>
              </div>
            </div>
            <span className="step-number">2</span>
            <h3>Get paid orders.</h3>
            <p>
              Customers pay when they order. The order shows up on your screen,
              already paid. No screenshots to check.
            </p>
          </article>
          <article>
            <div className="step-art dispatch-art" aria-hidden="true">
              <div className="dispatch-print">
                <span>
                  <Store size={18} />
                  <i />
                  <Bike size={18} />
                </span>
                <strong>Pickup at Nkechi’s Kitchen</strong>
                <small>Deliver to Wuse 2</small>
              </div>
            </div>
            <span className="step-number">3</span>
            <h3>Deliver your way.</h3>
            <p>
              Book a rider from the order, or send the pickup details to your
              own rider on WhatsApp. Your customer can track it.
            </p>
          </article>
        </div>
      </section>

      {restaurants.length > 0 && (
        <section className="proof" aria-labelledby="proof-title">
          <div className="proof-top">
            <div>
              <p className="kicker">On Foodo today</p>
              <h2 id="proof-title">Real restaurants. Real orders.</h2>
            </div>
            <a className="proof-all" href="/restaurants">
              See all restaurants <ArrowRight size={16} />
            </a>
          </div>
          <div
            className={
              restaurants.length >= 6 ? "proof-rail is-moving" : "proof-rail"
            }
          >
            {[0, 1].map((copy) =>
              copy === 1 && restaurants.length < 6 ? null : (
                <ul
                  key={copy}
                  className="proof-list"
                  aria-hidden={copy === 1 ? true : undefined}
                >
                  {restaurants.map((r) => (
                    <li key={r.slug}>
                      <a
                        href={storefrontUrl(r.slug)}
                        tabIndex={copy === 1 ? -1 : undefined}
                      >
                        {r.logo_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={transformImage(r.logo_url, {
                              width: 48,
                              height: 48,
                            })}
                            alt=""
                            width={48}
                            height={48}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <span className="proof-initial">
                            {r.name.charAt(0)}
                          </span>
                        )}
                        <span>
                          <b>{r.name}</b>
                          <small>{storefrontHost(r.slug)}</small>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ),
            )}
          </div>
        </section>
      )}

      <section className="questions" id="questions">
        <div>
          <p className="kicker">Questions</p>
          <h2>What owners ask us.</h2>
        </div>
        <div>
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={20} aria-hidden="true" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="demo-close">
        <div>
          <p className="kicker">See it with your menu</p>
          <h2>
            Bring your menu.
            <br />
            We’ll show you the rest.
          </h2>
          <p>
            We’ll walk you through a real order, from your customer’s phone to
            your kitchen, using your own dishes.
          </p>
        </div>
        <DemoModal />
      </section>

      <footer>
        <div>
          <img src="/foodo/logo.svg" width="104" height="28" alt="Foodo" />
          <p>Built in Abuja for Nigerian kitchens.</p>
        </div>
        <nav aria-label="Footer">
          <a href="/restaurants">Restaurants</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/support">
            Support <ArrowUpRight size={14} />
          </a>
        </nav>
      </footer>
    </main>
  );
}
