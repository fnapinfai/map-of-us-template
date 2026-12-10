import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const PATHS = {
  provinces: path.join(rootDir, "data/provinces.ts"),
  cities: path.join(rootDir, "data/cities.ts"),
  hiking: path.join(rootDir, "data/hiking.ts"),
  chinaGeo: path.join(rootDir, "data/china-geo.json"),
  mapGeometry: path.join(rootDir, "lib/server/mapGeometry.ts"),
  hikeCityTsv: path.join(rootDir, "data/trails/hike-city-map.tsv"),
  supplementHikesTsv: path.join(rootDir, "data/trails/supplement-hikes.tsv"),
  ancientTrailsTsv: path.join(rootDir, "data/trails/ancient-trails.tsv"),
  generatedTs: path.join(rootDir, "data/trails/generated.ts"),
};

const EXPECTED_ORIGINAL_HIKE_IDS_SHA256 =
  "e231d2d89bd2340fca3597287736abc3ad357358bc00879a5dc75b6555fb7aae";
const VALID_DIFFICULTIES = new Set(["休闲", "轻装", "进阶", "重装"]);
const VALID_HIKING_THEMES = new Set([
  "snow",
  "desert",
  "volcano",
  "temple",
  "forest",
  "karst",
  "canyon",
  "lake",
  "grassland",
  "glacier",
]);
const GEO_BBOX_TOLERANCE_DEG = 0.15;

const PROVINCE_SHORT_NAME = {
  beijing: "京",
  tianjin: "津",
  hebei: "冀",
  shanxi: "晋",
  neimenggu: "蒙",
  liaoning: "辽",
  jilin: "吉",
  heilongjiang: "黑",
  shanghai: "沪",
  jiangsu: "苏",
  zhejiang: "浙",
  anhui: "皖",
  fujian: "闽",
  jiangxi: "赣",
  shandong: "鲁",
  henan: "豫",
  hubei: "鄂",
  hunan: "湘",
  guangdong: "粤",
  guangxi: "桂",
  hainan: "琼",
  chongqing: "渝",
  sichuan: "川",
  guizhou: "黔",
  yunnan: "滇",
  xizang: "藏",
  shaanxi: "陕",
  gansu: "甘",
  qinghai: "青",
  ningxia: "宁",
  xinjiang: "新",
  taiwan: "台",
  hongkong: "港",
  macau: "澳",
};

function parseProvinces(source) {
  return [
    ...source.matchAll(/\{\s*id:\s*"([^"]+)",\s*adcode:\s*(\d+),\s*name:\s*"([^"]+)"/g),
  ].map((match) => ({
    id: match[1],
    adcode: Number(match[2]),
    name: match[3],
  }));
}

function parseAdminCities(source) {
  const start = source.indexOf("const cityData = [");
  const end = source.indexOf("] satisfies Array");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Could not locate `const cityData = [...] satisfies Array` in data/cities.ts");
  }
  const block = source.slice(start, end);
  return [
    ...block.matchAll(
      /\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*nameEn:\s*"([^"]+)",\s*provinceId:\s*"([^"]+)",[^}]*?lng:\s*([\d.-]+),\s*lat:\s*([\d.-]+)/g,
    ),
  ].map((match) => ({
    id: match[1],
    name: match[2],
    nameEn: match[3],
    provinceId: match[4],
    lng: Number(match[5]),
    lat: Number(match[6]),
  }));
}

function parseHikes(source) {
  return [
    ...source.matchAll(
      /\{\s*id:\s*"(hike-[^"]+)",\s*name:\s*"([^"]+)",\s*nameEn:\s*"([^"]+)",\s*provinceId:\s*"([^"]+)",\s*landmark:\s*"([^"]*)",\s*lng:\s*([\d.-]+),\s*lat:\s*([\d.-]+)/g,
    ),
  ].map((match) => ({
    id: match[1],
    name: match[2],
    nameEn: match[3],
    provinceId: match[4],
    landmark: match[5],
    lng: Number(match[6]),
    lat: Number(match[7]),
  }));
}

