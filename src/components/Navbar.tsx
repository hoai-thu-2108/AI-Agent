"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles, UserCheck, LayoutGrid } from "lucide-react";
import { cn } from "@/lib/utils";

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-zinc-900">
              Fashion AI Studio
            </div>
            <div className="text-[11px] text-zinc-500">
              Phase 1 · KOC Lock & Veo 3 Pipeline
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5">
          <Link
            href="/"
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              pathname === "/"
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            )}
          >
            <LayoutGrid className="h-4 w-4" />
            <span>Sản phẩm & Studio</span>
          </Link>
          <Link
            href="/koc"
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              pathname === "/koc"
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            )}
          >
            <UserCheck className="h-4 w-4" />
            <span>KOC Cố định</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}

