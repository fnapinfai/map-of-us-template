import { NextResponse, type NextRequest } from "next/server";
import { cities } from "@/data/cities";
import {
  assertWritableStorageConfigured,
  deleteStoredAssets,
  isCloudStorageConfigured,
  readJsonValue,
  updateJsonValue,
  uploadDataImage,
  writeJsonFileAtomic,
} from "@/lib/server/storage";
import { StoreConflictError } from "@/lib/server/conditionalStore";
import { isStoredImageValue, validateImageValue } from "@/lib/server/imageValidation";
import { collectAssetMap, removedAssets } from "@/lib/server/assetCleanup";
import { isLocalPrivacyRequest, localPrivacyImagePlaceholder } from "@/lib/localPrivacy";
import { getMissingAuthEnv, hasSiteSession, requireAdminSession } from "@/lib/server/auth";
import { getPrivateDataFilePath } from "@/lib/server/dataDir";
import { readFile } from "fs/promises";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CityAssetStore = Record<string, string>;
type ParseResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const cityAssetStorePath = getPrivateDataFilePath("cityAssets.private.json");
const cityAssetStoreKey = "city-assets";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isAllowedImage = (value: string) => isStoredImageValue(value);

function normalizeCityAssetStore(value: unknown): CityAssetStore {
  if (!isRecord(value)) return {};

  return Object.fromEntries(
    Object.entries(value).filter(([cityId, image]) =>
      cities.some((city) => city.id === cityId) && typeof image === "string" && isAllowedImage(image),
    ),
  ) as CityAssetStore;
}

