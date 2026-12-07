import { readFile } from "fs/promises";
import { NextResponse, type NextRequest } from "next/server";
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
import { collectLoginPhotoAssets, removedAssets } from "@/lib/server/assetCleanup";
import { isLocalPrivacyRequest } from "@/lib/localPrivacy";
import { getMissingAuthEnv, requireAdminSession } from "@/lib/server/auth";
import { getPrivateDataFilePath } from "@/lib/server/dataDir";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type LoginPhotoText = {
  city?: string;
  label?: string;
};

type LoginPhotoStore = {
  photos: Record<string, string>;
  texts: Record<string, LoginPhotoText>;
};

type ParseResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const loginPhotoStorePath = getPrivateDataFilePath("loginPhotos.private.json");
const loginPhotoStoreKey = "login-photos";
const slotIdPattern = /^[a-z0-9_-]{1,40}$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isAllowedImage = (value: string) => isStoredImageValue(value);

function normalizePhotoMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};

  return Object.fromEntries(
    Object.entries(value).filter(
      ([slotId, image]) =>
        typeof slotId === "string" &&
        slotIdPattern.test(slotId) &&
        typeof image === "string" &&
        isAllowedImage(image),
    ),
  ) as Record<string, string>;
}

function normalizeTextMap(value: unknown): Record<string, LoginPhotoText> {
  if (!isRecord(value)) return {};

  return Object.fromEntries(
    Object.entries(value).flatMap(([slotId, text]) => {
      if (!slotIdPattern.test(slotId) || !isRecord(text)) return [];

      const item = {
        city: typeof text.city === "string" ? text.city.trim().slice(0, 40) : undefined,
        label: typeof text.label === "string" ? text.label.trim().slice(0, 80) : undefined,
      };

      return item.city || item.label ? [[slotId, item] as const] : [];
    }),
  ) as Record<string, LoginPhotoText>;
}

function normalizeLoginPhotoStore(value: unknown): LoginPhotoStore {
  if (!isRecord(value)) return { photos: {}, texts: {} };

  return {
    photos: normalizePhotoMap(isRecord(value.photos) ? value.photos : value),
    texts: normalizeTextMap(value.texts),
  };
}

async function readLoginPhotoStore(): Promise<LoginPhotoStore> {
  if (isCloudStorageConfigured) {
    return normalizeLoginPhotoStore(await readJsonValue(loginPhotoStoreKey, {}));
  }

  try {
    const file = await readFile(loginPhotoStorePath, "utf8");
    return normalizeLoginPhotoStore(JSON.parse(file) as unknown);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { photos: {}, texts: {} };
    throw error;
  }
}

async function writeLoginPhotoStore(store: LoginPhotoStore) {
  await writeJsonFileAtomic(loginPhotoStorePath, store);
}

function parseLoginPhotoPayload(
  payload: unknown,
): ParseResult<{ slotId: string; image: string } | { slotId: string; text: LoginPhotoText }> {
  if (!isRecord(payload)) {
    return { ok: false, status: 400, error: "登录照片数据格式不正确" };
  }

  const slotId = payload.slotId;
  const image = payload.image;
  const text = payload.text;

  if (typeof slotId !== "string" || !slotIdPattern.test(slotId)) {
    return { ok: false, status: 400, error: "登录照片槽位不正确" };
  }

  if (typeof image === "string") {
    const validation = validateImageValue(image);
    if (!validation.ok) return validation;

    return { ok: true, value: { slotId, image } };
  }

  if (isRecord(text)) {
    const normalizedText = normalizeTextMap({ [slotId]: text })[slotId];
    if (!normalizedText) {
      return { ok: false, status: 400, error: "登录文字不能为空" };
    }

    return { ok: true, value: { slotId, text: normalizedText } };
  }

  return { ok: false, status: 400, error: "登录照片数据格式不正确" };
}

function parseSlotPayload(payload: unknown): ParseResult<{ slotId: string; kind: "photo" | "text" }> {
  if (!isRecord(payload) || typeof payload.slotId !== "string" || !slotIdPattern.test(payload.slotId)) {
    return { ok: false, status: 400, error: "登录照片槽位不正确" };
  }

  return {
    ok: true,
    value: {
      slotId: payload.slotId,
      kind: payload.kind === "text" ? "text" : "photo",
    },
  };
}

const validateStoredPhotoImages = (value: Record<string, unknown>): ParseResult<void> => {
  for (const image of Object.values(value)) {
    if (typeof image !== "string") continue;

    const validation = validateImageValue(image);
    if (!validation.ok) return validation;
  }

  return { ok: true, value: undefined };
};

