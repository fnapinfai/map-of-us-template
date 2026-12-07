"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Archive,
  BookOpen,
  CalendarDays,
  Heart,
  LogOut,
  Map as MapIcon,
  Mountain,
  Settings,
  UserRound,
  X,
} from "lucide-react";

const tabRoutes = new Set([
  "/map",
  "/hikes",
  "/memories",
  "/favorites",
  "/anniversaries",
  "/time-capsule",
  "/settings",
]);

const profileRoutes = new Set(["/favorites", "/anniversaries", "/time-capsule", "/settings"]);

const profileLinks = [
  { href: "/favorites", label: "地点收藏", icon: Heart },
  { href: "/anniversaries", label: "纪念日", icon: CalendarDays },
  { href: "/time-capsule", label: "时光宝盒", icon: Archive },
  { href: "/settings", label: "设置", icon: Settings },
] as const;

const isTabBarRoute = (pathname: string | null) =>
  Boolean(pathname && (tabRoutes.has(pathname) || pathname.startsWith("/province/")));

const activeTabClass = "text-[#B76A7B]";
const inactiveTabClass = "text-[#5A6670]/72 hover:text-[#5A6670]";

export default function MobileTabBar() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const onProvinceMap = Boolean(pathname?.startsWith("/province/"));
  const profileActive = Boolean(pathname && profileRoutes.has(pathname));

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  if (!isTabBarRoute(pathname)) return null;

  const closeMenu = () => {
    setMenuOpen(false);
    setConfirmingLogout(false);
  };

  const logout = async () => {
    if (loggingOut) return;

    if (!confirmingLogout) {
      setConfirmingLogout(true);

      return;
    }

    setLoggingOut(true);

    await fetch("/api/auth/login", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "all" }),
    }).catch(() => {});

    window.location.assign("/");
  };

  const primaryTabs = [
    { key: "map", label: "地图", href: "/map", icon: MapIcon, active: pathname === "/map" || onProvinceMap },
    { key: "hikes", label: "爬山", href: "/hikes", icon: Mountain, active: pathname === "/hikes" },
    { key: "memories", label: "回忆", href: "/memories", icon: BookOpen, active: pathname === "/memories" },
  ] as const;

  return (
    <>
      <nav
        aria-label="主导航"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#D8DDD8]/75 bg-[#FAFBF7]/88 shadow-[0_-12px_32px_rgba(90,102,112,0.10)] backdrop-blur-xl lg:hidden"
        style={{ paddingBottom: "var(--safe-bottom)" }}
      >
        <div
          className="mx-auto grid max-w-lg grid-cols-4 px-1"
          style={{ height: "var(--mobile-tab-height, 60px)" }}
        >
          {primaryTabs.map(({ key, label, href, icon: Icon, active }) => (
            <Link
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`tap-feedback relative flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-semibold transition-colors ${
                active ? activeTabClass : inactiveTabClass
              }`}
            >
              {active && (
                <span
                  className="absolute top-0.5 h-0.5 w-7 rounded-full bg-[#E8B8C2]"
                  aria-hidden="true"
                />
              )}
              <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.9} />
              <span>{label}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className={`tap-feedback relative flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-semibold transition-colors ${
              profileActive || menuOpen ? activeTabClass : inactiveTabClass
            }`}
          >
            {profileActive && (
              <span
                className="absolute top-0.5 h-0.5 w-7 rounded-full bg-[#E8B8C2]"
                aria-hidden="true"
              />
            )}
            <UserRound className="h-5 w-5" strokeWidth={profileActive ? 2.2 : 1.9} />
            <span>我的</span>
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="我的">
          <button
            type="button"
            aria-label="关闭我的菜单"
            className="absolute inset-0 bg-[#344451]/24 backdrop-blur-[2px]"
            onClick={closeMenu}
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-[#D8DDD8] bg-[#FAFBF7]/96 px-5 pb-[calc(var(--safe-bottom)_+_1.25rem)] pt-3 shadow-[0_-18px_48px_rgba(90,102,112,0.18)] backdrop-blur-xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D8DDD8]" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <p className="text-base font-semibold text-[#5A6670]">我的</p>
              <button
                type="button"
                onClick={closeMenu}
                aria-label="关闭我的菜单"
                className="grid h-11 w-11 place-items-center rounded-full text-[#5A6670]/72 transition hover:bg-[#D6E8F0]/40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {profileLinks.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={closeMenu}
                  aria-current={pathname === href ? "page" : undefined}
                  className={`tap-feedback flex min-h-11 items-center gap-3 rounded-[10px] border px-4 py-3 text-sm font-semibold transition ${
                    pathname === href
                      ? "border-[#F5DCE0] bg-[#F5DCE0]/55 text-[#B76A7B]"
                      : "border-[#D8DDD8]/70 bg-white/50 text-[#5A6670]/78 hover:border-[#F5DCE0]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              disabled={loggingOut}
              className="tap-feedback mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-[#E8B8C2]/60 px-4 py-3 text-sm font-semibold text-[#B76A7B] transition hover:bg-[#F5DCE0]/40 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              {loggingOut ? "正在退出…" : confirmingLogout ? "再点一次，确认退出登录" : "退出登录"}
            </button>
            {confirmingLogout && !loggingOut && (
              <p className="mt-2 text-center text-xs text-[#5A6670]/62">
                退出后需要重新输入进入密码
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