async function readCityAssetStore(): Promise<CityAssetStore> {
  if (isCloudStorageConfigured) {
    return normalizeCityAssetStore(await readJsonValue(cityAssetStoreKey, {}));
  }

  try {
    const file = await readFile(cityAssetStorePath, "utf8");
    return normalizeCityAssetStore(JSON.parse(file) as unknown);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

async function writeCityAssetStore(store: CityAssetStore) {
  await writeJsonFileAtomic(cityAssetStorePath, store);
}

function parseCityAssetPayload(payload: unknown): ParseResult<{ cityId: string; image: string }> {
  if (!isRecord(payload)) {
    return { ok: false, status: 400, error: "城市地标数据格式不正确" };
  }

  const cityId = payload.cityId;
  const image = payload.image;

  if (typeof cityId !== "string" || typeof image !== "string" || !cities.some((city) => city.id === cityId)) {
    return { ok: false, status: 400, error: "城市地标数据格式不正确" };
  }

  const validation = validateImageValue(image);
  if (!validation.ok) return validation;

  return { ok: true, value: { cityId, image } };
}

function parseCityPayload(payload: unknown): ParseResult<{ cityId: string }> {
  if (!isRecord(payload) || typeof payload.cityId !== "string" || !cities.some((city) => city.id === payload.cityId)) {
    return { ok: false, status: 400, error: "城市地标数据格式不正确" };
  }

  return { ok: true, value: { cityId: payload.cityId } };
}

const validateStoredAssetImages = (value: Record<string, unknown>): ParseResult<void> => {
  for (const image of Object.values(value)) {
    if (typeof image !== "string") continue;

    const validation = validateImageValue(image);
    if (!validation.ok) return validation;
  }

  return { ok: true, value: undefined };
};

const maskCityAssets = (assets: CityAssetStore): CityAssetStore =>
  Object.fromEntries(Object.keys(assets).map((cityId) => [cityId, localPrivacyImagePlaceholder]));

const respondToStoreError = (error: unknown) => {
  if (error instanceof StoreConflictError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  throw error;
};

export async function GET(request: NextRequest) {
  if (getMissingAuthEnv().length > 0 || !hasSiteSession(request)) {
    return NextResponse.json({ assets: {} });
  }

  const assets = await readCityAssetStore();

  return NextResponse.json({ assets: isLocalPrivacyRequest(request) ? maskCityAssets(assets) : assets });
}

export async function PUT(request: NextRequest) {
  const authResponse = requireAdminSession(request);
  if (authResponse) return authResponse;

  try {
    assertWritableStorageConfigured();
  } catch {
    return NextResponse.json({ error: "Cloud storage (R2) is required to save city assets in production" }, { status: 503 });
  }

  const payload = parseCityAssetPayload(await request.json().catch(() => null));
  if (!payload.ok) {
    return NextResponse.json({ error: payload.error }, { status: payload.status });
  }

  const image = await uploadDataImage(payload.value.image, `city-assets/${payload.value.cityId}`);

  try {
    let previousStore: CityAssetStore = {};

    const { value: nextAssets } = await updateJsonValue<CityAssetStore>({
      cloudKey: cityAssetStoreKey,
      fallback: {},
      readLocal: readCityAssetStore,
      writeLocal: writeCityAssetStore,
      mutate: (current) => {
        previousStore = normalizeCityAssetStore(current);

        return { ...previousStore, [payload.value.cityId]: image };
      },
    });

    await deleteStoredAssets(
      removedAssets(collectAssetMap(previousStore), collectAssetMap(nextAssets)),
      ["city-assets/"],
    );

    return NextResponse.json({ assets: nextAssets });
  } catch (error) {
    return respondToStoreError(error);
  }
}

export async function PATCH(request: NextRequest) {
  const authResponse = requireAdminSession(request);
  if (authResponse) return authResponse;

  try {
    assertWritableStorageConfigured();
  } catch {
    return NextResponse.json({ error: "Cloud storage (R2) is required to import city assets in production" }, { status: 503 });
  }

  const payload = await request.json().catch(() => null);

  if (!isRecord(payload) || !isRecord(payload.assets)) {
    return NextResponse.json({ error: "Invalid city asset store payload" }, { status: 400 });
  }

  const imageCheck = validateStoredAssetImages(payload.assets);
  if (!imageCheck.ok) {
    return NextResponse.json({ error: imageCheck.error }, { status: imageCheck.status });
  }

  const normalizedAssets = normalizeCityAssetStore(payload.assets);
  const uploadedAssets = Object.fromEntries(
    await Promise.all(
      Object.entries(normalizedAssets).map(async ([cityId, image]) => [
        cityId,
        await uploadDataImage(image, `city-assets/${cityId}`),
      ]),
    ),
  );

  try {
    let previousStore: CityAssetStore = {};

    const { value: nextAssets } = await updateJsonValue<CityAssetStore>({
      cloudKey: cityAssetStoreKey,
      fallback: {},
      readLocal: readCityAssetStore,
      writeLocal: writeCityAssetStore,
      mutate: (current) => {
        previousStore = normalizeCityAssetStore(current);

        return uploadedAssets;
      },
    });

    await deleteStoredAssets(
      removedAssets(collectAssetMap(previousStore), collectAssetMap(nextAssets)),
      ["city-assets/"],
    );

    return NextResponse.json({ assets: nextAssets });
  } catch (error) {
    return respondToStoreError(error);
  }
}

export async function DELETE(request: NextRequest) {
  const authResponse = requireAdminSession(request);
  if (authResponse) return authResponse;

  try {
    assertWritableStorageConfigured();
  } catch {
    return NextResponse.json({ error: "Cloud storage (R2) is required to delete city assets in production" }, { status: 503 });
  }

  const payload = parseCityPayload(await request.json().catch(() => null));
  if (!payload.ok) {
    return NextResponse.json({ error: payload.error }, { status: payload.status });
  }

  try {
    let previousStore: CityAssetStore = {};

    const { value: nextAssets } = await updateJsonValue<CityAssetStore>({
      cloudKey: cityAssetStoreKey,
      fallback: {},
      readLocal: readCityAssetStore,
      writeLocal: writeCityAssetStore,
      mutate: (current) => {
        previousStore = normalizeCityAssetStore(current);

        const next = { ...previousStore };
        delete next[payload.value.cityId];

        return next;
      },
    });

    await deleteStoredAssets(
      removedAssets(collectAssetMap(previousStore), collectAssetMap(nextAssets)),
      ["city-assets/"],
    );

    return NextResponse.json({ assets: nextAssets });
  } catch (error) {
    return respondToStoreError(error);
  }
}