function computeProvinceBboxes(geoJson, adcodeToProvinceId) {
  const bboxes = new Map();

  const walk = (coords, box) => {
    if (typeof coords[0] === "number") {
      const [lng, lat] = coords;
      if (lng < box.minLng) box.minLng = lng;
      if (lng > box.maxLng) box.maxLng = lng;
      if (lat < box.minLat) box.minLat = lat;
      if (lat > box.maxLat) box.maxLat = lat;
      return;
    }
    for (const child of coords) walk(child, box);
  };

  for (const feature of geoJson.features) {
    const provinceId = adcodeToProvinceId.get(feature?.properties?.adcode);
    if (!provinceId) continue;
    const box = { minLng: Infinity, maxLng: -Infinity, minLat: Infinity, maxLat: -Infinity };
    walk(feature.geometry.coordinates, box);
    bboxes.set(provinceId, box);
  }

  return bboxes;
}

function isWithinBbox(lng, lat, box, tolerance = 0) {
  return (
    lng >= box.minLng - tolerance &&
    lng <= box.maxLng + tolerance &&
    lat >= box.minLat - tolerance &&
    lat <= box.maxLat + tolerance
  );
}

function readTsv(filePath, expectedHeader) {
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    throw new Error(`${path.relative(rootDir, filePath)} is empty`);
  }

  const header = lines[0].split("\t");
  if (header.join("\t") !== expectedHeader.join("\t")) {
    throw new Error(
      `${path.relative(rootDir, filePath)} header mismatch.\n  Expected: ${expectedHeader.join("\\t")}\n  Actual:   ${header.join("\\t")}`,
    );
  }

  return lines.slice(1).map((line, index) => {
    const cols = line.split("\t");
    return { lineNo: index + 2, cols };
  });
}

