import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const shouldUseLocalFileStorage = process.env.MAP_OF_US_STORAGE_MODE === "local";

const r2AccountId = process.env.R2_ACCOUNT_ID;
const r2AccessKeyId = process.env.R2_ACCESS_KEY_ID;
const r2SecretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const r2Bucket = process.env.R2_BUCKET ?? "map-of-us";
const r2PublicBaseUrl = process.env.R2_PUBLIC_BASE_URL;
const storeEncryptionSecret = process.env.R2_STORE_ENCRYPTION_KEY;

export const isCloudStorageConfigured = !shouldUseLocalFileStorage && Boolean(
  r2AccountId && r2AccessKeyId && r2SecretAccessKey,
);
export const shouldRequirePersistentStorage =
  process.env.NODE_ENV === "production" && !shouldUseLocalFileStorage;

export function assertWritableStorageConfigured() {
  if (shouldRequirePersistentStorage && !isCloudStorageConfigured) {
    throw new Error("Cloud storage (R2) is required for write operations in production.");
  }
}

let s3Client: S3Client | null = null;

function getS3Client() {
  if (shouldUseLocalFileStorage) return null;
  if (!r2AccountId || !r2AccessKeyId || !r2SecretAccessKey) return null;

  if (!s3Client) {
    s3Client = new S3Client({
      region: "auto",
      endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: r2AccessKeyId,
        secretAccessKey: r2SecretAccessKey,
      },
    });
  }

  return s3Client;
}

// The bucket is public (photos are served straight from R2_PUBLIC_BASE_URL), so every
// object in it can be fetched without the site password. Photos rely on unguessable
// file names; the data files sit at fixed paths, so each one is sealed with
// AES-256-GCM under a key that only the server holds.
const storeEnvelopeVersion = 1;
const storeCipherAlgorithm = "aes-256-gcm";
let storeCipherKey: Buffer | null = null;

type StoreEnvelope = { v: number; alg: string; iv: string; tag: string; data: string };

function getStoreCipherKey() {
  if (!storeEncryptionSecret) {
    throw new Error("R2_STORE_ENCRYPTION_KEY is required to read or write the cloud data store.");
  }

  if (!storeCipherKey) {
    storeCipherKey = Buffer.from(scryptSync(storeEncryptionSecret, "map-of-us-store", 32));
  }

  return storeCipherKey;
}

function sealStoreValue(value: unknown): StoreEnvelope {
  const iv = randomBytes(12);
  const cipher = createCipheriv(storeCipherAlgorithm, getStoreCipherKey(), iv);
  const data = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(value), "utf8")), cipher.final()]);

  return {
    v: storeEnvelopeVersion,
    alg: storeCipherAlgorithm,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}

function openStoreValue(raw: string) {
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    envelope = null;
  }

  if (
    !envelope ||
    typeof envelope !== "object" ||
    (envelope as StoreEnvelope).v !== storeEnvelopeVersion ||
    (envelope as StoreEnvelope).alg !== storeCipherAlgorithm ||
    typeof (envelope as StoreEnvelope).iv !== "string" ||
    typeof (envelope as StoreEnvelope).tag !== "string" ||
    typeof (envelope as StoreEnvelope).data !== "string"
  ) {
    throw new Error("Cloud data store object has an unknown format.");
  }

  const { iv, tag, data } = envelope as StoreEnvelope;
  const key = getStoreCipherKey();

  try {
    const decipher = createDecipheriv(storeCipherAlgorithm, key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]);

    return JSON.parse(plaintext.toString("utf8"));
  } catch {
    throw new Error(
      "Cloud data store cannot be decrypted: R2_STORE_ENCRYPTION_KEY does not match the key that wrote it.",
    );
  }
}

const storeObjectKey = (key: string) => `store/${key}.json`;

export async function readJsonValue<T>(key: string, fallback: T): Promise<T> {
  const client = getS3Client();
  if (!client) return fallback;

  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: r2Bucket,
        Key: storeObjectKey(key),
      }),
    );

    const body = await response.Body?.transformToByteArray();
    if (!body) return fallback;

    return openStoreValue(new TextDecoder().decode(body)) as T;
  } catch (error) {
    if ((error as { name?: string }).name === "NoSuchKey") return fallback;
    throw error;
  }
}

export async function writeJsonValue<T>(key: string, value: T): Promise<T> {
  const client = getS3Client();
  if (!client) return value;

  await client.send(
    new PutObjectCommand({
      Bucket: r2Bucket,
      Key: storeObjectKey(key),
      Body: Buffer.from(JSON.stringify(sealStoreValue(value)), "utf8"),
      ContentType: "application/json",
    }),
  );

  return value;
}

const dataUrlPattern = /^data:([^;]+);base64,(.+)$/;

const extensionByMime = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

export function isDataImageUrl(value: string) {
  return value.startsWith("data:image/");
}

const randomFileName = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export async function uploadDataImage(
  value: string,
  pathPrefix: string,
  fallbackFileName: string,
) {
  const client = getS3Client();
  if (!client || !isDataImageUrl(value)) return value;

  if (!r2PublicBaseUrl) {
    throw new Error("R2_PUBLIC_BASE_URL is required to upload images.");
  }

  const match = dataUrlPattern.exec(value);
  if (!match) return value;

  const [, mimeType, base64] = match;
  const extension = extensionByMime.get(mimeType) ?? "png";
  const filePath = `${pathPrefix}/${randomFileName()}.${extension}`.replaceAll(/\/+/g, "/");
  const bytes = Buffer.from(base64, "base64");

  await client.send(
    new PutObjectCommand({
      Bucket: r2Bucket,
      Key: filePath,
      Body: bytes,
      ContentType: mimeType,
    }),
  );

  return `${r2PublicBaseUrl.replace(/\/+$/, "")}/${filePath}`;
}

// Unused while images are served from a public bucket; kept for a future
// switch to a private bucket with short-lived signed read URLs.
export const getSignedReadUrl = async (filePath: string) => {
  const client = getS3Client();
  if (!client) return null;

  return getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: r2Bucket, Key: filePath }),
    { expiresIn: 300 },
  );
};
