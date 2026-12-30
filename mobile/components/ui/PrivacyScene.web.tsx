// The website's Privacy Policy, in the same design as the front page. Phones use PrivacyScene.tsx.
import React, { useEffect, useRef } from "react";
import { useAppearanceStore } from "../../store/useAppearanceStore";
import { useAuthStore } from "../../store/useAuthStore";
import { AppearanceButton } from "../theme/AppearanceControls";
import { POLICY, POLICY_DATE, POLICY_EMAIL, POLICY_INTRO } from "../landing/policy";
import { Brand, PageLink, SectionLink } from "../landing/WebLinks";
import "../landing/landing.css";

export default function PrivacyScene() {
  const scheme = useAppearanceStore((state) => state.resolved);
  const signedIn = useAuthStore((state) => state.authStatus === "READY" || state.authStatus === "ONBOARDING_REQUIRED");
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Lets the arrow and Page Down keys scroll at once, without a click first.
    page.current?.focus({ preventScroll: true });
    const before = document.title;
    document.title = "Privacy Policy | Maidaan";
    return () => { document.title = before; };
  }, []);

  return (
    <div ref={page} tabIndex={-1} className="lp" data-scheme={scheme}>
      <SectionLink id="policy" className="lp-skip">Skip to content</SectionLink>
      <header className="lp-header">
        <div className="lp-wrap lp-bar">
          <PageLink to="/" className="lp-home" aria-label="Maidaan home"><Brand /></PageLink>
          <div className="lp-tools">
            <AppearanceButton />
            {signedIn
              ? <PageLink to="/" className="lp-button lp-small">Open Maidaan</PageLink>
              : <PageLink to="/create-account" className="lp-button lp-small">Get started</PageLink>}
          </div>
        </div>
      </header>
      <main id="policy" tabIndex={-1} className="lp-wrap lp-policy">
        <p className="lp-eyebrow">Your information</p>
        <h1>Privacy Policy</h1>
        <p className="lp-note">Last updated {POLICY_DATE}</p>
        <p>{POLICY_INTRO}</p>
        <p>Questions? Email <a href={`mailto:${POLICY_EMAIL}`}>{POLICY_EMAIL}</a>.</p>
        <nav aria-label="On this page">
          {POLICY.map(({ id, title }) => <SectionLink key={id} id={id}>{title}</SectionLink>)}
        </nav>
        {POLICY.map(({ id, title, text, points, after }) => (
          <section key={id} id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
            <h2 id={`${id}-title`}>{title}</h2>
            {text?.map((line) => <p key={line}>{line}</p>)}
            {points ? (
              <ul>
                {points.map((point) => <li key={point.label}><strong>{point.label}.</strong> {point.text}</li>)}
              </ul>
            ) : null}
            {after?.map((line) => <p key={line}>{line}</p>)}
            {id === "delete" ? <a href={`mailto:${POLICY_EMAIL}`} className="lp-button">Email {POLICY_EMAIL}</a> : null}
          </section>
        ))}
      </main>
      <footer className="lp-footer">
        <div className="lp-wrap">
          <Brand />
          <nav aria-label="Footer">
            <PageLink to="/">Home</PageLink>
            {signedIn ? null : <PageLink to="/login">Log in</PageLink>}
            <PageLink to="/support">Contact support</PageLink>
          </nav>
        </div>
      </footer>
    </div>
  );
}
