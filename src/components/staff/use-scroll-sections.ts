"use client";

import * as React from "react";

/** How long programmatic smooth scrolling owns the active tab before scroll-spy takes over again. */
const LOCK_MS = 700;

/** The element that actually scrolls: `el` itself when it is a scroll container, else its nearest one (or the page). */
function scrollParent(el: HTMLElement | null): HTMLElement {
  for (let n = el; n; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/**
 * Long form with a sticky tab bar: every section stays rendered one under another (`data-section={key}`).
 * Clicking a tab — or any code that sets the active key (validation, publish checks) — scrolls to that section;
 * scrolling by hand highlights the section in view.
 *
 * `anchorRef` is the scroll container or any element inside it; `stickyRef` (optional) is a header pinned over
 * the content, whose height is kept clear when scrolling to a section.
 */
export function useScrollSections<K extends string>(
  keys: readonly K[],
  anchorRef: React.RefObject<HTMLElement | null>,
  active: K,
  setActive: (key: K) => void,
  stickyRef?: React.RefObject<HTMLElement | null>,
) {
  /** Last key set by scroll-spy or a tab click, so the effect below does not scroll to it again. */
  const spied = React.useRef<K>(active);
  const lockUntil = React.useRef(0);

  const geometry = React.useCallback(() => {
    const root = scrollParent(anchorRef.current);
    const isPage = root === document.scrollingElement || root === document.documentElement;
    const rootTop = isPage ? 0 : root.getBoundingClientRect().top;
    const sticky = stickyRef?.current?.getBoundingClientRect().height ?? 0;
    return { root, isPage, rootTop, sticky, viewport: isPage ? window.innerHeight : root.clientHeight };
  }, [anchorRef, stickyRef]);

  const scrollTo = React.useCallback(
    (key: K) => {
      const el = document.querySelector<HTMLElement>(`[data-section="${key}"]`);
      if (!el) return;
      const { root, rootTop, sticky } = geometry();
      lockUntil.current = Date.now() + LOCK_MS;
      spied.current = key;
      const top = el.getBoundingClientRect().top - rootTop + root.scrollTop - sticky - 12;
      root.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    },
    [geometry],
  );

  /** Tab click: always scrolls, also when that tab is already active. */
  const goTo = React.useCallback(
    (key: K) => {
      setActive(key);
      scrollTo(key);
    },
    [setActive, scrollTo],
  );

  // Active key changed from outside (validation jumping to the first invalid section…): bring it into view.
  React.useEffect(() => {
    if (active !== spied.current) scrollTo(active);
  }, [active, scrollTo]);

  // Scroll-spy: the last section whose top has passed the upper third of the visible area is the current one.
  React.useEffect(() => {
    const { root, isPage } = geometry();
    const target: HTMLElement | Window = isPage ? window : root;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return;
      const g = geometry();
      const line = g.sticky + (g.viewport - g.sticky) / 3;
      let current: K = keys[0];
      for (const key of keys) {
        const el = document.querySelector<HTMLElement>(`[data-section="${key}"]`);
        if (el && el.getBoundingClientRect().top - g.rootTop <= line) current = key;
      }
      // At the very bottom the last section wins even when it is too short to reach the line.
      if (g.root.scrollTop + g.viewport >= g.root.scrollHeight - 4) current = keys[keys.length - 1];
      if (current !== spied.current) {
        spied.current = current;
        setActive(current);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      target.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [keys, geometry, setActive]);

  return { goTo };
}

/**
 * Opens a long form at the section named in the URL (`?section=story`), e.g. when coming back from the story or
 * battle map editor. Waits until that section is rendered (some appear once the item is loaded), then scrolls once.
 */
export function useInitialSection<K extends string>(keys: readonly K[], goTo: (key: K) => void) {
  const done = React.useRef(false);
  React.useEffect(() => {
    if (done.current) return;
    const wanted = new URLSearchParams(window.location.search).get("section") as K | null;
    if (!wanted || !keys.includes(wanted)) return;
    if (!document.querySelector(`[data-section="${wanted}"]`)) return;
    done.current = true;
    // Next frame: let the page lay out first so the scroll lands on the right spot.
    requestAnimationFrame(() => goTo(wanted));
  });
}
