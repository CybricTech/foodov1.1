import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bike,
  Store,
} from "lucide-react";
import { KitchenStory } from "./_components/kitchen-story";
import { PlatformPreview } from "./_components/platform-preview";
import { DemoModal } from "./_components/demo-modal";
import { FlightTour } from "./_components/flight-tour";
import "./foodo.css";

export default function LandingPage() {
  return (
    <main className="foodo-home" id="top">
      <FlightTour />
      <header className="foodo-nav">
        <a className="brand-link" href="#top" aria-label="Foodo home">
          <img src="/foodo/logo.svg" width="110" height="30" alt="Foodo" />
        </a>
        <nav aria-label="Main navigation">
          <a href="#platform">Dashboard</a>
          <a href="#experience">Kitchen tour</a>
          <a href="/restaurants">Restaurants</a>
        </nav>
        <a className="login" href="/dashboard/login">
          Sign in <ArrowUpRight size={16} />
        </a>
      </header>
      <KitchenStory />
      <PlatformPreview />
      <section className="service-tools" aria-labelledby="tools-title">
        <p className="kicker">
          <Store size={16} /> Direct ordering
        </p>
        <h2 id="tools-title">From a menu link to a paid order.</h2>
        <div className="tools-grid">
          <article>
            <div className="tool-art menu-art" aria-hidden="true">
              <div className="menu-print">
                <small>Nkechi’s Kitchen</small>
                <strong>Lunch menu</strong>
                <div>
                  Jollof &amp; chicken <b>₦ 6,500</b>
                </div>
                <div>
                  Zobo, chilled <b>₦ 1,200</b>
                </div>
              </div>
            </div>
            <h3>A menu you can send anywhere.</h3>
            <p>
              Put your storefront link in your Instagram bio, share it on
              WhatsApp or print a QR code for the counter. Guests order in their
              browser.
            </p>
          </article>
          <article>
            <div className="tool-art receipt-art" aria-hidden="true">
              <div className="receipt-print">
                <span>
                  <BadgeCheck size={17} /> Payment confirmed
                </span>
                <strong>₦ 14,200</strong>
                <div>
                  <small>Order #1042</small>
                  <small>Paystack</small>
                </div>
              </div>
            </div>
            <h3>Confirm payment before you cook.</h3>
            <p>
              Foodo checks the payment with Paystack. Your team can start the
              order without asking the customer to send a transfer screenshot.
            </p>
          </article>
          <article>
            <div className="tool-art dispatch-art" aria-hidden="true">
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
            <h3>Choose who handles delivery.</h3>
            <p>
              Book a rider from the order card or share pickup details with your
              own rider over WhatsApp. The kitchen works from the same ticket.
            </p>
          </article>
        </div>
      </section>
      <section className="questions" id="questions">
        <div>
          <p className="kicker">Getting started</p>
          <h2>Questions from restaurant owners.</h2>
        </div>
        <div>
          {[
            [
              "What will Foodo cost my restaurant?",
              "During your demo, we’ll walk through the plan for your restaurant, including platform fees, payment processing and delivery charges.",
            ],
            [
              "Do my customers need an app?",
              "They order in their browser through your storefront link. Share it anywhere your diners already follow you.",
            ],
            [
              "Can I keep my own riders?",
              "Yes. Send the pickup and drop-off details to your rider over WhatsApp. You can also request a rider from an order card.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ArrowDownRight size={21} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="demo-close">
        <div>
          <p className="kicker">A walkthrough for your team</p>
          <h2>
            Bring your menu.
            <br />
            We’ll show you the rest.
          </h2>
          <p>
            See how your customers would order, what your kitchen would receive
            and how you’d track the sale.
          </p>
        </div>
        <DemoModal />
      </section>
      <footer>
        <div>
          <img src="/foodo/logo.svg" width="115" height="32" alt="Foodo" />
          <p>Built in Abuja for Nigerian kitchens.</p>
        </div>
        <nav aria-label="Footer">
          <a href="/restaurants">Restaurants</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/support">
            Support <ArrowRight size={14} />
          </a>
        </nav>
      </footer>
    </main>
  );
}
