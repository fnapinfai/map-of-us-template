import { cities, getAdminCityById } from "@/data/cities";
import type { HikingSpot } from "@/data/hiking";
import type { LocalMemoryStore } from "@/data/progress";
import { provinces } from "@/data/provinces";
import {
  RAW_ANCIENT_TRAILS,
  TRAILS_DATA_META,
  type TrailDifficulty,
} from "@/data/trails/generated";

export { TRAILS_DATA_META, type TrailDifficulty };

export type WildernessKind = "hike" | "trail";

export const trailFallbackSprite = "/sprites/icons/mountain.svg";
export const CROSS_PROVINCE_GROUP_CITY_ID = "__cross_province__";

export interface AncientTrail {
  id: string;
  name: string;
  kind: "trail";
  provinceId: string;
  cityId: string;
  crossProvinces?: readonly string[];
  crossLabel?: string;
  lengthKm: number;
  difficulty: TrailDifficulty;
  season: string;
  summary: string;
  lng: number;
  lat: number;
}

export interface HikePlace extends HikingSpot {
  kind: "hike";
  sprite: string;
  visited: boolean;
}

export type WildernessPlace = HikePlace | AncientTrail;

export interface ProvinceWildernessCitySummary {
  cityId: string;
  cityName: string;
  provinceId: string;
  hikeCount: number;
  trailCount: number;
  totalCount: number;
}

export interface ProvinceWildernessCityGroup extends ProvinceWildernessCitySummary {
  isCrossProvinceGroup?: boolean;
  items: WildernessPlace[];
}

export interface WildernessStats {
  totalCount: number;
  hikeCount: number;
  trailCount: number;
  crossProvinceTrailCount: number;
  visitedTotalCount: number;
  visitedHikeCount: number;
  visitedTrailCount: number;
  visitedProvinceCount: number;
  totalProvinceCount: number;
  visitedCityCount: number;
  totalWildernessCityCount: number;
}

export interface MemoryPlaceTarget {
  id: string;
  name: string;
  nameEn: string;
  provinceId: string;
  cityId?: string;
  sprite: string;
  kind: "city" | "hike" | "trail";
}

const slugToEnglishLabel = (trailId: string): string =>
  `${trailId
    .replace(/^trail-/, "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")} Trail`;

export const ancientTrails: readonly AncientTrail[] = RAW_ANCIENT_TRAILS.map(
  ([
    id,
    name,
    provinceId,
    cityId,
    crossProvincesCsv,
    crossLabel,
    lengthKm,
    difficulty,
    season,
    summary,
    lng,
    lat,
  ]) => ({
    id,
    name,
    kind: "trail" as const,
    provinceId,
    cityId,
    ...(crossProvincesCsv
      ? {
          crossProvinces: crossProvincesCsv.split(","),
          crossLabel,
        }
      : {}),
    lengthKm,
    difficulty,
    season,
    summary,
    lng,
    lat,
  }),
);

export const hikePlaces: readonly HikePlace[] = cities
  .filter(
    (city): city is typeof city & { kind: "hike"; cityId: string } =>
      city.kind === "hike" && typeof city.cityId === "string",
  )
  .map((city) => ({
    id: city.id,
    name: city.name,
    nameEn: city.nameEn,
    provinceId: city.provinceId,
    cityId: city.cityId,
    landmark: city.landmark,
    lng: city.lng,
    lat: city.lat,
    theme: city.theme,
    elevation: city.elevation,
    sprite: city.sprite,
    visited: city.visited,
    kind: "hike" as const,
  }));

export const wildernessPlaces: readonly WildernessPlace[] = [...hikePlaces, ...ancientTrails];

export const TOTAL_HIKES = hikePlaces.length;
export const TOTAL_ANCIENT_TRAILS = ancientTrails.length;
export const TOTAL_WILDERNESS_PLACES = wildernessPlaces.length;

