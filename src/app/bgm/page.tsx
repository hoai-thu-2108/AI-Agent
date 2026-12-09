import { AppShell } from "@/components/AppShell";
import { BgmLibraryClient } from "@/components/BgmLibraryClient";

export const dynamic = "force-dynamic";

export default function BgmPage() {
  return (
    <AppShell>
      <BgmLibraryClient />
    </AppShell>
  );
}

