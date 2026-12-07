export type ConditionalSnapshot<T> = {
  value: T;
  etag: string | null;
};

export type ConditionalStore = {
  read<T>(key: string, fallback: T): Promise<ConditionalSnapshot<T>>;
  write<T>(key: string, value: T, etag: string | null): Promise<void>;
};

export class StoreConflictError extends Error {
  constructor(message = "数据刚刚被另一台设备修改，请刷新后重试") {
    super(message);
    this.name = "StoreConflictError";
  }
}

export const isPreconditionFailed = (error: unknown) => {
  if (typeof error !== "object" || error === null) return false;

  const candidate = error as { name?: string; $metadata?: { httpStatusCode?: number } };

  return candidate.name === "PreconditionFailed" || candidate.$metadata?.httpStatusCode === 412;
};

export type UpdateJsonOptions = {
  retries?: number;
};

export async function updateJsonWithRetry<TRaw, TNext>(
  store: ConditionalStore,
  key: string,
  fallback: TRaw,
  mutate: (current: TRaw) => TNext | Promise<TNext>,
  options: UpdateJsonOptions = {},
): Promise<{ value: TNext; previous: TRaw }> {
  const retries = Math.max(0, options.retries ?? 3);

  for (let attempt = 0; ; attempt += 1) {
    const snapshot = await store.read<TRaw>(key, fallback);
    const next = await mutate(snapshot.value);

    try {
      await store.write(key, next, snapshot.etag);

      return { value: next, previous: snapshot.value };
    } catch (error) {
      if (!isPreconditionFailed(error)) throw error;
      if (attempt >= retries) throw new StoreConflictError();
    }
  }
}
