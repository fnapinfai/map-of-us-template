import { mkdir, readFile, rename, writeFile } from "fs/promises";
import { randomBytes } from "crypto";
import path from "path";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const sitePasswordPattern = /^\d{4}$/;
const adminPasswordMinLength = 6;
const adminPasswordMaxLength = 64;
const adminPasswordWhitespace = /\s/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const writeAuthConfigAtomic = async (configPath: string, config: Record<string, unknown>) => {
  await mkdir(path.dirname(configPath), { recursive: true });

  const tempPath = `${configPath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  await rename(tempPath, configPath);
};

export async function GET(request: NextRequest) {
  const authError = requireAdminSession(request);
  if (authError) return authError;

  return NextResponse.json({
    canPersist: Boolean(process.env.MAP_OF_US_AUTH_CONFIG),
    sitePasswordRule: "4 digits",
    adminPasswordMinLength,
    adminPasswordMaxLength,
  });
}

export async function POST(request: NextRequest) {
  const authError = requireAdminSession(request);
  if (authError) return authError;

  const payload = await request.json().catch(() => null);
  if (!isRecord(payload)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const target = payload.target === "admin" ? "admin" : payload.target === "site" ? "site" : null;
  const rawPassword = typeof payload.newPassword === "string" ? payload.newPassword : "";
  const newPassword = rawPassword.trim();

  if (!target) {
    return NextResponse.json({ error: "Invalid target" }, { status: 400 });
  }

  if (target === "site") {
    if (!sitePasswordPattern.test(newPassword)) {
      return NextResponse.json({ error: "进入密码必须是 4 位数字（例如 1223）" }, { status: 400 });
    }
  } else if (
    newPassword.length < adminPasswordMinLength ||
    newPassword.length > adminPasswordMaxLength ||
    adminPasswordWhitespace.test(rawPassword)
  ) {
    return NextResponse.json(
      { error: `管理员密码需为 ${adminPasswordMinLength}-${adminPasswordMaxLength} 位，且不能包含空格` },
      { status: 400 },
    );
  }

  const configPath = process.env.MAP_OF_US_AUTH_CONFIG;
  if (!configPath) {
    return NextResponse.json(
      {
        error:
          "当前为云端部署，密码由环境变量管理。请在 Vercel 后台修改 SITE_PASSWORD / ADMIN_PASSWORD 后重新部署。",
        persisted: false,
        canPersist: false,
      },
      { status: 409 },
    );
  }

  let config: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(await readFile(configPath, "utf8")) as unknown;
    if (isRecord(parsed)) config = parsed;
  } catch {
    config = {};
  }

  if (target === "site") config.sitePassword = newPassword;
  else config.adminPassword = newPassword;

  // Keep both passwords in the desktop config so a later launch does not
  // regenerate defaults for the field that was not changed here.
  if (typeof config.sitePassword !== "string" && process.env.SITE_PASSWORD) {
    config.sitePassword = process.env.SITE_PASSWORD;
  }
  if (typeof config.adminPassword !== "string" && process.env.ADMIN_PASSWORD) {
    config.adminPassword = process.env.ADMIN_PASSWORD;
  }

  if (typeof config.cookieSecret !== "string" && process.env.AUTH_COOKIE_SECRET) {
    config.cookieSecret = process.env.AUTH_COOKIE_SECRET;
  }

  try {
    await writeAuthConfigAtomic(configPath, config);
  } catch {
    return NextResponse.json(
      { error: "密码保存失败，请检查本地数据目录的写入权限。", persisted: false, canPersist: true },
      { status: 500 },
    );
  }

  // Update the running server only after the new password is safely on disk.
  if (target === "site") process.env.SITE_PASSWORD = newPassword;
  else process.env.ADMIN_PASSWORD = newPassword;

  return NextResponse.json({ ok: true, persisted: true, canPersist: true });
}
