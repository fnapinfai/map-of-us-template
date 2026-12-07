import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  LOGIN_LOCK_MS,
  LOGIN_MAX_ATTEMPTS,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  MAX_TRACKED_CLIENTS,
  beginLoginAttempt,
  getTrackedClientCount,
  recordLoginFailure,
  recordLoginSuccess,
  resetRateLimitState,
} from "../lib/server/rateLimit.ts";
import { MAX_IMAGE_BYTES, validateImageValue } from "../lib/server/imageValidation.ts";
import {
  StoreConflictError,
  updateJsonWithRetry,
} from "../lib/server/conditionalStore.ts";
import {
  collectAssetMap,
  collectLoginPhotoAssets,
  collectMemoryAssets,
  removedAssets,
  storedAssetKey,
} from "../lib/server/assetCleanup.ts";

const results = [];

const check = (name, fn) => {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
};

const checkAsync = async (name, fn) => {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
};

// ---------------------------------------------------------------- rate limit

check("rate limit: 5 attempts allowed, 6th returns 429 with Retry-After", () => {
  resetRateLimitState();
  const ip = "198.51.100.1";
  const base = 1_000_000;

  for (let index = 0; index < LOGIN_MAX_ATTEMPTS; index += 1) {
    assert.deepEqual(beginLoginAttempt(ip, base + index), { ok: true });
  }

  const limited = beginLoginAttempt(ip, base + LOGIN_MAX_ATTEMPTS);
  assert.equal(limited.ok, false);
  assert.equal(limited.status, 429);
  assert.ok(limited.retryAfterSeconds >= 1 && limited.retryAfterSeconds <= 60);
  assert.match(limited.error, /秒后再试/);
});

check("rate limit: 10 consecutive failures lock for 15 minutes", () => {
  resetRateLimitState();
  const ip = "198.51.100.2";
  let now = 2_000_000;

  for (let index = 0; index < LOGIN_MAX_FAILURES; index += 1) {
    now += LOGIN_WINDOW_MS + 1;
    assert.equal(beginLoginAttempt(ip, now).ok, true);
    recordLoginFailure(ip, now);
  }

  const locked = beginLoginAttempt(ip, now);
  assert.equal(locked.ok, false);
  assert.equal(locked.status, 429);
  assert.equal(locked.retryAfterSeconds, Math.ceil(LOGIN_LOCK_MS / 1000));
  assert.match(locked.error, /登录失败次数过多/);

  const afterLock = beginLoginAttempt(ip, now + LOGIN_LOCK_MS + 1);
  assert.deepEqual(afterLock, { ok: true });
});

check("rate limit: successful login clears failures and window", () => {
  resetRateLimitState();
  const ip = "198.51.100.3";
  const base = 3_000_000;

  for (let index = 0; index < 4; index += 1) {
    assert.equal(beginLoginAttempt(ip, base + index).ok, true);
    recordLoginFailure(ip, base + index);
  }

  recordLoginSuccess(ip);
  assert.equal(getTrackedClientCount(), 0);

  for (let index = 0; index < LOGIN_MAX_ATTEMPTS; index += 1) {
    assert.equal(beginLoginAttempt(ip, base + 1000 + index).ok, true);
  }
});

check("rate limit: tracked client map stays bounded under IP flood", () => {
  resetRateLimitState();
  const base = 4_000_000;

  for (let index = 0; index < MAX_TRACKED_CLIENTS + 25; index += 1) {
    beginLoginAttempt(`flood-${index}`, base);
  }

  assert.ok(getTrackedClientCount() <= MAX_TRACKED_CLIENTS);
  resetRateLimitState();
});

// ---------------------------------------------------------- image validation

check("image: valid PNG data URL accepted", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
  const result = validateImageValue(`data:image/png;base64,${png}`);
  assert.equal(result.ok, true);
  assert.equal(result.kind, "data");
  assert.equal(result.mime, "image/png");
  assert.equal(result.bytes, 4);
});

check("image: SVG data URL rejected with 400", () => {
  const result = validateImageValue("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.match(result.error, /仅支持/);
});

check("image: decoded size over 3MB rejected with 413", () => {
  const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1, 0).toString("base64");
  const result = validateImageValue(`data:image/jpeg;base64,${oversized}`);
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
  assert.match(result.error, /3MB/);
});

check("image: remote and local paths accepted, bad schemes rejected", () => {
  assert.equal(validateImageValue("https://example.com/a.png").ok, true);
  assert.equal(validateImageValue("/photos/a.jpg").ok, true);
  assert.equal(validateImageValue("/sprites/a.png").ok, true);
  assert.equal(validateImageValue("javascript:alert(1)").ok, false);
  assert.equal(validateImageValue("data:text/html;base64,PGgxPg==").ok, false);
});

