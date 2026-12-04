"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock } from "lucide-react";
import { LayeredHistoricalMap } from "@/components/saas/map-layered-view";
import { ROUTES } from "@/constants/routes";
import { hasFeature } from "@/features/payment/features";
import { useAuthStore } from "@/store/auth.store";
import { useHydrated } from "@/components/saas/saas-ui";

export default function MapPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  // The signed-in user is known only after hydration (persisted store).
  const hydrated = useHydrated();
  // The middleware sends guests to /login; this covers a leftover auth cookie with no signed-in user,
  // where the map would otherwise open and every pin request answer 401.
  const guest = hydrated && !user;
  useEffect(() => {
    if (guest) router.replace(`${ROUTES.LOGIN}?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`);
  }, [guest, router]);
  if (!hydrated || guest) return null;
  if (!hasFeature(user!, "MAP")) return <MapLocked />;

  return (
    <div className="map-page h-full min-h-0 w-full">
      <Suspense fallback={null}>
        <BattleMap onClose={() => router.push("/home")} />
      </Suspense>
    </div>
  );
}

/** Old "Bản đồ lớp" links (`/map?layer=class`) now live on their own page. */
function BattleMap({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const params = useSearchParams();
  const legacyClassMap = params.get("layer") === "class";

  useEffect(() => {
    if (!legacyClassMap) return;
    const query = new URLSearchParams(params.toString());
    query.delete("layer");
    const suffix = query.toString();
    router.replace(suffix ? `${ROUTES.CLASS_MAP}?${suffix}` : ROUTES.CLASS_MAP);
  }, [legacyClassMap, params, router]);

  if (legacyClassMap) return null;
  return <LayeredHistoricalMap onClose={onClose} />;
}

/** A customer whose tier has no map: say so instead of a map whose pins all fail. */
function MapLocked() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-md space-y-4 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--status-neutral-bg)]">
          <Lock className="h-5 w-5 text-content-heading" aria-hidden="true" />
        </span>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-content-heading">Bản đồ trận đánh chưa có trong gói của bạn</h1>
          <p className="text-sm leading-relaxed text-content-muted">
            Nâng cấp lên gói có Bản đồ để xem các trận đánh trên bản đồ và diễn biến từng trận.
          </p>
        </div>
        <Link href="/pricing" className="btn-crimson inline-flex">
          Xem các gói
        </Link>
      </div>
    </div>
  );
}
