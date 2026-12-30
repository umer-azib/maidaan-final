// The website's front page. Phones use WelcomeScene.tsx, so nothing here is part of the Android app.
import React, { useEffect, useRef, useState } from "react";
import { Redirect, router } from "expo-router";
import { useAppearanceStore } from "../../store/useAppearanceStore";
import { useAuthStore } from "../../store/useAuthStore";
import { androidAppUrl } from "../../utils/androidApp";
import { AppearanceButton } from "../theme/AppearanceControls";
import { FEATURES, MENU, PROBLEMS, QUESTIONS, SCREENS, STEPS, VENUE_POINTS } from "../landing/content";
import "../landing/landing.css";

const APK_URL = androidAppUrl(process.env.EXPO_PUBLIC_ANDROID_APK_URL);
const PROJECT_URL = "https://github.com/zaeemafzal-hub/Maidaan-Ai-sports-Coach-and-Matchmaking";

/** A real link that opens the page without loading the site again. */
function PageLink({ to, ...props }: { to: "/login" | "/create-account" | "/support" } & React.ComponentProps<"a">) {
  return (
    <a
      {...props}
      href={to}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        router.push(to);
      }}
    />
  );
}

/** Moves to a section, and moves the keyboard there too. The address stays the same, so Back still works. */
function SectionLink({ id, onGo, ...props }: { id: string; onGo?: () => void } & React.ComponentProps<"a">) {
  return (
    <a
      {...props}
      href={`#${id}`}
      onClick={(event) => {
        event.preventDefault();
        onGo?.();
        const section = document.getElementById(id);
        section?.focus({ preventScroll: true });
        section?.scrollIntoView();
      }}
    />
  );
}

const Brand = () => (
  <span className="lp-brand">
    Ma<span className="lp-orange">i</span>daan
  </span>
);

function Header() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <header
      className="lp-header"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        close();
        button.current?.focus();
      }}
    >
      <div className="lp-wrap lp-bar">
        <SectionLink id="top" className="lp-home" aria-label="Maidaan, back to top" onGo={close}>
          <Brand />
        </SectionLink>
        <nav id="lp-menu" aria-label="Main" className={open ? "lp-nav lp-open" : "lp-nav"}>
          {MENU.map(({ id, label }) => (
            <SectionLink key={id} id={id} onGo={close}>
              {label}
            </SectionLink>
          ))}
          <PageLink to="/login">Log in</PageLink>
        </nav>
        <div className="lp-tools">
          <AppearanceButton />
          <PageLink to="/create-account" className="lp-button lp-small">Get started</PageLink>
          <button
            ref={button}
            type="button"
            className="lp-burger"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="lp-menu"
            onClick={() => setOpen(!open)}
          >
            <span aria-hidden="true">{open ? "✕" : "☰"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}