// -------------------------------------------------------- conditional store

const makeConflictStore = () => {
  let value = { a: 1 };
  let etag = "v1";
  let writes = 0;
  let conflictOnce = true;

  return {
    async read() {
      return { value: structuredClone(value), etag };
    },
    async write(_key, next, expected) {
      writes += 1;

      if (conflictOnce) {
        conflictOnce = false;
        value = { a: 1, b: 2 };
        etag = "v2";

        const error = new Error("precondition failed");
        error.name = "PreconditionFailed";
        throw error;
      }

      if (expected !== etag) {
        const error = new Error("precondition failed");
        error.name = "PreconditionFailed";
        throw error;
      }

      value = structuredClone(next);
      etag = `v${writes + 1}`;
    },
    snapshot: () => structuredClone(value),
    get writes() {
      return writes;
    },
  };
};

await checkAsync("conditional store: 412 conflict retries and merges both changes", async () => {
  const store = makeConflictStore();
  const result = await updateJsonWithRetry(store, "key", {}, (current) => ({ ...current, c: 3 }));

  assert.deepEqual(result.value, { a: 1, b: 2, c: 3 });
  assert.deepEqual(store.snapshot(), { a: 1, b: 2, c: 3 });
  assert.equal(store.writes, 2);
});

await checkAsync("conditional store: persistent conflict throws StoreConflictError after 3 retries", async () => {
  let writes = 0;
  const store = {
    async read() {
      return { value: {}, etag: "x" };
    },
    async write() {
      writes += 1;
      const error = new Error("precondition failed");
      error.name = "PreconditionFailed";
      throw error;
    },
  };

  await assert.rejects(
    () => updateJsonWithRetry(store, "key", {}, () => ({})),
    (error) => error instanceof StoreConflictError,
  );
  assert.equal(writes, 4);
});

// ------------------------------------------------------------ asset cleanup

check("cleanup: removed assets exclude still-referenced URLs", () => {
  const previous = new Set(["u1", "u2", "u3"]);
  const next = new Set(["u2", "u4"]);
  assert.deepEqual(removedAssets(previous, next), ["u1", "u3"]);
});

check("cleanup: memory/asset/login-photo collectors dedupe URLs", () => {
  const memoryAssets = collectMemoryAssets({
    beijing: [
      { image: "u1", photos: ["u1", "u2"] },
      { photos: ["u3"] },
    ],
  });
  assert.deepEqual([...memoryAssets].sort(), ["u1", "u2", "u3"]);

  const mapAssets = collectAssetMap({ a: "u1", b: "u1", c: "u2" });
  assert.deepEqual([...mapAssets].sort(), ["u1", "u2"]);

  const loginAssets = collectLoginPhotoAssets({ photos: { one: "u1", two: "u1" } });
  assert.deepEqual([...loginAssets], ["u1"]);
});

check("cleanup: storedAssetKey only accepts the configured bucket and app prefixes", () => {
  const base = "https://pub.example.com";
  assert.equal(storedAssetKey(`${base}/memories/a/b.jpg`, `${base}/`), "memories/a/b.jpg");
  assert.equal(storedAssetKey(`${base}/city-assets/x.jpg`, base), "city-assets/x.jpg");
  assert.equal(storedAssetKey(`${base}/login-photos/x.jpg`, base), "login-photos/x.jpg");
  assert.equal(storedAssetKey(`${base}/store/memories.json`, base), null);
  assert.equal(storedAssetKey("https://evil.com/memories/a.jpg", base), null);
  assert.equal(storedAssetKey(`${base}/memories/../a.jpg`, base), null);
  assert.equal(storedAssetKey(`${base}/memories//a.jpg`, base), null);
  assert.equal(storedAssetKey(`${base}/memories/a\\b.jpg`, base), null);
  assert.equal(storedAssetKey(`${base}/photos/a.jpg`, base), null);
  assert.equal(storedAssetKey(`${base}/login-photos/x.jpg`, base, ["memories/"]), null);
  assert.equal(storedAssetKey(`${base}/memories/a.jpg`, base, ["memories/"]), "memories/a.jpg");
});

// -------------------------------------------------------------- integration