const trailById = new Map(ancientTrails.map((trail) => [trail.id, trail]));
const hikeById = new Map(hikePlaces.map((hike) => [hike.id, hike]));
const cityPlaceById = new Map(cities.map((city) => [city.id, city]));

const totalWildernessCityIdSet = new Set(wildernessPlaces.map((place) => place.cityId));

export const getAncientTrailById = (id: string): AncientTrail | undefined => trailById.get(id);

export const getHikePlaceById = (id: string): HikePlace | undefined => hikeById.get(id);

export const getWildernessPlaceById = (id: string): WildernessPlace | undefined =>
  hikeById.get(id) ?? trailById.get(id);

export const findMemoryPlaceById = (id: string): MemoryPlaceTarget | undefined => {
  const cityOrHike = cityPlaceById.get(id);
  if (cityOrHike) {
    return {
      id: cityOrHike.id,
      name: cityOrHike.name,
      nameEn: cityOrHike.nameEn,
      provinceId: cityOrHike.provinceId,
      cityId: cityOrHike.cityId,
      sprite: cityOrHike.sprite,
      kind: cityOrHike.kind ?? "city",
    };
  }

  const trail = trailById.get(id);
  if (!trail) return undefined;

  return {
    id: trail.id,
    name: trail.name,
    nameEn: slugToEnglishLabel(trail.id),
    provinceId: trail.provinceId,
    cityId: trail.cityId,
    sprite: trailFallbackSprite,
    kind: "trail",
  };
};

export const getTrailProvinceIds = (
  trail: Pick<AncientTrail, "provinceId" | "crossProvinces">,
): readonly string[] =>
  trail.crossProvinces && trail.crossProvinces.length > 0
    ? trail.crossProvinces
    : [trail.provinceId];

export const isTrailInProvince = (
  trail: Pick<AncientTrail, "provinceId" | "crossProvinces">,
  provinceId: string,
): boolean =>
  trail.provinceId === provinceId ||
  (trail.crossProvinces ? trail.crossProvinces.includes(provinceId) : false);

export const getHikesByProvince = (provinceId: string): HikePlace[] =>
  hikePlaces.filter((hike) => hike.provinceId === provinceId);

export const getTrailsByProvince = (provinceId: string): AncientTrail[] =>
  ancientTrails.filter((trail) => isTrailInProvince(trail, provinceId));

export const getWildernessByProvince = (
  provinceId: string,
  kind: "all" | WildernessKind = "all",
): WildernessPlace[] => {
  if (kind === "hike") return getHikesByProvince(provinceId);
  if (kind === "trail") return getTrailsByProvince(provinceId);

  return [...getHikesByProvince(provinceId), ...getTrailsByProvince(provinceId)];
};

export const getWildernessByProvinceAndCity = (
  provinceId: string,
  cityId?: string,
  kind: "all" | WildernessKind = "all",
): WildernessPlace[] => {
  const inProvince = getWildernessByProvince(provinceId, kind);
  if (!cityId || cityId === "all") return inProvince;

  if (cityId === CROSS_PROVINCE_GROUP_CITY_ID) {
    return inProvince.filter(
      (item) => item.kind === "trail" && item.provinceId !== provinceId,
    );
  }

  return inProvince.filter((item) => {
    if (item.kind === "hike") return item.cityId === cityId;
    return item.provinceId === provinceId && item.cityId === cityId;
  });
};

export const getProvinceWildernessCities = (
  provinceId: string,
  kind: "all" | WildernessKind = "all",
): ProvinceWildernessCitySummary[] => {
  const counts = new Map<string, { hikeCount: number; trailCount: number }>();

  for (const item of getWildernessByProvince(provinceId, kind)) {
    // Only attribute a city chip when the item's primary city belongs to this province
    if (item.provinceId !== provinceId) continue;

    const current = counts.get(item.cityId) ?? { hikeCount: 0, trailCount: 0 };
    if (item.kind === "hike") current.hikeCount += 1;
    else current.trailCount += 1;
    counts.set(item.cityId, current);
  }

  return [...counts.entries()]
    .map(([cityId, { hikeCount, trailCount }]) => ({
      cityId,
      cityName: getAdminCityById(cityId)?.name ?? cityId,
      provinceId,
      hikeCount,
      trailCount,
      totalCount: hikeCount + trailCount,
    }))
    .sort(
      (a, b) =>
        b.totalCount - a.totalCount || a.cityName.localeCompare(b.cityName, "zh-Hans-CN"),
    );
};

