"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  WELCOME_SCREEN_FINISHED_EVENT,
  WELCOME_SCREEN_KEY,
} from "@/constants/welcome-screen";

const WELCOME_DURATION = 2800;
const FADE_DURATION = 500;
const SESSION_COOKIE = `${WELCOME_SCREEN_KEY}=true; path=/; samesite=lax`;

export function WelcomeScreen() {
  const pathname = usePathname();
  const isPublicPage = ["/", "/features", "/pricing", "/characters", "/events"].includes(pathname);
  const [isVisible, setIsVisible] = useState(true);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    if (isPublicPage) return;
    const isSeenInCookie = document.documentElement.dataset.welcomeScreenSeen === "true";
    if (sessionStorage.getItem(WELCOME_SCREEN_KEY) || isSeenInCookie) {
      if (isSeenInCookie && !sessionStorage.getItem(WELCOME_SCREEN_KEY)) {
        sessionStorage.setItem(WELCOME_SCREEN_KEY, "true");
      }
      document.cookie = SESSION_COOKIE;
      document.documentElement.dataset.welcomeScreenSeen = "true";

      requestAnimationFrame(() => {
        setIsVisible(false);
        window.dispatchEvent(new Event(WELCOME_SCREEN_FINISHED_EVENT));
      });
      return;
    }

    sessionStorage.setItem(WELCOME_SCREEN_KEY, "true");
    document.cookie = SESSION_COOKIE;
    document.documentElement.dataset.welcomeScreenSeen = "false";
    document.body.style.overflow = "hidden";

    const leaveTimer = window.setTimeout(() => {
      setIsLeaving(true);
    }, WELCOME_DURATION);

    const hideTimer = window.setTimeout(() => {
      setIsVisible(false);
      document.body.style.overflow = "";
      document.documentElement.dataset.welcomeScreenSeen = "true";
      window.dispatchEvent(new Event(WELCOME_SCREEN_FINISHED_EVENT));
    }, WELCOME_DURATION + FADE_DURATION);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
      document.body.style.overflow = "";
    };
  }, [isPublicPage]);

  if (isPublicPage || !isVisible) {
    return null;
  }

  return (
    <div
      className={`welcome-screen ${isLeaving ? "welcome-screen--leaving" : ""} fixed inset-0 z-[9999] grid place-items-center overflow-hidden bg-[var(--bg-main)]`}
      role="status"
      aria-live="polite"
      aria-label="Đang chuẩn bị trải nghiệm HistoryTalk"
    >
      <div className="welcome-screen__glow" aria-hidden="true" />

      <div className="welcome-screen__content">
        <Image
          className="welcome-screen__logo"
          src="/logo-screen.gif"
          alt="HistoryTalk"
          width={420}
          height={420}
          priority
          unoptimized
        />
      </div>
    </div>
  );
}
