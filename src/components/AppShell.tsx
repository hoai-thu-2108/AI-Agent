"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  UserCheck,
  LayoutDashboard,
  FolderCheck,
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
          href: "/library",
          label: "Thư viện nội dung",
          icon: FolderCheck,
          match: (p: string) => p.startsWith("/library"),
        },
      ],
    },
  ];

  const pageTitle = pathname.startsWith("/koc")
    ? "Quản lý KOC AI Cố định"
    : pathname.startsWith("/library")
      ? "Thư viện Xuất bản"
      : pathname.startsWith("/studio")
        ? "Production Studio · 4 Agents"
        : "Dashboard & Chiến dịch Sản phẩm";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#111114] text-zinc-100">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 via-fuchsia-600 to-violet-600 text-white shadow-md shadow-rose-500/20">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">
              AI Fashion Studio
            </div>
            <div className="text-[10px] font-medium tracking-wider text-zinc-400 uppercase">
              Creative Affiliate Engine
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3.5 py-5">
        {navGroups.map((group) => (
          <div key={group.label} className="space-y-1.5">
            <div className="px-3 text-[10px] font-semibold tracking-widest text-zinc-500 uppercase">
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
                    "group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                    active
                      ? "border border-rose-400/25 bg-gradient-to-r from-rose-500/20 via-fuchsia-500/15 to-violet-500/15 text-white shadow-xs"
                      : "border border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4",
                        active
                          ? "text-rose-400"
                          : "text-zinc-500 group-hover:text-zinc-300"
                      )}
                    />
                    <span>{item.label}</span>
                  </span>
                  {active && (
                    <ChevronRight className="h-3.5 w-3.5 text-rose-300/80" />
                  )}
                </Link>
              );
            })}
          </div>
        ))}

        {/* Workflow legend */}
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="text-[10px] font-semibold tracking-widest text-zinc-400 uppercase">
            Pipeline 5 công đoạn
          </div>
          <ol className="mt-2.5 space-y-1.5 text-[11px] text-zinc-400">
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span>01 · Product Spec</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
              <span>02 · Creative Studio</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
              <span>03 · Image Studio &amp; QA</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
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
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
              {usage?.status === "blocked" ? (
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <HardDrive className="h-3.5 w-3.5 text-violet-400" />
              )}
              <span>{usage?.provider === "r2" ? "R2 Free Guard" : "Storage"}</span>
            </span>
            <span className="font-mono text-[10px] text-zinc-400">
              {usage ? `${usage.percentOfFreeLimit}%` : "—"}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                usage?.status === "blocked"
                  ? "bg-rose-500"
                  : usage?.status === "warning"
                    ? "bg-amber-400"
                    : "bg-gradient-to-r from-rose-400 to-violet-400"
              )}
              style={{
                width: `${Math.min(100, Math.max(3, usage?.percentOfFreeLimit ?? 0))}%`,
              }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-400">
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
    <div className="flex min-h-screen bg-[#f8f7f4] text-[#141418]">
      {/* Desktop Fixed Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Frosted Studio Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-stone-200/80 bg-[#f8f7f4]/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-stone-200 bg-white p-2 text-zinc-700 hover:bg-stone-100 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <div className="text-sm font-bold tracking-tight text-zinc-900">
                {pageTitle}
              </div>
              <div className="hidden text-[11px] text-stone-500 sm:block">
                Hệ thống sản xuất video thời trang AI bán tự động · Kiểm soát chất lượng sản phẩm
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Neon + R2 Ready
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