export const getProvinceWildernessGroups = (
  provinceId: string,
  kind: "all" | WildernessKind = "all",
): ProvinceWildernessCityGroup[] => {
  const items = getWildernessByProvince(provinceId, kind);
  const byCity = new Map<string, WildernessPlace[]>();
  const crossProvinceSecondary: AncientTrail[] = [];

  for (const item of items) {
    if (item.kind === "trail" && item.provinceId !== provinceId) {
      crossProvinceSecondary.push(item);
      continue;
    }

    const bucket = byCity.get(item.cityId) ?? [];
    bucket.push(item);
    byCity.set(item.cityId, bucket);
  }

  const groups: ProvinceWildernessCityGroup[] = getProvinceWildernessCities(provinceId, kind).map(
    (summary) => ({
      ...summary,
      items: byCity.get(summary.cityId) ?? [],
    }),
  );

  if (crossProvinceSecondary.length > 0) {
    groups.push({
      cityId: CROSS_PROVINCE_GROUP_CITY_ID,
      cityName: "跨省古道",
      provinceId,
      hikeCount: 0,
      trailCount: crossProvinceSecondary.length,
      totalCount: crossProvinceSecondary.length,
      isCrossProvinceGroup: true,
      items: crossProvinceSecondary,
    });
  }

  return groups;
};

const extractVisitedIdSet = (
  visitedSource?: Iterable<string> | LocalMemoryStore,
): Set<string> => {
  if (!visitedSource) return new Set();

  if (Symbol.iterator in Object(visitedSource)) {
    return new Set(visitedSource as Iterable<string>);
  }

  const ids = new Set<string>();
  for (const [placeId, entries] of Object.entries(visitedSource as LocalMemoryStore)) {
    if (Array.isArray(entries) && entries.length > 0) {
      ids.add(placeId);
    }
  }

  return ids;
};

export const getWildernessStats = (
  visitedSource?: Iterable<string> | LocalMemoryStore,
): WildernessStats => {
  const visitedIds = extractVisitedIdSet(visitedSource);
  const visitedHikeIds = new Set<string>();
  const visitedTrailIds = new Set<string>();
  const visitedProvinceIds = new Set<string>();
  const visitedCityIds = new Set<string>();

  for (const hike of hikePlaces) {
    if (!visitedIds.has(hike.id)) continue;
    visitedHikeIds.add(hike.id);
    visitedProvinceIds.add(hike.provinceId);
    visitedCityIds.add(hike.cityId);
  }

  for (const trail of ancientTrails) {
    if (!visitedIds.has(trail.id)) continue;
    visitedTrailIds.add(trail.id);
    for (const pid of getTrailProvinceIds(trail)) {
      visitedProvinceIds.add(pid);
    }
    visitedCityIds.add(trail.cityId);
  }

  return {
    totalCount: TOTAL_WILDERNESS_PLACES,
    hikeCount: TOTAL_HIKES,
    trailCount: TOTAL_ANCIENT_TRAILS,
    crossProvinceTrailCount: TRAILS_DATA_META.crossProvinceTrailCount,
    visitedTotalCount: visitedHikeIds.size + visitedTrailIds.size,
    visitedHikeCount: visitedHikeIds.size,
    visitedTrailCount: visitedTrailIds.size,
    visitedProvinceCount: visitedProvinceIds.size,
    totalProvinceCount: provinces.length,
    visitedCityCount: visitedCityIds.size,
    totalWildernessCityCount: totalWildernessCityIdSet.size,
  };
};
