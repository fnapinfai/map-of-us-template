import { randomUUID } from "crypto";
import { readFile } from "fs/promises";
import { NextResponse, type NextRequest } from "next/server";
import { cities } from "@/data/cities";
import type { Memory } from "@/data/memories";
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
import { collectMemoryAssets, removedAssets } from "@/lib/server/assetCleanup";
import { isLocalPrivacyRequest, localPrivacyImagePlaceholder } from "@/lib/localPrivacy";
import { requireAdminSession, requireSiteSession } from "@/lib/server/auth";
import { getBundledDataFilePath, getPrivateDataFilePath } from "@/lib/server/dataDir";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RawMemoryStore = Record<string, Memory | Memory[]>;
type MemoryStore = Record<string, Memory[]>;

type ParseResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const memoryStorePath = getPrivateDataFilePath("localMemories.private.json");
const seedMemoryStorePath = getBundledDataFilePath("localMemories.json");
const memoryStoreKey = "memories";
const memoryTextMaxLength = 80;
const maxPhotosPerMemory = 24;

class MemoryNotFoundError extends Error {
  constructor() {
    super("没有找到这条回忆");
    this.name = "MemoryNotFoundError";
  }
}

class InvalidCoverError extends Error {
  constructor() {
    super("封面必须来自这条回忆的照片");
    this.name = "InvalidCoverError";
  }
}

