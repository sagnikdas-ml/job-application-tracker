"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { isTerminal, type Application } from "../../lib/types";
import { CITY_COORDS, cityKey } from "./cities";

type MapCountry = "germany" | "ireland";
type MapConfig = {
  label: string;
  bounds: { west: number; east: number; south: number; north: number };
  padding: { x: number; y: number };
  image: string;
  imageWidth: number;
  imageHeight: number;
};

const MAP_CONFIGS: Record<MapCountry, MapConfig> = {
  germany: { label: "Germany", bounds: { west: 5.8, east: 15.1, south: 47.2, north: 55.1 }, padding: { x: 2, y: 2.3 }, image: "/germany-map.svg", imageWidth: 900, imageHeight: 780 },
  ireland: { label: "Ireland", bounds: { west: -10.75, east: -5.35, south: 51.35, north: 55.5 }, padding: { x: 2.5, y: 2 }, image: "/ireland-map.svg", imageWidth: 720, imageHeight: 900 },
};

function isCoordinateInMap(coords: { lon: number; lat: number }, config: MapConfig) {
  return coords.lon >= config.bounds.west && coords.lon <= config.bounds.east && coords.lat >= config.bounds.south && coords.lat <= config.bounds.north;
}

export default function MapView({ applications }: { applications: Application[] }) {
  const [country, setCountry] = useState<MapCountry>("germany");
  const locations = useMemo(() => {
    const grouped = new Map<string, { city: string; active: number; total: number; coords?: { lon: number; lat: number } }>();
    applications.forEach((application) => {
      const key = cityKey(application.city);
      const current = grouped.get(key);
      grouped.set(key, {
        city: current?.city || application.city,
        active: (current?.active || 0) + (isTerminal(application.status) ? 0 : 1),
        total: (current?.total || 0) + 1,
        coords: CITY_COORDS[key],
      });
    });
    return [...grouped.values()].sort((a, b) => b.active - a.active || b.total - a.total);
  }, [applications]);
  const config = MAP_CONFIGS[country];
  const locationsByCountry = useMemo(() => ({
    germany: locations.filter((location) => location.coords && isCoordinateInMap(location.coords, MAP_CONFIGS.germany)),
    ireland: locations.filter((location) => location.coords && isCoordinateInMap(location.coords, MAP_CONFIGS.ireland)),
  }), [locations]);
  const mapped = locationsByCountry[country];
  return <>
    <section className="page-intro map-intro"><div><p className="eyebrow">Germany + Ireland</p><h1>Your search, mapped.</h1><p>Switch countries and hover over a city to see active and total applications.</p></div></section>
    <section className="map-layout">
      <article className="panel map-panel">
        <div className="country-map-switcher" role="tablist" aria-label="Choose a country map">
          {(Object.keys(MAP_CONFIGS) as MapCountry[]).map((mapCountry) => <button type="button" role="tab" aria-selected={country === mapCountry} className={country === mapCountry ? "active" : ""} onClick={() => setCountry(mapCountry)} key={mapCountry}>
            <span>{mapCountry === "germany" ? "DE" : "IE"}</span><strong>{MAP_CONFIGS[mapCountry].label}</strong><small>{locationsByCountry[mapCountry].length} {locationsByCountry[mapCountry].length === 1 ? "city" : "cities"}</small>
          </button>)}
        </div>
        <div className="map-stage country-map-stage" role="tabpanel" aria-label={`${config.label} application map`}>
          <div className={`country-map-canvas ${country}`} style={{ aspectRatio: `${config.imageWidth} / ${config.imageHeight}` }}>
            <Image className="country-map" src={config.image} alt={`Outline map of ${config.label}`} width={config.imageWidth} height={config.imageHeight} priority />
            {mapped.map((location) => {
              const coords = location.coords!;
              const left = config.padding.x + ((coords.lon - config.bounds.west) / (config.bounds.east - config.bounds.west)) * (100 - config.padding.x * 2);
              const top = config.padding.y + (1 - (coords.lat - config.bounds.south) / (config.bounds.north - config.bounds.south)) * (100 - config.padding.y * 2);
              const markerSize = 30 + Math.min(location.total, 5) * 5;
              return <button className="map-marker" style={{ left: `${left}%`, top: `${top}%`, width: `${markerSize}px`, height: `${markerSize}px` }} key={location.city} aria-label={`${location.city}: ${location.active} active, ${location.total} total applications`}><b>{location.active}</b><span><strong>{location.city}</strong><small>{location.active} active / {location.total} total</small></span></button>;
            })}
            {!mapped.length && <div className="map-empty"><span>⌖</span><strong>No {config.label} applications yet</strong><small>Your first mapped city will appear here.</small></div>}
          </div>
        </div>
        <div className="map-meta"><span>{mapped.length} mapped {mapped.length === 1 ? "city" : "cities"} in {config.label}</span><a className="map-credit" href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Boundary data · Natural Earth</a></div>
      </article>
    </section>
  </>;
}