function Section({ id, eyebrow, title, intro, children }: { id: string; eyebrow: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-title`} className="lp-section">
      <div className="lp-wrap">
        <p className="lp-eyebrow">{eyebrow}</p>
        <h2 id={`${id}-title`}>{title}</h2>
        {intro ? <p className="lp-intro">{intro}</p> : null}
        {children}
      </div>
    </section>
  );
}

const Cards = ({ items }: { items: { title: string; text: string }[] }) => (
  <ul className="lp-cards">
    {items.map(({ title, text }) => (
      <li key={title} className="lp-card">
        <h3>{title}</h3>
        <p>{text}</p>
      </li>
    ))}
  </ul>
);

function HowItWorks() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: React.KeyboardEvent) => {
    const last = STEPS.length - 1;
    const next = { ArrowRight: active === last ? 0 : active + 1, ArrowLeft: active === 0 ? last : active - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };
  return (
    <>
      <div role="tablist" aria-label="Who are you?" className="lp-tabs" onKeyDown={onKeyDown}>
        {STEPS.map(({ id, label }, index) => (
          <button
            key={id}
            ref={(element) => { tabs.current[index] = element; }}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-controls={`panel-${id}`}
            aria-selected={index === active}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
          >
            {label}
          </button>
        ))}
      </div>
      {STEPS.map(({ id, steps }, index) => (
        <div key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} tabIndex={0} hidden={index !== active}>
          <ol className="lp-cards">
            {steps.map(({ title, text }, step) => (
              <li key={title} className="lp-card">
                <span className="lp-number" aria-hidden="true">{step + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </>
  );
}

const Screenshot = ({ file, alt }: { file: string; alt: string }) => (
  <img src={`/site/${file}.webp`} alt={alt} width={585} height={1200} loading="lazy" decoding="async" className="lp-screen" />
);

export default function WelcomeScene() {
  const scheme = useAppearanceStore((state) => state.resolved);
  const signedIn = useAuthStore((state) => state.authStatus === "READY");
  const page = useRef<HTMLDivElement>(null);
  // Lets the arrow and Page Down keys scroll at once, without a click first.
  useEffect(() => page.current?.focus({ preventScroll: true }), []);

  // The start page knows where each role belongs. Redirect waits until this page is the one on screen.
  if (signedIn) return <Redirect href="/" />;
  return (
    <div ref={page} tabIndex={-1} className="lp" data-scheme={scheme}>
      <SectionLink id="main" className="lp-skip">Skip to content</SectionLink>
      <div id="top" tabIndex={-1} />
      <Header />
      <main id="main" tabIndex={-1}>
        <div className="lp-wrap lp-hero">
          <div className="lp-copy">
            <p className="lp-eyebrow">A PLACE FOR EVERY PLAYER</p>
            <h1>
              Less scrolling.<br />More <span className="lp-orange">playing.</span>
            </h1>
            <p className="lp-lead">Find a match. Book your next court.<br />Build your game with an AI coach.</p>
            <div className="lp-actions">
              <PageLink to="/create-account" className="lp-button">Get started <span aria-hidden="true">↗</span></PageLink>
              <PageLink to="/login" className="lp-button lp-secondary">I already have an account</PageLink>
            </div>
            <p className="lp-note">Cricket · Football · Padel · Badminton</p>
            <p className="lp-note">Now in Lahore. Listings are demos, and bookings are paid at the venue.</p>
          </div>
          <img src="/site/hero.webp" alt="" width={1080} height={720} fetchPriority="high" className="lp-art" />
        </div>

        <Section id="problem" eyebrow="The problem" title="Playing should be the easy part.">
          <Cards items={PROBLEMS} />
        </Section>

        <Section id="features" eyebrow="Features" title="Everything between you and the game.">
          <Cards items={FEATURES} />
        </Section>

        <Section id="how" eyebrow="How it works" title="Three steps to your next game.">
          <HowItWorks />
        </Section>

        <Section id="screens" eyebrow="The app" title="See it before you sign up." intro="Real screens from the app, taken with test accounts and demo listings.">
          <ul className="lp-screens" tabIndex={0} aria-label="App screenshots">
            {SCREENS.map(({ file, title, alt }) => (
              <li key={file}>
                <Screenshot file={file} alt={alt} />
                <h3>{title}</h3>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="venues" eyebrow="For venues" title="Fill your empty hours." intro="Put your courts in front of players in Lahore, and manage every booking from one calendar.">
          <div className="lp-split">
            <div>
              <Cards items={VENUE_POINTS} />
              <PageLink to="/create-account" className="lp-button">List your venue</PageLink>
              <p className="lp-note">Create an account first, then choose Register a Sports Venue in your profile.</p>
            </div>
            <Screenshot file="calendar" alt="Venue calendar for a cricket net, with hourly slots, prices and opening hours" />
          </div>
        </Section>

        {APK_URL ? (
          <Section id="android" eyebrow="Android app" title="Take Maidaan with you." intro="The same account and the same matches, on your Android phone.">
            <a href={APK_URL} className="lp-button">Download for Android</a>
            <p className="lp-note">This is a direct download, not Google Play. Your phone may ask you to allow it.</p>
          </Section>
        ) : null}

        <Section id="faq" eyebrow="FAQ" title="Good questions.">
          <div className="lp-faq">
            {QUESTIONS.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </Section>
      </main>
      <footer className="lp-footer">
        <div className="lp-wrap">
          <Brand />
          <nav aria-label="Footer">
            {MENU.map(({ id, label }) => <SectionLink key={id} id={id}>{label}</SectionLink>)}
            <PageLink to="/login">Log in</PageLink>
            <PageLink to="/create-account">Get started</PageLink>
            <PageLink to="/support">Contact support</PageLink>
          </nav>
          <p>To contact support, log in and open Help from the menu.</p>
          <p><a href={PROJECT_URL} target="_blank" rel="noreferrer">Based on the original project by Zaeem Afzal</a></p>
        </div>
      </footer>
    </div>
  );
}
