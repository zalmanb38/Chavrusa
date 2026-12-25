"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { buildClusters, MIN_CLUSTER, type Cluster } from "@/lib/browse-clusters";
import { regionsFor } from "@/lib/locations";
import type { Profile } from "@/lib/profile-options";
import type { ConnectInfo } from "@/lib/connect";
import BrowseCard from "@/components/BrowseCard";
import MapErrorBoundary from "@/components/MapErrorBoundary";

// Leaflet reaches for `window` as soon as it loads, so the map can only
// exist in the browser.
const BrowseMap = dynamic(() => import("@/components/BrowseMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[min(55vh,440px)] animate-pulse rounded-2xl border border-border bg-surface" />
  ),
});

export default function BrowseMapView({
  profiles,
  currentUserId,
  viewerTopics,
  viewerCity,
  placeFiltered,
  connectStatuses,
  photoUrls,
}: {
  profiles: Profile[];
  currentUserId: string;
  viewerTopics: readonly string[];
  viewerCity: [number, number] | null;
  placeFiltered: boolean;
  connectStatuses: Record<string, ConnectInfo>;
  /** Signed photo URLs by owner id, for the people who made theirs public. */
  photoUrls: Record<string, string>;
}) {
  const t = useTranslations("Map");
  const browse = useTranslations("Browse");
  const [all, setAll] = useState(false);
  const [revision, setRevision] = useState(0);
  function frame(worldwide: boolean) {
    setAll(worldwide);
    setRevision((value) => value + 1);
  }
  const local = !!viewerCity && !placeFiltered && !all;
  const tLocation = useTranslations("Location");

  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { clusters, belowFloorCount, unplacedCount } = useMemo(
    () => buildClusters(profiles),
    [profiles],
  );

  const labelFor = (cluster: Cluster) => {
    if (cluster.kind === "neighborhood") return cluster.neighborhood;
    if (cluster.kind === "city") return cluster.city;
    if (cluster.kind === "region") {
      const region = regionsFor(cluster.country).find(
        (r) => r.code === cluster.region,
      );
      return region?.name ?? tLocation(`country_${cluster.country}`);
    }
    return tLocation(`country_${cluster.country}`);
  };

  const selected = clusters.find((c) => c.id === selectedId) ?? null;
  const selectedProfiles = selected
    ? profiles.filter((p) => selected.profileIds.includes(p.id))
    : [];

  // Everyone the map can't draw, whether that's a missing location or a
  // group below the floor. Reported honestly rather than silently dropped.
  const offMapCount = belowFloorCount + unplacedCount;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        {t("intro", { min: MIN_CLUSTER })}
      </p>

      {viewerCity && !placeFiltered && clusters.length > 0 && (
        <div className="flex w-fit rounded-full border border-[#0e2445] p-0.5" role="group" aria-label={t("mapView")}>
          <button type="button" aria-pressed={local} onClick={() => frame(false)} className="min-h-11 rounded-full px-5 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground">{browse("filterNear")}</button>
          <button type="button" aria-pressed={!local} onClick={() => frame(true)} className="min-h-11 rounded-full px-5 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground">{t("worldwide")}</button>
        </div>
      )}
      {clusters.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
          {t("noClusters")}
        </p>
      ) : (
        <MapErrorBoundary
          title={t("mapFailedTitle")}
          body={t("mapFailedBody")}
          detailLabel={t("mapFailedDetail")}
        >
          <BrowseMap
            revision={revision}
            city={local ? viewerCity : null}
            clusters={clusters}
            selectedId={selectedId}
            onSelect={(cluster) => setSelectedId(cluster.id)}
            labelFor={labelFor}
          />
        </MapErrorBoundary>
      )}

      {offMapCount > 0 && (
        <p className="text-xs text-muted">
          {t("offMap", { count: offMapCount })}
        </p>
      )}

      {selected && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-xl font-medium">
              {t("areaHeading", {
                area: labelFor(selected),
                count: selected.count,
              })}
            </h2>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="text-sm text-muted underline"
            >
              {t("clearSelection")}
            </button>
          </div>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {selectedProfiles.map((profile) => (
              <BrowseCard
                key={profile.id}
                profile={profile}
                currentUserId={currentUserId}
                viewerTopics={viewerTopics}
                connectStatus={connectStatuses[profile.id]?.status ?? "none"}
                requestId={connectStatuses[profile.id]?.requestId ?? null}
                retryAfter={connectStatuses[profile.id]?.retryAfter ?? null}
                photoUrl={photoUrls[profile.id] ?? null}
                showName
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
