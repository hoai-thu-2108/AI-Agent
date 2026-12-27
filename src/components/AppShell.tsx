"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  UserCheck,
  LayoutDashboard,
  FolderCheck,
  Music2,
  Shirt,
  PersonStanding,
  HardDrive,
  Menu,
  X,
  ShieldAlert,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { StorageUsageReport } from "@/lib/storage";

function formatShortBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [usage, setUsage] = useState<StorageUsageReport | null>(null);

  useEffect(() => {
    fetch("/api/storage/usage")
      .then((r) => r.json())
      .then((d: { usage?: StorageUsageReport | null }) =>
        setUsage(d.usage ?? null)
      )
      .catch(() => {});
  }, [pathname]);

  const navGroups = [
    {
      label: "Không gian làm việc",
      items: [
        {
          href: "/",
          label: "Dashboard & Sản phẩm",
          icon: LayoutDashboard,
          match: (p: string) => p === "/" || p.startsWith("/studio"),
        },
        {
          href: "/koc",
          label: "KOC AI Cố định",
          icon: UserCheck,
          match: (p: string) => p.startsWith("/koc"),
        },
        {
          href: "/wardrobe",
          label: "Tủ đồ của Xu",
          icon: Shirt,
          match: (p: string) => p.startsWith("/wardrobe"),
        },
        {
          href: "/poses",
          label: "Kho Dáng Pose",
          icon: PersonStanding,
          match: (p: string) => p.startsWith("/poses"),
        },
        {
          href: "/bgm",
          label: "Thư viện Nhạc BGM",
          icon: Music2,
          match: (p: string) => p.startsWith("/bgm"),
        },
        {
          href: "/library",
          label: "Thư viện nội dung",
          icon: FolderCheck,
          match: (p: string) => p.startsWith("/library"),
        },
      ],
    },
  ];

  const pageTitle = pathname.startsWith("/koc")
    ? "KOC AI Cố định"
    : pathname.startsWith("/wardrobe")
      ? "Tủ đồ cố định của Xu"
      : pathname.startsWith("/poses")
        ? "Kho Dáng Pose của Xu"
        : pathname.startsWith("/bgm")
      ? "Thư viện Nhạc BGM (R2)"
      : pathname.startsWith("/library")
        ? "Thư viện Xuất bản"
        : pathname.startsWith("/studio")
          ? "Creative & Production Studio"
          : "AI Fashion Affiliate Agent";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#1e183a] via-[#191432] to-[#130f26] text-purple-50">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-500 text-white shadow-lg shadow-violet-500/30">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">
              AI Fashion Studio
            </div>
            <div className="text-[10px] font-medium tracking-wider text-purple-300/70 uppercase">
              Affiliate Video Agent
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-purple-300 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3.5 py-5">
        {navGroups.map((group) => (
          <div key={group.label} className="space-y-1.5">
            <div className="px-3 text-[10px] font-semibold tracking-widest text-purple-300/50 uppercase">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
                    active
                      ? "border border-violet-400/30 bg-white/[0.12] text-white shadow-sm shadow-violet-950/30"
                      : "border border-transparent text-purple-200/75 hover:bg-white/[0.06] hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4",
                        active
                          ? "text-violet-300"
                          : "text-purple-300/60 group-hover:text-purple-200"
                      )}
                    />
                    <span>{item.label}</span>
                  </span>
                  {active && (
                    <ChevronRight className="h-3.5 w-3.5 text-violet-300" />
                  )}
                </Link>
              );
            })}
          </div>
        ))}

        {/* Workflow legend */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
          <div className="text-[10px] font-semibold tracking-widest text-purple-300/70 uppercase">
            Quy trình 5 công đoạn
          </div>
          <ol className="mt-2.5 space-y-1.5 text-[11px] text-purple-200/80">
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span>01 · Product Spec</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              <span>02 · Creative Studio</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
              <span>03 · Image Studio &amp; QA</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
              <span>04 · Video Studio &amp; Voice</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>05 · Social &amp; Export</span>
            </li>
          </ol>
        </div>
      </nav>

      {/* Bottom R2 Storage Guard Widget */}
      <div className="border-t border-white/10 p-4">
        <div className="rounded-2xl border border-violet-400/20 bg-gradient-to-br from-violet-500/15 to-fuchsia-500/10 p-3.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-semibold text-white">
              {usage?.status === "blocked" ? (
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <HardDrive className="h-3.5 w-3.5 text-violet-300" />
              )}
              <span>{usage?.provider === "r2" ? "R2 Free Guard" : "Storage"}</span>
            </span>
            <span className="font-mono text-[10px] text-purple-200">
              {usage ? `${usage.percentOfFreeLimit}%` : "—"}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                usage?.status === "blocked"
                  ? "bg-rose-500"
                  : usage?.status === "warning"
                    ? "bg-amber-400"
                    : "bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-300"
              )}
              style={{
                width: `${Math.min(100, Math.max(3, usage?.percentOfFreeLimit ?? 0))}%`,
              }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-purple-200/75">
            <span>
              {usage ? formatShortBytes(usage.usedBytes) : "0 KB"} / 9 GB khóa
            </span>
            <span>Free 10 GB</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f5f3fb] text-[#18142b]">
      {/* Desktop Fixed Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#130f26]/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Frosted Lavender-White Topbar (Ref Image 1) */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-purple-100/90 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-purple-100 bg-white p-2 text-purple-900 hover:bg-purple-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="inline-flex items-center gap-2 rounded-full border border-purple-200/80 bg-[#f4f0ff] px-3.5 py-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-600 text-white">
                <Sparkles className="h-3 w-3" />
              </span>
              <span className="text-xs font-bold tracking-tight text-[#2e1065]">
                {pageTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Neon + R2 Active
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