const normalizeMemoryDate = (value: string) => {
  const match = value.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
  if (!match) return null;

  const [, rawYear, rawMonth, rawDay] = match;
  const year = Number(rawYear);
  const month = Number(rawMonth);
  const day = Number(rawDay);
  const date = new Date(Date.UTC(year, month - 1, day));

  const isValid =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  if (!isValid) return null;

  return `${rawYear}.${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isAllowedImage = (value: string) => isStoredImageValue(value);

const normalizePhotos = (value: unknown) => {
  if (!Array.isArray(value)) return [];

  return value.filter((photo): photo is string => typeof photo === "string" && isAllowedImage(photo));
};

const parseIncomingPhotos = (value: unknown): ParseResult<string[]> => {
  if (value === undefined) return { ok: true, value: [] };
  if (!Array.isArray(value)) return { ok: false, status: 400, error: "照片列表格式不正确" };
  if (value.length > maxPhotosPerMemory) {
    return { ok: false, status: 400, error: `每条回忆最多 ${maxPhotosPerMemory} 张照片` };
  }

  const photos: string[] = [];

  for (const photo of value) {
    if (typeof photo !== "string") {
      return { ok: false, status: 400, error: "照片数据格式不正确" };
    }

    const validation = validateImageValue(photo);
    if (!validation.ok) return validation;

    photos.push(photo);
  }

  return { ok: true, value: photos };
};

function normalizeStoredMemory(cityId: string, value: unknown): Memory[] {
  const city = cities.find((candidate) => candidate.id === cityId);
  if (!city) return [];

  const entries = Array.isArray(value) ? value : [value];

  return entries.flatMap((entry, index) => {
    if (!isRecord(entry)) return [];

    const date = typeof entry.date === "string" ? entry.date.trim() : "待添加日期";
    const text =
      typeof entry.text === "string" && entry.text.trim().length > 0
        ? entry.text.trim()
        : "这段回忆还等着我们慢慢写上。";
    const storedImage = typeof entry.image === "string" && isAllowedImage(entry.image) ? entry.image : "";
    const photos = normalizePhotos(entry.photos);
    const image = storedImage || photos[0] || city.sprite;
    const id = typeof entry.id === "string" ? entry.id : `${city.id}-local-${index}`;
    const createdAt = typeof entry.createdAt === "string" ? entry.createdAt : new Date(0).toISOString();

    return [
      {
        id,
        cityId: city.id,
        city: city.name,
        cityEn: city.nameEn,
        date,
        image,
        photos: photos.length > 0 ? photos : [image],
        text,
        createdAt,
      },
    ];
  });
}

function normalizeMemoryStore(store: RawMemoryStore): MemoryStore {
  return Object.fromEntries(
    Object.entries(store)
      .map(([cityId, value]) => [cityId, normalizeStoredMemory(cityId, value)] as const)
      .filter(([, memories]) => memories.length > 0),
  );
}

async function readMemoryStore(): Promise<MemoryStore> {
  if (isCloudStorageConfigured) {
    return normalizeMemoryStore(await readJsonValue(memoryStoreKey, {}));
  }

  try {
    const file = await readFile(memoryStorePath, "utf8");
    const parsed = JSON.parse(file) as unknown;

    return isRecord(parsed) ? normalizeMemoryStore(parsed as RawMemoryStore) : {};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  try {
    const file = await readFile(seedMemoryStorePath, "utf8");
    const parsed = JSON.parse(file) as unknown;

    return isRecord(parsed) ? normalizeMemoryStore(parsed as RawMemoryStore) : {};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

async function writeMemoryStore(store: MemoryStore) {
  await writeJsonFileAtomic(memoryStorePath, store);
}

const normalizeCurrentStore = (current: unknown) =>
  normalizeMemoryStore(isRecord(current) ? (current as RawMemoryStore) : {});

async function uploadMemoryImages(memory: Memory): Promise<Memory> {
  const photos = await Promise.all(
    (memory.photos?.length ? memory.photos : [memory.image]).map((photo) =>
      uploadDataImage(photo, `memories/${memory.cityId}/${memory.id}`),
    ),
  );
  const image = photos.includes(memory.image)
    ? memory.image
    : memory.image.startsWith("data:image/")
      ? photos[0]
      : memory.image;

  return {
    ...memory,
    image,
    photos,
  };
}

function parseMemoryPayload(payload: unknown): ParseResult<Memory> {
  if (!isRecord(payload) || !isRecord(payload.memory)) {
    return { ok: false, status: 400, error: "回忆数据格式不正确" };
  }

  const cityId = payload.memory.cityId;
  const date = payload.memory.date;
  const text = payload.memory.text;
  const image = payload.memory.image;

  const photosResult = parseIncomingPhotos(payload.memory.photos);
  if (!photosResult.ok) return photosResult;
  const photos = photosResult.value;

  if (
    typeof cityId !== "string" ||
    typeof date !== "string" ||
    typeof text !== "string" ||
    (typeof image !== "string" && photos.length === 0)
  ) {
    return { ok: false, status: 400, error: "回忆数据格式不正确" };
  }

  if (typeof image === "string" && image.length > 0) {
    const validation = validateImageValue(image);
    if (!validation.ok) return validation;
  }

  const city = cities.find((candidate) => candidate.id === cityId);
  const trimmedDate = date.trim();
  const trimmedText = text.trim();
  const normalizedDate = normalizeMemoryDate(trimmedDate);

  if (!city || !normalizedDate) {
    return { ok: false, status: 400, error: "请填写有效的城市和日期" };
  }

  if (trimmedText.length === 0 || trimmedText.length > memoryTextMaxLength) {
    return { ok: false, status: 400, error: `回忆文字需为 1-${memoryTextMaxLength} 个字` };
  }

  const coverImage =
    photos[0] ??
    (typeof image === "string" && image.length > 0 ? image : city.sprite);

  return {
    ok: true,
    value: {
      id: `${city.id}-${randomUUID()}`,
      cityId: city.id,
      city: city.name,
      cityEn: city.nameEn,
      date: normalizedDate,
      image: coverImage,
      photos: photos.length > 0 ? photos : [coverImage],
      text: trimmedText,
      createdAt: new Date().toISOString(),
    },
  };
}

function parseCoverPayload(payload: unknown): ParseResult<{ cityId: string; memoryId: string; coverImage: string }> {
  if (!isRecord(payload)) {
    return { ok: false, status: 400, error: "封面数据格式不正确" };
  }

  const cityId = payload.cityId;
  const memoryId = payload.memoryId;
  const coverImage = payload.coverImage;

  if (typeof cityId !== "string" || typeof memoryId !== "string" || typeof coverImage !== "string") {
    return { ok: false, status: 400, error: "封面数据格式不正确" };
  }

  const validation = validateImageValue(coverImage);
  if (!validation.ok) return validation;

  return { ok: true, value: { cityId, memoryId, coverImage } };
}

function parseEditPayload(payload: unknown): ParseResult<{
  cityId: string;
  memoryId: string;
  updates: Pick<Memory, "city" | "cityEn" | "date" | "image" | "photos" | "text">;
}> {
  if (!isRecord(payload) || !isRecord(payload.memory)) {
    return { ok: false, status: 400, error: "回忆数据格式不正确" };
  }

  const cityId = payload.cityId;
  const memoryId = payload.memoryId;
  const date = payload.memory.date;
  const text = payload.memory.text;
  const image = payload.memory.image;

  const photosResult = parseIncomingPhotos(payload.memory.photos);
  if (!photosResult.ok) return photosResult;
  const photos = photosResult.value;

  if (
    typeof cityId !== "string" ||
    typeof memoryId !== "string" ||
    typeof date !== "string" ||
    typeof text !== "string" ||
    typeof image !== "string"
  ) {
    return { ok: false, status: 400, error: "回忆数据格式不正确" };
  }

  const imageValidation = validateImageValue(image);
  if (!imageValidation.ok) return imageValidation;

  const city = cities.find((candidate) => candidate.id === cityId);
  const trimmedDate = date.trim();
  const trimmedText = text.trim();
  const normalizedDate = normalizeMemoryDate(trimmedDate);

  if (!city || !normalizedDate) {
    return { ok: false, status: 400, error: "请填写有效的城市和日期" };
  }

  if (trimmedText.length === 0 || trimmedText.length > memoryTextMaxLength) {
    return { ok: false, status: 400, error: `回忆文字需为 1-${memoryTextMaxLength} 个字` };
  }

  const safePhotos = photos.length > 0 ? photos : [image];
  const coverImage = safePhotos.includes(image) ? image : safePhotos[0];

  return {
    ok: true,
    value: {
      cityId: city.id,
      memoryId,
      updates: {
        city: city.name,
        cityEn: city.nameEn,
        date: normalizedDate,
        image: coverImage,
        photos: safePhotos,
        text: trimmedText,
      },
    },
  };
}

function parseDeletePayload(payload: unknown): ParseResult<{ cityId: string; memoryId: string }> {
  if (!isRecord(payload)) {
    return { ok: false, status: 400, error: "删除数据格式不正确" };
  }

  const cityId = payload.cityId;
  const memoryId = payload.memoryId;

  if (typeof cityId !== "string" || typeof memoryId !== "string") {
    return { ok: false, status: 400, error: "删除数据格式不正确" };
  }

  return { ok: true, value: { cityId, memoryId } };
}

const validateStoredMemoryImages = (value: Record<string, unknown>): ParseResult<void> => {
  for (const entry of Object.values(value)) {
    const entries = Array.isArray(entry) ? entry : [entry];

    for (const item of entries) {
      if (!isRecord(item)) continue;

      if (typeof item.image === "string" && item.image.length > 0) {
        const validation = validateImageValue(item.image);
        if (!validation.ok) return validation;
      }

      if (Array.isArray(item.photos)) {
        for (const photo of item.photos) {
          if (typeof photo !== "string") continue;

          const validation = validateImageValue(photo);
          if (!validation.ok) return validation;
        }
      }
    }
  }

  return { ok: true, value: undefined };
};

const maskMemoryPhotos = (memories: MemoryStore): MemoryStore =>
  Object.fromEntries(
    Object.entries(memories).map(([cityId, cityMemories]) => [
      cityId,
      cityMemories.map((memory) => ({
        ...memory,
        image: localPrivacyImagePlaceholder,
        photos: memory.photos?.map(() => localPrivacyImagePlaceholder) ?? [localPrivacyImagePlaceholder],
      })),
    ]),
  );

const respondToStoreError = (error: unknown) => {
  if (error instanceof StoreConflictError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  if (error instanceof MemoryNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  if (error instanceof InvalidCoverError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  throw error;
};

export async function GET(request: NextRequest) {
  const authResponse = requireSiteSession(request);
  if (authResponse) return authResponse;

  const memories = await readMemoryStore();

  return NextResponse.json({ memories: isLocalPrivacyRequest(request) ? maskMemoryPhotos(memories) : memories });
}

export async function POST(request: NextRequest) {
  const authResponse = requireAdminSession(request);
  if (authResponse) return authResponse;

  try {
    assertWritableStorageConfigured();
  } catch {
    return NextResponse.json({ error: "Cloud storage (R2) is required to save memories in production" }, { status: 503 });
  }

  const parsed = parseMemoryPayload(await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const memory = await uploadMemoryImages(parsed.value);

  try {
    const { value: nextMemories } = await updateJsonValue<MemoryStore>({
      cloudKey: memoryStoreKey,
      fallback: {},
      readLocal: readMemoryStore,
      writeLocal: writeMemoryStore,
      mutate: (current) => {
        const store = normalizeCurrentStore(current);

        return {
          ...store,
          [memory.cityId]: [memory, ...(store[memory.cityId] ?? [])],
        };
      },
    });

    return NextResponse.json({ memory, memories: nextMemories });
  } catch (error) {
    return respondToStoreError(error);
  }
}

export async function PUT(request: NextRequest) {
  const authResponse = requireAdminSession(request);
  if (authResponse) return authResponse;

  try {
    assertWritableStorageConfigured();
  } catch {
    return NextResponse.json({ error: "Cloud storage (R2) is required to import memories in production" }, { status: 503 });
  }

  const payload = await request.json().catch(() => null);

  if (!isRecord(payload) || !isRecord(payload.memories)) {
    return NextResponse.json({ error: "Invalid memory store payload" }, { status: 400 });
  }

  const imageCheck = validateStoredMemoryImages(payload.memories);
  if (!imageCheck.ok) {
    return NextResponse.json({ error: imageCheck.error }, { status: imageCheck.status });
  }

  const normalizedMemories = normalizeMemoryStore(payload.memories as RawMemoryStore);
  const uploadedMemories = Object.fromEntries(
    await Promise.all(
      Object.entries(normalizedMemories).map(async ([cityId, memories]) => [
        cityId,
        await Promise.all(memories.map((memory) => uploadMemoryImages(memory))),
      ]),
    ),
  );

  try {
    let previousStore: MemoryStore = {};
    const { value: nextMemories } = await updateJsonValue<MemoryStore>({
      cloudKey: memoryStoreKey,
      fallback: {},
      readLocal: readMemoryStore,
      writeLocal: writeMemoryStore,
      mutate: (current) => {
        previousStore = normalizeCurrentStore(current);

        return uploadedMemories;
      },
    });

    await deleteStoredAssets(
      removedAssets(collectMemoryAssets(previousStore), collectMemoryAssets(nextMemories)),
      ["memories/"],
    );

    return NextResponse.json({ memories: nextMemories });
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
    return NextResponse.json({ error: "Cloud storage (R2) is required to update memories in production" }, { status: 503 });
  }

  const rawPayload = await request.json().catch(() => null);
  const editRequested = isRecord(rawPayload) && isRecord(rawPayload.memory);

  if (editRequested) {
    const editPayload = parseEditPayload(rawPayload);
    if (!editPayload.ok) {
      return NextResponse.json({ error: editPayload.error }, { status: editPayload.status });
    }

    const uploaded = await uploadMemoryImages({
      id: editPayload.value.memoryId,
      cityId: editPayload.value.cityId,
      city: editPayload.value.updates.city,
      cityEn: editPayload.value.updates.cityEn,
      date: editPayload.value.updates.date,
      image: editPayload.value.updates.image,
      photos: editPayload.value.updates.photos,
      text: editPayload.value.updates.text,
      createdAt: new Date(0).toISOString(),
    });
    const updates = {
      city: uploaded.city,
      cityEn: uploaded.cityEn,
      date: uploaded.date,
      image: uploaded.image,
      photos: uploaded.photos,
      text: uploaded.text,
    };

    try {
      let previousStore: MemoryStore = {};
      let updatedMemory: Memory | null = null;

      const { value: nextMemories } = await updateJsonValue<MemoryStore>({
        cloudKey: memoryStoreKey,
        fallback: {},
        readLocal: readMemoryStore,
        writeLocal: writeMemoryStore,
        mutate: (current) => {
          const store = normalizeCurrentStore(current);
          previousStore = store;

          const cityMemories = store[editPayload.value.cityId] ?? [];
          const memoryIndex = cityMemories.findIndex((memory) => memory.id === editPayload.value.memoryId);

          if (memoryIndex === -1) throw new MemoryNotFoundError();

          const nextCityMemories = cityMemories.map((entry, index) =>
            index === memoryIndex ? { ...entry, ...updates } : entry,
          );
          updatedMemory = nextCityMemories[memoryIndex];

          return { ...store, [editPayload.value.cityId]: nextCityMemories };
        },
      });

      await deleteStoredAssets(
        removedAssets(collectMemoryAssets(previousStore), collectMemoryAssets(nextMemories)),
        ["memories/"],
      );

      return NextResponse.json({ memory: updatedMemory, memories: nextMemories });
    } catch (error) {
      return respondToStoreError(error);
    }
  }

  const payload = parseCoverPayload(rawPayload);
  if (!payload.ok) {
    return NextResponse.json({ error: payload.error }, { status: payload.status });
  }

  try {
    let updatedMemory: Memory | null = null;

    const { value: nextMemories } = await updateJsonValue<MemoryStore>({
      cloudKey: memoryStoreKey,
      fallback: {},
      readLocal: readMemoryStore,
      writeLocal: writeMemoryStore,
      mutate: (current) => {
        const store = normalizeCurrentStore(current);
        const cityMemories = store[payload.value.cityId] ?? [];
        const memoryIndex = cityMemories.findIndex((memory) => memory.id === payload.value.memoryId);

        if (memoryIndex === -1) throw new MemoryNotFoundError();

        const memory = cityMemories[memoryIndex];
        const photos = memory.photos?.length ? memory.photos : [memory.image];

        if (!photos.includes(payload.value.coverImage)) throw new InvalidCoverError();

        const nextCityMemories = cityMemories.map((entry, index) =>
          index === memoryIndex ? { ...entry, image: payload.value.coverImage } : entry,
        );
        updatedMemory = nextCityMemories[memoryIndex];

        return { ...store, [payload.value.cityId]: nextCityMemories };
      },
    });

    return NextResponse.json({ memory: updatedMemory, memories: nextMemories });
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
    return NextResponse.json({ error: "Cloud storage (R2) is required to delete memories in production" }, { status: 503 });
  }

  const payload = parseDeletePayload(await request.json().catch(() => null));
  if (!payload.ok) {
    return NextResponse.json({ error: payload.error }, { status: payload.status });
  }

  try {
    let previousStore: MemoryStore = {};

    const { value: nextMemories } = await updateJsonValue<MemoryStore>({
      cloudKey: memoryStoreKey,
      fallback: {},
      readLocal: readMemoryStore,
      writeLocal: writeMemoryStore,
      mutate: (current) => {
        const store = normalizeCurrentStore(current);
        previousStore = store;

        const cityMemories = store[payload.value.cityId] ?? [];
        if (!cityMemories.some((memory) => memory.id === payload.value.memoryId)) {
          throw new MemoryNotFoundError();
        }

        const nextCityMemories = cityMemories.filter((memory) => memory.id !== payload.value.memoryId);
        const nextStore = { ...store };

        if (nextCityMemories.length > 0) nextStore[payload.value.cityId] = nextCityMemories;
        else delete nextStore[payload.value.cityId];

        return nextStore;
      },
    });

    await deleteStoredAssets(
      removedAssets(collectMemoryAssets(previousStore), collectMemoryAssets(nextMemories)),
      ["memories/"],
    );

    return NextResponse.json({ memories: nextMemories });
  } catch (error) {
    return respondToStoreError(error);
  }
}
