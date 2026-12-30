// Shared by the website's pages. Only .web.tsx files use it, so none of this is in the Android app.
import React from "react";
import { router } from "expo-router";

type Page = "/" | "/welcome" | "/login" | "/create-account" | "/support" | "/privacy" | "/terms";

/** A real link that opens the page without loading the site again. */
export function PageLink({ to, ...props }: { to: Page } & React.ComponentProps<"a">) {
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
export function SectionLink({ id, onGo, ...props }: { id: string; onGo?: () => void } & React.ComponentProps<"a">) {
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

export const Brand = () => (
  <span className="lp-brand">
    Ma<span className="lp-orange">i</span>daan
  </span>
);
