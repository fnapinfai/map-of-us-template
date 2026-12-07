export const STORED_ASSET_PREFIXES = ["memories/", "city-assets/", "login-photos/"] as const;

type MemoryLike = {
  image?: string;
  photos?: string[];
};

export function collectMemoryAssets(store: Record<string, MemoryLike[]>): Set<string> {
  const assets = new Set<string>();

  for (const memories of Object.values(store)) {
    for (const memory of memories) {
      if (typeof memory.image === "string" && memory.image.length > 0) {
        assets.add(memory.image);
      }

      for (const photo of memory.photos ?? []) {
        if (typeof photo === "string" && photo.length > 0) {
          assets.add(photo);
        }
      }
    }
  }

  return assets;
}

export function collectAssetMap(store: Record<string, string>): Set<string> {
  return new Set(Object.values(store).filter((value) => typeof value === "string" && value.length > 0));
}

export function collectLoginPhotoAssets(store: { photos: Record<string, string> }): Set<string> {
  return collectAssetMap(store.photos);
}

export function removedAssets(previous: Set<string>, next: Set<string>): string[] {
  return [...previous].filter((asset) => !next.has(asset));
}

/**
 * Returns the R2 object key for a value that points at the configured public
 * bucket, or null for external/local URLs and for keys outside the prefixes
 * this app is allowed to delete.
 */
export function storedAssetKey(
  value: string,
  publicBaseUrl: string | undefined,
  allowedPrefixes: readonly string[] = STORED_ASSET_PREFIXES,
): string | null {
  if (!publicBaseUrl) return null;

  const base = publicBaseUrl.replace(/\/+$/, "");
  if (!value.startsWith(`${base}/`)) return null;

  const key = value.slice(base.length + 1);
  if (!key || key.startsWith("/") || key.includes("\\")) return null;

  const segments = key.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) return null;

  if (!allowedPrefixes.some((prefix) => key.startsWith(prefix))) return null;

  return key;
}
