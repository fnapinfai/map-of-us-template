import "server-only";

import {
  chinaFeatures,
  dashLineFeature,
  featureOfProvince,
  makePath,
  makeProjection,
  makeProjectionForFeature,
  makeProjectionForProvince,
  provinceIdOf,
} from "@/lib/geo";
import type { City } from "@/data/cities";
import type { AncientTrail } from "@/data/trails";
import type { CityPoint, MapPath, ProvinceMapBounds, ProvinceMapPath } from "@/lib/mapTypes";

const round = (value: number) => Number(value.toFixed(3));

export const NATIONAL_MAP_WIDTH = 1100;
export const NATIONAL_MAP_HEIGHT = 860;

export function getNationalMapPaths(): MapPath[] {
  const projection = makeProjection(NATIONAL_MAP_WIDTH, NATIONAL_MAP_HEIGHT, 24);
  const path = makePath(projection);

  return chinaFeatures.map((feature) => {
    const [cx, cy] = path.centroid(feature as never);

    return {
      id: provinceIdOf(feature),
      d: path(feature as never) ?? "",
      x: round(cx),
      y: round(cy),
    };
  });
}

export function getDashLinePath(width = 116, height = 162, padding = 12): string {
  if (!dashLineFeature) return "";

  const projection = makeProjectionForFeature(dashLineFeature, width, height, padding);

  return makePath(projection)(dashLineFeature as never) ?? "";
}

export type GeoPointInput = Pick<AncientTrail, "id" | "lng" | "lat">;

export function getProvinceTrailPoints(
  provinceId: string,
  provinceTrails: ReadonlyArray<GeoPointInput>,
  width = 1120,
  height = 760,
): Record<string, CityPoint> {
  const projection = makeProjectionForProvince(provinceId, width, height, 88);
  const trailPoints: Record<string, CityPoint> = {};

  for (const trail of provinceTrails) {
    const [x, y] = projection([trail.lng, trail.lat]) ?? [width / 2, height / 2];
    trailPoints[trail.id] = [round(x), round(y)];
  }

  return trailPoints;
}

export function getProvinceMapData(
  provinceId: string,
  provinceCities: City[],
  width = 1120,
  height = 760,
  provinceTrails: ReadonlyArray<GeoPointInput> = [],
): {
  paths: ProvinceMapPath[];
  cityPoints: Record<string, CityPoint>;
  trailPoints: Record<string, CityPoint>;
  bounds: ProvinceMapBounds;
} {
  const projection = makeProjectionForProvince(provinceId, width, height, 88);
  const path = makePath(projection);

  const paths = chinaFeatures.map((feature) => {
    const id = provinceIdOf(feature);

    return {
      id,
      d: path(feature as never) ?? "",
      active: id === provinceId,
    };
  });

  const cityPoints: Record<string, CityPoint> = {};

  for (const city of provinceCities) {
    const [x, y] = projection([city.lng, city.lat]) ?? [width / 2, height / 2];
    cityPoints[city.id] = [round(x), round(y)];
  }

  const trailPoints: Record<string, CityPoint> = {};

  for (const trail of provinceTrails) {
    const [x, y] = projection([trail.lng, trail.lat]) ?? [width / 2, height / 2];
    trailPoints[trail.id] = [round(x), round(y)];
  }

  const activeFeature = featureOfProvince(provinceId);
  const rawBounds = activeFeature
    ? path.bounds(activeFeature as never)
    : [
        [0, 0],
        [width, height],
      ];
  const [[x0, y0], [x1, y1]] = rawBounds as [[number, number], [number, number]];

  return {
    paths,
    cityPoints,
    trailPoints,
    bounds: {
      x: round(x0),
      y: round(y0),
      width: round(Math.max(1, x1 - x0)),
      height: round(Math.max(1, y1 - y0)),
    },
  };
}
