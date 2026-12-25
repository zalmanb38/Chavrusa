"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { markerRadius, type Cluster } from "@/lib/browse-clusters";
import { MARKER_COLORS, tileConfig } from "@/lib/map-tiles";

const DARK_SCHEME = "(prefers-color-scheme: dark)";

function subscribeToColorScheme(onChange: () => void) {
  const query = window.matchMedia(DARK_SCHEME);
  query.addEventListener("change", onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    query.removeEventListener("change", onChange);
    observer.disconnect();
  };
}

function prefersDark() {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === "dark") return true;
  if (chosen === "light") return false;
  return window.matchMedia(DARK_SCHEME).matches;
}

const ZOOM_FOR: Record<Cluster["kind"], number> = {
  neighborhood: 14,
  city: 12,
  region: 7,
  country: 4,
};

function FitToClusters({ clusters, city, revision }: { revision: number; clusters: Cluster[]; city: [number, number] | null }) {
  const map = useMap();
  // Place changes remount the view. Other marker updates must not undo
  // manual zoom or pan. A deliberate camera command can always reframe.
  const lat = city?.[0];
  const lng = city?.[1];
  useEffect(() => {
    if (lat !== undefined && lng !== undefined) {
      map.setView([lat, lng], 11);
      return;
    }
    if (clusters.length === 0) return;
    if (clusters.length === 1) {
      // One marker says nothing about how much ground it covers, so the
      // zoom has to come from what it stands for. A flat 9 framed a
      // neighborhood as if it were a country.
      map.setView([clusters[0].lat, clusters[0].lng], ZOOM_FOR[clusters[0].kind]);
      return;
    }
    map.fitBounds(
      clusters.map((c) => [c.lat, c.lng] as [number, number]),
      { padding: [48, 48], maxZoom: 11 },
    );
    // Read the current clusters only when framing is requested.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, lat, lng, map]);

  return null;
}

export default function BrowseMap({
  clusters,
  revision,
  selectedId,
  city,
  onSelect,
  labelFor,
}: {
  clusters: Cluster[];
  revision: number;
  selectedId: string | null;
  city: [number, number] | null;
  onSelect: (cluster: Cluster) => void;
  labelFor: (cluster: Cluster) => string;
}) {
  const mapRef = useRef<LeafletMap | null>(null);

  // The site takes its theme straight from the OS, so the basemap can
  // follow the same signal rather than needing a setting of its own.
  const dark = useSyncExternalStore(
    subscribeToColorScheme,
    prefersDark,
    () => false,
  );

  const tiles = useMemo(() => tileConfig(dark), [dark]);

  return (
    // Leaflet positions its controls and panes with left/right offsets that
    // a Hebrew page's RTL direction would mirror. The map is a geographic
    // surface, not text, so it stays LTR under every locale.
    <div dir="ltr" className="relative isolate z-0 overflow-hidden rounded-2xl border border-border">
      <MapContainer
        ref={mapRef}
        center={[35, -40]}
        zoom={2}
        minZoom={2}
        scrollWheelZoom={false}
        worldCopyJump
        style={{ height: "min(55vh, 440px)", width: "100%" }}
      >
        <TileLayer key={tiles.url} url={tiles.url} attribution={tiles.attribution} />
        <FitToClusters clusters={clusters} city={city} revision={revision} />

        {clusters.map((cluster) => {
          const selected = cluster.id === selectedId;
          return (
            <CircleMarker
              key={cluster.id}
              center={[cluster.lat, cluster.lng]}
              radius={markerRadius(cluster.count)}
              pathOptions={{
                color: selected
                  ? MARKER_COLORS.selected.stroke
                  : MARKER_COLORS.base.stroke,
                fillColor: selected
                  ? MARKER_COLORS.selected.fill
                  : MARKER_COLORS.base.fill,
                fillOpacity: selected ? 0.85 : 0.6,
                weight: selected ? 3 : 1.5,
              }}
              eventHandlers={{ click: () => onSelect(cluster) }}
            >
              {/* Permanent, so the map reads as a labelled chart rather
                  than something you have to hunt across with a cursor —
                  and so it works at all on a touchscreen, which has no
                  hover. Styled down in globals.css: at this density the
                  default tooltip chrome would be louder than the dots. */}
              <Tooltip
                direction="top"
                offset={[0, -4]}
                permanent
                className="cluster-label"
              >
                {labelFor(cluster)} · {cluster.count}
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