const respondToStoreError = (error: unknown) => {
  if (error instanceof StoreConflictError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  throw error;
};

export async function GET(request: NextRequest) {
  // These 9 photos are placeholders shown on the pre-login unlock screen, so
  // they must be readable without a site session. Otherwise a user's custom
  // photos only appear after logging in (e.g. on the settings page) and the
  // login screen keeps showing the defaults.
  if (getMissingAuthEnv().length > 0) {
    return NextResponse.json({ photos: {}, texts: {} });
  }

  if (isLocalPrivacyRequest(request)) {
    return NextResponse.json({ photos: {}, texts: {} });
  }

  const { photos, texts } = await readLoginPhotoStore();

  return NextResponse.json({ photos, texts });
}

export async function PUT(request: NextRequest) {
  const authResponse = requireAdminSession(request);
  if (authResponse) return authResponse;

  try {
    assertWritableStorageConfigured();
  } catch {
    return NextResponse.json(
      { error: "Cloud storage (R2) is required to save login photos in production" },
      { status: 503 },
    );
  }

  const payload = parseLoginPhotoPayload(await request.json().catch(() => null));
  if (!payload.ok) {
    return NextResponse.json({ error: payload.error }, { status: payload.status });
  }

  const loginPhoto = payload.value;

  if ("image" in loginPhoto) {
    const image = await uploadDataImage(loginPhoto.image, `login-photos/${loginPhoto.slotId}`);

    try {
      let previousStore: LoginPhotoStore = { photos: {}, texts: {} };

      const { value: nextStore } = await updateJsonValue<LoginPhotoStore>({
        cloudKey: loginPhotoStoreKey,
        fallback: {},
        readLocal: readLoginPhotoStore,
        writeLocal: writeLoginPhotoStore,
        mutate: (current) => {
          previousStore = normalizeLoginPhotoStore(current);

          return {
            ...previousStore,
            photos: { ...previousStore.photos, [loginPhoto.slotId]: image },
          };
        },
      });

      await deleteStoredAssets(
        removedAssets(collectLoginPhotoAssets(previousStore), collectLoginPhotoAssets(nextStore)),
        ["login-photos/"],
      );

      return NextResponse.json(nextStore);
    } catch (error) {
      return respondToStoreError(error);
    }
  }

  try {
    const { value: nextStore } = await updateJsonValue<LoginPhotoStore>({
      cloudKey: loginPhotoStoreKey,
      fallback: {},
      readLocal: readLoginPhotoStore,
      writeLocal: writeLoginPhotoStore,
      mutate: (current) => {
        const previousStore = normalizeLoginPhotoStore(current);

        return {
          ...previousStore,
          texts: { ...previousStore.texts, [loginPhoto.slotId]: loginPhoto.text },
        };
      },
    });

    return NextResponse.json(nextStore);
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
    return NextResponse.json(
      { error: "Cloud storage (R2) is required to import login photos in production" },
      { status: 503 },
    );
  }

  const payload = await request.json().catch(() => null);

  if (!isRecord(payload) || (!isRecord(payload.photos) && !isRecord(payload.texts))) {
    return NextResponse.json({ error: "Invalid login photo store payload" }, { status: 400 });
  }

  if (isRecord(payload.photos)) {
    const imageCheck = validateStoredPhotoImages(payload.photos);
    if (!imageCheck.ok) {
      return NextResponse.json({ error: imageCheck.error }, { status: imageCheck.status });
    }
  }

  const normalizedPhotos = normalizePhotoMap(payload.photos);
  const uploadedPhotos = Object.fromEntries(
    await Promise.all(
      Object.entries(normalizedPhotos).map(async ([slotId, image]) => [
        slotId,
        await uploadDataImage(image, `login-photos/${slotId}`),
      ]),
    ),
  );
  const hasPhotos = isRecord(payload.photos);
  const hasTexts = isRecord(payload.texts);

  try {
    let previousStore: LoginPhotoStore = { photos: {}, texts: {} };

    const { value: nextStore } = await updateJsonValue<LoginPhotoStore>({
      cloudKey: loginPhotoStoreKey,
      fallback: {},
      readLocal: readLoginPhotoStore,
      writeLocal: writeLoginPhotoStore,
      mutate: (current) => {
        previousStore = normalizeLoginPhotoStore(current);

        return {
          photos: hasPhotos ? uploadedPhotos : previousStore.photos,
          texts: hasTexts ? normalizeTextMap(payload.texts) : previousStore.texts,
        };
      },
    });

    await deleteStoredAssets(
      removedAssets(collectLoginPhotoAssets(previousStore), collectLoginPhotoAssets(nextStore)),
      ["login-photos/"],
    );

    return NextResponse.json(nextStore);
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
    return NextResponse.json(
      { error: "Cloud storage (R2) is required to delete login photos in production" },
      { status: 503 },
    );
  }

  const payload = parseSlotPayload(await request.json().catch(() => null));
  if (!payload.ok) {
    return NextResponse.json({ error: payload.error }, { status: payload.status });
  }

  try {
    let previousStore: LoginPhotoStore = { photos: {}, texts: {} };

    const { value: nextStore } = await updateJsonValue<LoginPhotoStore>({
      cloudKey: loginPhotoStoreKey,
      fallback: {},
      readLocal: readLoginPhotoStore,
      writeLocal: writeLoginPhotoStore,
      mutate: (current) => {
        previousStore = normalizeLoginPhotoStore(current);

        const next = {
          photos: { ...previousStore.photos },
          texts: { ...previousStore.texts },
        };

        if (payload.value.kind === "text") delete next.texts[payload.value.slotId];
        else delete next.photos[payload.value.slotId];

        return next;
      },
    });

    await deleteStoredAssets(
      removedAssets(collectLoginPhotoAssets(previousStore), collectLoginPhotoAssets(nextStore)),
      ["login-photos/"],
    );

    return NextResponse.json(nextStore);
  } catch (error) {
    return respondToStoreError(error);
  }
}