const readLocalEnv = () => {
  try {
    const text = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    return Object.fromEntries(
      text
        .split(/\r?\n/)
        .filter((line) => line && !line.trimStart().startsWith("#") && line.includes("="))
        .map((line) => {
          const index = line.indexOf("=");
          const value = line.slice(index + 1).trim().replace(/^["']|["']$/g, "");

          return [line.slice(0, index).trim(), value];
        }),
    );
  } catch {
    return {};
  }
};

const integrationEnabled = process.env.PHASE0_INTEGRATION === "1";

if (integrationEnabled) {
  const baseUrl = process.env.PHASE0_BASE_URL || "http://localhost:3002";
  const env = readLocalEnv();
  const sitePassword = env.SITE_PASSWORD;
  const adminPassword = env.ADMIN_PASSWORD;
  const wrongPassword = sitePassword === "0000" ? "0001" : "0000";

  const postJson = (path, body, headers = {}) =>
    fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  const login = (mode, password, ip) =>
    postJson("/api/auth/login", { mode, password }, { "x-forwarded-for": ip });

  const getCookies = (response) =>
    response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

  if (!sitePassword || !adminPassword) {
    console.error("FAIL integration: .env.local is missing SITE_PASSWORD or ADMIN_PASSWORD");
    results.push({ name: "integration env", ok: false });
  } else {
    await checkAsync("integration: login rate limit returns 401 x5 then 429 + Retry-After", async () => {
      const ip = "203.0.113.10";
      const statuses = [];

      for (let index = 0; index < 6; index += 1) {
        const response = await login("site", wrongPassword, ip);
        statuses.push(response.status);

        if (index === 5) {
          assert.equal(response.status, 429);
          assert.ok(Number(response.headers.get("retry-after")) >= 1);
          const data = await response.json();
          assert.match(data.error, /秒后再试/);
        }
      }

      assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
    });

    await checkAsync("integration: successful login clears the failure window", async () => {
      const ip = "203.0.113.11";

      for (let index = 0; index < 4; index += 1) {
        assert.equal((await login("site", wrongPassword, ip)).status, 401);
      }

      assert.equal((await login("site", sitePassword, ip)).status, 200);

      for (let index = 0; index < 5; index += 1) {
        assert.equal((await login("site", wrongPassword, ip)).status, 401);
      }
    });

    const adminLogin = await login("admin", adminPassword, "203.0.113.12");
    const adminCookies = getCookies(adminLogin);

    await checkAsync("integration: admin can read password persistence capability", async () => {
      assert.equal(adminLogin.status, 200);
      assert.ok(adminCookies.includes("mapofus_admin="));

      const response = await fetch(`${baseUrl}/api/auth/password`, {
        headers: { cookie: adminCookies },
      });
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.canPersist, false);
    });

    await checkAsync("integration: authenticated reads still reach the configured store", async () => {
      const memoriesResponse = await fetch(`${baseUrl}/api/memories`, {
        headers: { cookie: adminCookies },
      });
      assert.equal(memoriesResponse.status, 200);
      const memoriesData = await memoriesResponse.json();
      assert.equal(typeof memoriesData.memories, "object");

      const assetsResponse = await fetch(`${baseUrl}/api/city-assets`, {
        headers: { cookie: adminCookies },
      });
      assert.equal(assetsResponse.status, 200);
      const assetsData = await assetsResponse.json();
      assert.equal(typeof assetsData.assets, "object");

      const photosResponse = await fetch(`${baseUrl}/api/login-photos`);
      assert.equal(photosResponse.status, 200);
      const photosData = await photosResponse.json();
      assert.equal(typeof photosData.photos, "object");
    });

    await checkAsync("integration: 5-digit site password is rejected with 400", async () => {
      const response = await postJson(
        "/api/auth/password",
        { target: "site", newPassword: "12345" },
        { cookie: adminCookies },
      );
      assert.equal(response.status, 400);
      const data = await response.json();
      assert.match(data.error, /4 位数字/);
    });

    await checkAsync("integration: web deployment rejects non-persistent password change with 409", async () => {
      const candidate = sitePassword === "2468" ? "1357" : "2468";
      const response = await postJson(
        "/api/auth/password",
        { target: "site", newPassword: candidate },
        { cookie: adminCookies },
      );
      assert.equal(response.status, 409);
      const data = await response.json();
      assert.equal(data.persisted, false);
      assert.match(data.error, /云端部署/);

      assert.equal((await login("site", sitePassword, "203.0.113.13")).status, 200);
      assert.equal((await login("site", candidate, "203.0.113.14")).status, 401);
    });

    await checkAsync("integration: SVG memory image is rejected before any write", async () => {
      const response = await postJson(
        "/api/memories",
        {
          memory: {
            cityId: "beijing",
            date: "2026.12.07",
            text: "test",
            image: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
            photos: [],
          },
        },
        { cookie: adminCookies },
      );
      assert.equal(response.status, 400);
      const data = await response.json();
      assert.match(data.error, /仅支持/);
    });
  }
}

// ------------------------------------------------------------------ summary

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);

if (failed.length > 0) {
  process.exitCode = 1;
}
