import type { Metadata, Viewport } from "next";
import { AiJobWatcher } from "@/components/commons/ai-job-watcher";
import { pageMetadata, siteUrl } from "@/lib/seo";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/next";
import { Be_Vietnam_Pro, Big_Shoulders } from "next/font/google";
import "../styles/globals.css";
import { Toaster } from "@/components/ui/sonner";
import ReactQueryProviders from "@/components/context/query-client-provider";
import { ThemeProvider } from "@/components/context/theme-provider";
import { WelcomeScreen } from "@/components/welcome-screen";
import { WELCOME_SCREEN_KEY } from "@/constants/welcome-screen";
import { ROLE_HOME } from "@/constants/roles";
import { SessionExpiredDialog } from "@/components/session-expired-dialog";
import { UserLockedDialog } from "@/components/user-locked-dialog";
import { SchoolLockDialog } from "@/components/school-lock-dialog";

// Single sans face for body and titles; designed for Vietnamese diacritics.
const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  variable: "--font-sans-face",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

// Condensed display face for archive-style headings (Google merged "Big Shoulders Display" into this family).
const bigShoulders = Big_Shoulders({
  subsets: ["latin", "vietnamese"],
  variable: "--font-display-face",
  display: "swap",
  weight: ["700", "800", "900"],
});

const googleAnalyticsId = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID;

export const metadata: Metadata = {
  ...pageMetadata("/", "HistoryTalk - Trò chuyện và khám phá lịch sử Việt Nam", "Khám phá lịch sử Việt Nam qua trò chuyện AI với nhân vật lịch sử, tìm hiểu sự kiện và thử sức cùng câu đố. Bắt đầu hành trình học tương tác với HistoryTalk."),
  alternates: undefined,
  metadataBase: new URL(siteUrl),
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#0a0c10",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${beVietnam.variable} ${bigShoulders.variable}`} suppressHydrationWarning>
      <head>
        <style
          dangerouslySetInnerHTML={{
            __html: `
              .welcome-screen {
                position: fixed;
                inset: 0;
                z-index: 9999;
                display: grid;
                place-items: center;
                overflow: hidden;
                background: #070d18;
              }
              html[data-welcome-screen-seen="true"] .welcome-screen {
                display: none !important;
              }
            `,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if (document.cookie.split("; ").includes("${WELCOME_SCREEN_KEY}=true")) {
                document.documentElement.dataset.welcomeScreenSeen = "true";
              }
              try {
                function clearAuthCookies() {
                  var keys = ["auth-token", "auth-role"];
                  var paths = ["/", window.location.pathname || "/"];
                  var host = window.location.hostname;
                  var domains = ["", host, "." + host];
                  keys.forEach(function (key) {
                    paths.forEach(function (path) {
                      domains.forEach(function (domain) {
                        var domainAttr = domain ? "; domain=" + domain : "";
                        document.cookie = key + "=; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=" + path + domainAttr + "; sameSite=lax";
                      });
                    });
                  });
                }
                var auth = localStorage.getItem("auth-storage");
                if (auth) {
                  var parsed = JSON.parse(auth);
                  if (parsed && parsed.state && parsed.state.user && parsed.state.tokens && parsed.state.tokens.accessToken) {
                    var user = parsed.state.user;
                    var tokens = parsed.state.tokens;
                    var role = user.role;
                    var accessToken = tokens.accessToken;
                    var defaultSessionMaxAge = 7 * 24 * 60 * 60;
                    var refreshExpiresIn = tokens.refreshExpiresIn;
                    var accessExpiresIn = tokens.expiresIn || 0;
                    var maxAge = (typeof refreshExpiresIn === "number" && isFinite(refreshExpiresIn) && refreshExpiresIn > 0)
                      ? (refreshExpiresIn > 100000 ? Math.floor(refreshExpiresIn / 1000) : Math.floor(refreshExpiresIn))
                      : Math.max(accessExpiresIn > 100000 ? Math.floor(accessExpiresIn / 1000) : Math.floor(accessExpiresIn), defaultSessionMaxAge);

                    // Set cookies synchronously so they are sent with the redirected page request
                    document.cookie = "auth-token=" + accessToken + "; path=/; max-age=" + maxAge + "; sameSite=lax";
                    document.cookie = "auth-role=" + role + "; path=/; max-age=" + maxAge + "; sameSite=lax";

                    var pathname = window.location.pathname;
                    var isLanding = pathname === "/";
                    var isAuthOnly = ["/login", "/register", "/forgot-password"].includes(pathname);
                    // Roles that work in their own area (staff / school) are kept inside it.
                    var homes = ${JSON.stringify(ROLE_HOME)};
                    var areas = { CONTENT_ADMIN: "/staff", SYSTEM_ADMIN: "/staff", SCHOOL_ADMIN: "/school" };
                    var area = areas[role];
                    var outsideArea = area && !(pathname === area || pathname.startsWith(area + "/"));

                    // /login?next=/school/tokens: the middleware sent the user here only because the access-token
                    // cookie had expired; go back to that page (same-site paths only), else to the role home.
                    var next = isAuthOnly ? new URLSearchParams(window.location.search).get("next") : null;
                    var safeNext = next && next.charAt(0) === "/" && next.charAt(1) !== "/" && next.charAt(1) !== "\\\\" ? next : null;
                    var nextInArea = safeNext && (!area || safeNext === area || safeNext.indexOf(area + "/") === 0);

                    if (isAuthOnly && nextInArea) {
                      window.location.replace(safeNext);
                    } else if (isLanding || isAuthOnly || outsideArea) {
                      window.location.replace(homes[role] || "/home");
                    }
                  } else {
                    clearAuthCookies();
                  }
                } else {
                  clearAuthCookies();
                }
              } catch (e) {
                clearAuthCookies();
                console.error(e);
              }
            `,
          }}
        />
        {googleAnalyticsId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${googleAnalyticsId}');
              `}
            </Script>
          </>
        )}
      </head>
      <body
        className="antialiased"
      >
        <WelcomeScreen />
        <ThemeProvider>
          <ReactQueryProviders>{children}</ReactQueryProviders>
          <SessionExpiredDialog />
          <UserLockedDialog />
          <SchoolLockDialog />
          <AiJobWatcher />
          <Toaster
            position="top-center"
            // Top of the screen keeps toasts clear of the sticky save bars, the chat input and the mascot;
            // centred, they no longer cover the page-header actions on the right ("Xem như học sinh", close X)
            // or the title of a right-hand detail panel. 72px top leaves the modal close (X) button uncovered.
            offset={{ top: 72 }}
            mobileOffset={{ top: 72 }}
            duration={4000}
            visibleToasts={3}
            closeButton
            richColors={false}
            gap={10}
            toastOptions={{
              classNames: {
                toast: "ht-toast",
                title: "ht-toast-title",
                description: "ht-toast-description",
                closeButton: "ht-toast-close",
                success: "ht-toast--success",
                error: "ht-toast--error",
                warning: "ht-toast--warning",
                info: "ht-toast--info",
              },
            }}
          />
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