function main() {
  const errors = [];

  const provinces = parseProvinces(fs.readFileSync(PATHS.provinces, "utf8"));
  const adminCities = parseAdminCities(fs.readFileSync(PATHS.cities, "utf8"));
  const hikes = parseHikes(fs.readFileSync(PATHS.hiking, "utf8"));
  const chinaGeo = JSON.parse(fs.readFileSync(PATHS.chinaGeo, "utf8"));

  if (provinces.length !== 34) {
    errors.push(`Expected 34 provinces in data/provinces.ts, found ${provinces.length}`);
  }
  if (adminCities.length !== 391) {
    errors.push(`Expected 391 administrative cities in data/cities.ts, found ${adminCities.length}`);
  }
  if (hikes.length !== 372) {
    errors.push(`Expected 372 hikes in data/hiking.ts, found ${hikes.length}`);
  }

  const originalHikeIdsSha256 = crypto
    .createHash("sha256")
    .update(hikes.map((h) => h.id).join(","))
    .digest("hex");
  if (originalHikeIdsSha256 !== EXPECTED_ORIGINAL_HIKE_IDS_SHA256) {
    errors.push(
      `Original 372 hike IDs or order changed! Expected SHA-256 ${EXPECTED_ORIGINAL_HIKE_IDS_SHA256}, got ${originalHikeIdsSha256}`,
    );
  }

  const mapGeometrySource = fs.readFileSync(PATHS.mapGeometry, "utf8");
  if (!/^\s*import\s+["']server-only["']/.test(mapGeometrySource)) {
    errors.push('lib/server/mapGeometry.ts must keep leading `import "server-only"` guard');
  }

  const provinceById = new Map(provinces.map((p) => [p.id, p]));
  const adcodeToProvinceId = new Map(provinces.map((p) => [p.adcode, p.id]));
  const provinceBboxes = computeProvinceBboxes(chinaGeo, adcodeToProvinceId);

  for (const province of provinces) {
    if (!PROVINCE_SHORT_NAME[province.id]) {
      errors.push(`Missing short name mapping for province "${province.id}"`);
    }
    if (!provinceBboxes.has(province.id)) {
      errors.push(`Missing GeoJSON bounding box for province "${province.id}"`);
    }
  }

  const adminCityById = new Map();
  for (const city of adminCities) {
    if (adminCityById.has(city.id)) {
      errors.push(`Duplicate admin city id: "${city.id}"`);
    }
    adminCityById.set(city.id, city);
  }

  const hikeById = new Map();
  const existingHikeNameByProvince = new Set();
  for (const hike of hikes) {
    if (hikeById.has(hike.id)) {
      errors.push(`Duplicate hike id: "${hike.id}"`);
    }
    if (adminCityById.has(hike.id)) {
      errors.push(`ID collision between city and hike: "${hike.id}"`);
    }
    hikeById.set(hike.id, hike);
    existingHikeNameByProvince.add(`${hike.provinceId}:${hike.name}`);
  }

  // --------------------------------------------------- 1. Validate hike-city-map.tsv
  const hikeCityRows = readTsv(PATHS.hikeCityTsv, ["hikeId", "cityId"]);
  const hikeCityMap = new Map();

  for (const { lineNo, cols } of hikeCityRows) {
    if (cols.length !== 2) {
      errors.push(`hike-city-map.tsv:${lineNo}: expected 2 columns, got ${cols.length}`);
      continue;
    }
    const [hikeId, cityId] = cols.map((col) => col.trim());
    if (!hikeId || !cityId) {
      errors.push(`hike-city-map.tsv:${lineNo}: empty hikeId or cityId`);
      continue;
    }
    if (hikeCityMap.has(hikeId)) {
      errors.push(`hike-city-map.tsv:${lineNo}: duplicate hikeId "${hikeId}"`);
      continue;
    }
    const hike = hikeById.get(hikeId);
    if (!hike) {
      errors.push(`hike-city-map.tsv:${lineNo}: unknown hikeId "${hikeId}"`);
      continue;
    }
    const city = adminCityById.get(cityId);
    if (!city) {
      errors.push(`hike-city-map.tsv:${lineNo}: unknown cityId "${cityId}" for hike "${hikeId}"`);
      continue;
    }
    if (city.provinceId !== hike.provinceId) {
      errors.push(
        `hike-city-map.tsv:${lineNo}: province mismatch for "${hikeId}" (${hike.provinceId}) -> "${cityId}" (${city.provinceId})`,
      );
      continue;
    }
    hikeCityMap.set(hikeId, cityId);
  }

  for (const hike of hikes) {
    if (!hikeCityMap.has(hike.id)) {
      errors.push(`hike-city-map.tsv: missing mapping for existing hike "${hike.id}" (${hike.name})`);
    }
  }

  // --------------------------------------------------- 1b. Validate supplement-hikes.tsv
  const suppRows = readTsv(PATHS.supplementHikesTsv, [
    "id",
    "name",
    "nameEn",
    "provinceId",
    "cityId",
    "landmark",
    "theme",
    "elevation",
    "lng",
    "lat",
  ]);

  const supplementHikes = [];
  const seenSuppHikeIds = new Set();
  const seenSuppNameByProvince = new Set();
  let suppOutsideStrictBboxCount = 0;
  const offshoreIslandChecks = [];

  for (const { lineNo, cols } of suppRows) {
    if (cols.length !== 10) {
      errors.push(`supplement-hikes.tsv:${lineNo}: expected 10 columns, got ${cols.length}`);
      continue;
    }

    const [
      id,
      name,
      nameEn,
      provinceId,
      cityId,
      landmark,
      themeRaw,
      elevationRaw,
      lngRaw,
      latRaw,
    ] = cols.map((col) => col.trim());

    if (!/^hike-supp-[a-z0-9-]+$/.test(id)) {
      errors.push(
        `supplement-hikes.tsv:${lineNo}: invalid id "${id}" (must match /^hike-supp-[a-z0-9-]+$/)`,
      );
    }
    if (seenSuppHikeIds.has(id)) {
      errors.push(`supplement-hikes.tsv:${lineNo}: duplicate supplement hike id "${id}"`);
    }
    if (adminCityById.has(id) || hikeById.has(id)) {
      errors.push(
        `supplement-hikes.tsv:${lineNo}: id "${id}" conflicts with existing city/hike id`,
      );
    }
    seenSuppHikeIds.add(id);

    const provNameKey = `${provinceId}:${name}`;
    if (!name) {
      errors.push(`supplement-hikes.tsv:${lineNo}: empty name`);
    } else if (existingHikeNameByProvince.has(provNameKey) || seenSuppNameByProvince.has(provNameKey)) {
      errors.push(
        `supplement-hikes.tsv:${lineNo}: duplicate hike name "${name}" within province "${provinceId}"`,
      );
    }
    seenSuppNameByProvince.add(provNameKey);

    if (!nameEn) {
      errors.push(`supplement-hikes.tsv:${lineNo}: empty nameEn`);
    }

    if (!provinceById.has(provinceId)) {
      errors.push(`supplement-hikes.tsv:${lineNo}: unknown provinceId "${provinceId}"`);
    }

    const city = adminCityById.get(cityId);
    if (!city) {
      errors.push(`supplement-hikes.tsv:${lineNo}: unknown cityId "${cityId}"`);
    } else if (city.provinceId !== provinceId) {
      errors.push(
        `supplement-hikes.tsv:${lineNo}: cityId "${cityId}" (${city.provinceId}) does not match provinceId "${provinceId}"`,
      );
    }

    if (!landmark || landmark.length < 3) {
      errors.push(`supplement-hikes.tsv:${lineNo}: landmark too short or empty`);
    }

    const theme = themeRaw === "-" ? "" : themeRaw;
    if (theme && !VALID_HIKING_THEMES.has(theme)) {
      errors.push(
        `supplement-hikes.tsv:${lineNo}: invalid theme "${themeRaw}" (allowed: -, ${[...VALID_HIKING_THEMES].join(", ")})`,
      );
    }

    let elevation = 0;
    if (elevationRaw !== "-") {
      elevation = Number(elevationRaw);
      if (!Number.isInteger(elevation) || elevation <= 0 || elevation > 9000) {
        errors.push(`supplement-hikes.tsv:${lineNo}: invalid elevation "${elevationRaw}"`);
      }
    }

    const lng = Number(lngRaw);
    const lat = Number(latRaw);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      errors.push(`supplement-hikes.tsv:${lineNo}: non-numeric lng/lat (${lngRaw}, ${latRaw})`);
    } else if (provinceBboxes.has(provinceId)) {
      const box = provinceBboxes.get(provinceId);
      const inStrict = isWithinBbox(lng, lat, box, 0);
      const inTolerant = isWithinBbox(lng, lat, box, GEO_BBOX_TOLERANCE_DEG);
      if (inTolerant) {
        if (!inStrict) suppOutsideStrictBboxCount += 1;
      } else if (city && !isWithinBbox(city.lng, city.lat, box, GEO_BBOX_TOLERANCE_DEG)) {
        // Offshore island administrative cities (e.g., kinmen, lienchiang) whose real
        // coordinates lie outside china-geo.json's main-island polygon: validate proximity
        // to the city's own real administrative coordinates.
        const dLng = Math.abs(lng - city.lng);
        const dLat = Math.abs(lat - city.lat);
        if (dLng > GEO_BBOX_TOLERANCE_DEG || dLat > GEO_BBOX_TOLERANCE_DEG) {
          errors.push(
            `supplement-hikes.tsv:${lineNo}: offshore city "${cityId}" (${lng}, ${lat}) deviates by (${dLng.toFixed(3)}, ${dLat.toFixed(3)}) from city coords (${city.lng}, ${city.lat})`,
          );
        } else {
          offshoreIslandChecks.push(`${cityId}:${name}(dLng=${dLng.toFixed(2)},dLat=${dLat.toFixed(2)})`);
        }
      } else {
        errors.push(
          `supplement-hikes.tsv:${lineNo}: (${lng}, ${lat}) for "${name}" falls outside ${provinceId} bbox [${box.minLng.toFixed(2)}..${box.maxLng.toFixed(2)}, ${box.minLat.toFixed(2)}..${box.maxLat.toFixed(2)}]`,
        );
      }
    }

    supplementHikes.push({
      id,
      name,
      nameEn,
      provinceId,
      cityId,
      landmark,
      theme,
      elevation,
      lng,
      lat,
    });
  }

  // --------------------------------------------------- 2. Validate ancient-trails.tsv
  const trailRows = readTsv(PATHS.ancientTrailsTsv, [
    "id",
    "name",
    "provinceId",
    "cityId",
    "crossProvinces",
    "lengthKm",
    "difficulty",
    "season",
    "summary",
    "lng",
    "lat",
  ]);

  if (trailRows.length < 117 || trailRows.length > 260) {
    errors.push(`ancient-trails.tsv: expected 117-260 trails, found ${trailRows.length}`);
  }

  const trails = [];
  const seenTrailIds = new Set();
  const seenTrailNames = new Set();
  let outsideStrictBboxCount = 0;

  for (const { lineNo, cols } of trailRows) {
    if (cols.length !== 11) {
      errors.push(`ancient-trails.tsv:${lineNo}: expected 11 columns, got ${cols.length}`);
      continue;
    }

    const [
      id,
      name,
      provinceId,
      cityId,
      crossRaw,
      lengthRaw,
      difficulty,
      season,
      summary,
      lngRaw,
      latRaw,
    ] = cols.map((col) => col.trim());

    if (!/^trail-[a-z0-9-]+$/.test(id)) {
      errors.push(`ancient-trails.tsv:${lineNo}: invalid trail id "${id}" (must match /^trail-[a-z0-9-]+$/)`);
    }
    if (seenTrailIds.has(id)) {
      errors.push(`ancient-trails.tsv:${lineNo}: duplicate trail id "${id}"`);
    }
    if (adminCityById.has(id) || hikeById.has(id) || seenSuppHikeIds.has(id)) {
      errors.push(`ancient-trails.tsv:${lineNo}: trail id "${id}" conflicts with existing city/hike id`);
    }
    seenTrailIds.add(id);

    if (!name) {
      errors.push(`ancient-trails.tsv:${lineNo}: empty name`);
    } else if (seenTrailNames.has(name)) {
      errors.push(`ancient-trails.tsv:${lineNo}: duplicate trail name "${name}"`);
    }
    seenTrailNames.add(name);

    if (!provinceById.has(provinceId)) {
      errors.push(`ancient-trails.tsv:${lineNo}: unknown provinceId "${provinceId}"`);
    }

    const city = adminCityById.get(cityId);
    if (!city) {
      errors.push(`ancient-trails.tsv:${lineNo}: unknown cityId "${cityId}"`);
    } else if (city.provinceId !== provinceId) {
      errors.push(
        `ancient-trails.tsv:${lineNo}: cityId "${cityId}" (${city.provinceId}) does not match provinceId "${provinceId}"`,
      );
    }

    let crossProvinces = [];
    let crossLabel = "";
    if (crossRaw !== "-") {
      const parts = crossRaw
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      const uniqueParts = [...new Set(parts)];
      if (parts.length !== uniqueParts.length) {
        errors.push(`ancient-trails.tsv:${lineNo}: duplicate provinceId in crossProvinces "${crossRaw}"`);
      }
      if (uniqueParts.length < 2) {
        errors.push(`ancient-trails.tsv:${lineNo}: crossProvinces "${crossRaw}" must have at least 2 distinct provinces`);
      }
      for (const pid of uniqueParts) {
        if (!provinceById.has(pid)) {
          errors.push(`ancient-trails.tsv:${lineNo}: unknown provinceId "${pid}" in crossProvinces`);
        }
      }
      if (!uniqueParts.includes(provinceId)) {
        errors.push(
          `ancient-trails.tsv:${lineNo}: crossProvinces "${crossRaw}" must include primary provinceId "${provinceId}"`,
        );
      }
      // Put primary province first so label consistently starts with primary province
      crossProvinces = [provinceId, ...uniqueParts.filter((pid) => pid !== provinceId)];
      crossLabel = crossProvinces.map((pid) => PROVINCE_SHORT_NAME[pid] ?? pid).join(" · ");
    }

    const lengthKm = Number(lengthRaw);
    if (!Number.isFinite(lengthKm) || lengthKm <= 0 || lengthKm > 500) {
      errors.push(`ancient-trails.tsv:${lineNo}: invalid lengthKm "${lengthRaw}"`);
    }

    if (!VALID_DIFFICULTIES.has(difficulty)) {
      errors.push(
        `ancient-trails.tsv:${lineNo}: invalid difficulty "${difficulty}" (allowed: ${[...VALID_DIFFICULTIES].join(", ")})`,
      );
    }

    if (!season) {
      errors.push(`ancient-trails.tsv:${lineNo}: empty season`);
    }
    if (!summary || summary.length < 10) {
      errors.push(`ancient-trails.tsv:${lineNo}: summary too short or empty`);
    }

    const lng = Number(lngRaw);
    const lat = Number(latRaw);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      errors.push(`ancient-trails.tsv:${lineNo}: non-numeric lng/lat (${lngRaw}, ${latRaw})`);
    } else if (provinceBboxes.has(provinceId)) {
      const box = provinceBboxes.get(provinceId);
      const inStrict =
        lng >= box.minLng && lng <= box.maxLng && lat >= box.minLat && lat <= box.maxLat;
      const inTolerant =
        lng >= box.minLng - GEO_BBOX_TOLERANCE_DEG &&
        lng <= box.maxLng + GEO_BBOX_TOLERANCE_DEG &&
        lat >= box.minLat - GEO_BBOX_TOLERANCE_DEG &&
        lat <= box.maxLat + GEO_BBOX_TOLERANCE_DEG;
      if (!inStrict) outsideStrictBboxCount += 1;
      if (!inTolerant) {
        errors.push(
          `ancient-trails.tsv:${lineNo}: (${lng}, ${lat}) for "${name}" falls outside ${provinceId} bbox [${box.minLng.toFixed(2)}..${box.maxLng.toFixed(2)}, ${box.minLat.toFixed(2)}..${box.maxLat.toFixed(2)}]`,
        );
      }
    }

    trails.push({
      id,
      name,
      provinceId,
      cityId,
      crossProvinces,
      crossLabel,
      lengthKm,
      difficulty,
      season,
      summary,
      lng,
      lat,
    });
  }

  // --------------------------------------------------- 3. Coverage & deduplication checks
  const primaryByProvince = new Map(provinces.map((p) => [p.id, []]));
  const involvedByProvince = new Map(provinces.map((p) => [p.id, []]));

  for (const trail of trails) {
    if (primaryByProvince.has(trail.provinceId)) {
      primaryByProvince.get(trail.provinceId).push(trail);
    }
    const involved = trail.crossProvinces.length > 0 ? trail.crossProvinces : [trail.provinceId];
    for (const pid of involved) {
      if (involvedByProvince.has(pid)) {
        involvedByProvince.get(pid).push(trail);
      }
    }
  }

  for (const province of provinces) {
    if ((primaryByProvince.get(province.id)?.length ?? 0) < 1) {
      errors.push(`Province "${province.id}" (${province.name}) has 0 primary ancient trails`);
    }
    if ((involvedByProvince.get(province.id)?.length ?? 0) < 1) {
      errors.push(`Province "${province.id}" (${province.name}) has 0 involved ancient trails`);
    }
  }

  // 100% administrative city wilderness coverage check (391 / 391)
  const hikeCityIds = new Set([
    ...hikeCityMap.values(),
    ...supplementHikes.map((h) => h.cityId),
  ]);
  const trailCityIds = new Set(trails.map((t) => t.cityId));
  const wildernessCityIds = new Set([...hikeCityIds, ...trailCityIds]);
  const missingCities = adminCities.filter((city) => !wildernessCityIds.has(city.id));
  if (missingCities.length > 0) {
    errors.push(
      `Wilderness city coverage incomplete: ${wildernessCityIds.size}/${adminCities.length} (${missingCities.length} missing: ${missingCities.slice(0, 15).map((c) => `${c.provinceId}/${c.id}(${c.name})`).join(", ")}${missingCities.length > 15 ? " ..." : ""})`,
    );
  }

  if (errors.length > 0) {
    console.error(`\nTrails data validation FAILED with ${errors.length} error(s):\n`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  // Strict runtime assertions for cross-province deduplication & 391/391 coverage invariants
  const crossProvinceTrails = trails.filter((t) => t.crossProvinces.length > 0);
  const expandedCount = [...involvedByProvince.values()].reduce((sum, list) => sum + list.length, 0);
  const dedupedExpandedIds = new Set(
    [...involvedByProvince.values()].flatMap((list) => list.map((trail) => trail.id)),
  );
  const totalHikeCount = hikes.length + supplementHikes.length;
  const allWildernessIds = new Set([
    ...hikes.map((h) => h.id),
    ...supplementHikes.map((h) => h.id),
    ...trails.map((t) => t.id),
  ]);
  const allPlaceIds = new Set([
    ...adminCities.map((c) => c.id),
    ...hikes.map((h) => h.id),
    ...supplementHikes.map((h) => h.id),
    ...trails.map((t) => t.id),
  ]);

  assert.equal(hikes.length, 372, "original hike count must remain exactly 372");
  assert.equal(
    originalHikeIdsSha256,
    EXPECTED_ORIGINAL_HIKE_IDS_SHA256,
    "original 372 hike IDs and order must remain 100% unchanged",
  );
  assert.equal(hikeCityMap.size, 372, "hike-city mapping count must equal 372");
  assert.equal(
    wildernessCityIds.size,
    adminCities.length,
    `wilderness city coverage must be 100% (${adminCities.length}/${adminCities.length})`,
  );
  assert.equal(missingCities.length, 0, "zero missing administrative cities allowed");
  assert.ok(crossProvinceTrails.length > 0, "must include cross-province trails");
  assert.ok(
    expandedCount > trails.length,
    `expanded per-province count (${expandedCount}) must exceed unique trail count (${trails.length})`,
  );
  assert.equal(
    dedupedExpandedIds.size,
    trails.length,
    "deduped expanded trail IDs must strictly equal unique trail count",
  );
  assert.equal(
    allWildernessIds.size,
    totalHikeCount + trails.length,
    "hikes + supplement hikes + trails must have zero ID overlap",
  );
  assert.equal(
    allPlaceIds.size,
    adminCities.length + totalHikeCount + trails.length,
    "cities + hikes + supplement hikes + trails must have zero ID overlap",
  );

  // --------------------------------------------------- 4. Emit compact data/trails/generated.ts
  const hikeCityEntries = hikes.map(
    (hike) => `  ${JSON.stringify(hike.id)}: ${JSON.stringify(hikeCityMap.get(hike.id))},`,
  );

  const rawSupplementHikeLines = supplementHikes.map((hike) => {
    const tuple = [
      hike.id,
      hike.name,
      hike.nameEn,
      hike.provinceId,
      hike.cityId,
      hike.landmark,
      hike.lng,
      hike.lat,
      hike.theme,
      hike.elevation,
    ];
    return `  ${JSON.stringify(tuple)},`;
  });

  const trailProvinceEntries = trails.map((trail) => {
    const involved = trail.crossProvinces.length > 0 ? trail.crossProvinces : [trail.provinceId];
    return `  ${JSON.stringify(trail.id)}: ${JSON.stringify(involved)},`;
  });

  const rawTrailLines = trails.map((trail) => {
    const tuple = [
      trail.id,
      trail.name,
      trail.provinceId,
      trail.cityId,
      trail.crossProvinces.join(","),
      trail.crossLabel,
      trail.lengthKm,
      trail.difficulty,
      trail.season,
      trail.summary,
      trail.lng,
      trail.lat,
    ];
    return `  ${JSON.stringify(tuple)},`;
  });

  const generatedContent = [
    "// AUTO-GENERATED by scripts/build-trails-data.mjs — DO NOT EDIT MANUALLY.",
    "// Sources: data/trails/hike-city-map.tsv, data/trails/supplement-hikes.tsv & data/trails/ancient-trails.tsv",
    "",
    'export type TrailDifficulty = "休闲" | "轻装" | "进阶" | "重装";',
    "",
    "export type GeneratedHikingTheme =",
    '  | ""',
    '  | "snow"',
    '  | "desert"',
    '  | "volcano"',
    '  | "temple"',
    '  | "forest"',
    '  | "karst"',
    '  | "canyon"',
    '  | "lake"',
    '  | "grassland"',
    '  | "glacier";',
    "",
    "export type RawSupplementHikeTuple = readonly [",
    "  id: string,",
    "  name: string,",
    "  nameEn: string,",
    "  provinceId: string,",
    "  cityId: string,",
    "  landmark: string,",
    "  lng: number,",
    "  lat: number,",
    "  theme: GeneratedHikingTheme,",
    "  elevation: number,",
    "];",
    "",
    "export type RawAncientTrailTuple = readonly [",
    "  id: string,",
    "  name: string,",
    "  provinceId: string,",
    "  cityId: string,",
    "  crossProvincesCsv: string,",
    "  crossLabel: string,",
    "  lengthKm: number,",
    "  difficulty: TrailDifficulty,",
    "  season: string,",
    "  summary: string,",
    "  lng: number,",
    "  lat: number,",
    "];",
    "",
    "export const HIKE_CITY_ID_BY_HIKE_ID: Readonly<Record<string, string>> = {",
    ...hikeCityEntries,
    "};",
    "",
    "export const RAW_SUPPLEMENT_HIKES: readonly RawSupplementHikeTuple[] = [",
    ...rawSupplementHikeLines,
    "];",
    "",
    "export const TRAIL_PROVINCES_BY_ID: Readonly<Record<string, readonly string[]>> = {",
    ...trailProvinceEntries,
    "};",
    "",
    "export const RAW_ANCIENT_TRAILS: readonly RawAncientTrailTuple[] = [",
    ...rawTrailLines,
    "];",
    "",
    "export const TRAILS_DATA_META = {",
    `  originalHikeCount: ${hikes.length},`,
    `  supplementHikeCount: ${supplementHikes.length},`,
    `  hikeCount: ${totalHikeCount},`,
    `  trailCount: ${trails.length},`,
    `  wildernessTotalCount: ${totalHikeCount + trails.length},`,
    `  crossProvinceTrailCount: ${crossProvinceTrails.length},`,
    `  expandedProvinceTrailCount: ${expandedCount},`,
    `  coveredProvinceCount: ${provinces.length},`,
    `  hikeCityCount: ${hikeCityIds.size},`,
    `  trailCityCount: ${trailCityIds.size},`,
    `  wildernessCityCount: ${wildernessCityIds.size},`,
    `  adminCityCount: ${adminCities.length},`,
    "} as const;",
    "",
  ].join("\n");

  fs.writeFileSync(PATHS.generatedTs, generatedContent, "utf8");

  // --------------------------------------------------- 5. Print full verification summary
  const generatedBytes = Buffer.byteLength(generatedContent, "utf8");
  console.log("=== Trails Data Build & Validation PASSED ===");
  console.log(`Original 372 hikes    : ${hikes.length}/372 unchanged (SHA-256=${originalHikeIdsSha256.slice(0, 16)}...) [PASS]`);
  console.log(`Supplement hikes      : +${supplementHikes.length} (ID prefix hike-supp-*)`);
  console.log(`Total hikes           : ${totalHikeCount} (372 original + ${supplementHikes.length} supplement, covering ${hikeCityIds.size}/391 cities)`);
  console.log(`Ancient trails total  : ${trails.length} (117 original + ${trails.length - 117} new, covering ${trailCityIds.size}/391 primary cities)`);
  console.log(`Wilderness total      : ${totalHikeCount + trails.length} unique places`);
  console.log(`Admin city coverage   : ${wildernessCityIds.size}/${adminCities.length} (100.0%, missing=${missingCities.length}) [PASS]`);
  console.log(`Global ID uniqueness  : ${allPlaceIds.size}/${adminCities.length + totalHikeCount + trails.length} (0 conflicts across 391 cities + 372 orig hikes + ${supplementHikes.length} supp hikes + ${trails.length} trails) [PASS]`);
  console.log(`Cross-province trails : ${crossProvinceTrails.length} unique trails`);
  console.log(`Deduplication assert  : expanded per-province sum = ${expandedCount} > unique = ${trails.length}; deduped unique = ${dedupedExpandedIds.size} === ${trails.length} [PASS]`);
  console.log(`Geo bbox (trails)     : ${trails.length}/${trails.length} within china-geo.json province bbox (${outsideStrictBboxCount} needed tolerance <= ${GEO_BBOX_TOLERANCE_DEG} deg) [PASS]`);
  console.log(`Geo bbox (supp hikes) : ${supplementHikes.length - offshoreIslandChecks.length}/${supplementHikes.length} within china-geo.json bbox (${suppOutsideStrictBboxCount} tolerance <= ${GEO_BBOX_TOLERANCE_DEG} deg)${offshoreIslandChecks.length ? ` + ${offshoreIslandChecks.length} offshore Taiwan cities verified within <= ${GEO_BBOX_TOLERANCE_DEG} deg of adminCity [${offshoreIslandChecks.join(", ")}]` : ""} [PASS]`);
  console.log(`Server-only map guard : lib/server/mapGeometry.ts [PASS]`);
  console.log(`Generated module      : data/trails/generated.ts (${generatedBytes} bytes / ${(generatedBytes / 1024).toFixed(2)} KB)`);
  console.log("\n34-Province Trail Coverage (primary / involved):");
  const distLine = provinces
    .map(
      (p) =>
        `${p.name}:${primaryByProvince.get(p.id).length}/${involvedByProvince.get(p.id).length}`,
    )
    .join("  ");
  console.log("  " + distLine);
  console.log("\nSample Cross-Province Trails:");
  for (const t of crossProvinceTrails.slice(0, 8)) {
    const cityName = adminCityById.get(t.cityId)?.name ?? t.cityId;
    console.log(`  - ${t.id} | ${t.name} | ${t.crossLabel} (${t.crossProvinces.join(",")}) | primary=${t.provinceId}/${cityName} | ${t.lengthKm}km · ${t.difficulty}`);
  }
}

main();
