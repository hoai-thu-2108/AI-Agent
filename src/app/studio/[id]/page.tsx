import { StudioClient } from "@/components/StudioClient";

export default async function StudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { id } = await params;
  const resolvedSearch = await searchParams;
  const rawFrom = Array.isArray(resolvedSearch.from)
    ? resolvedSearch.from[0]
    : resolvedSearch.from;
  const navSource: "dashboard" | "library" =
    rawFrom === "library" ? "library" : "dashboard";

  const numericId = Number(id);
  return (
    <StudioClient
      key={numericId}
      productId={numericId}
      navSource={navSource}
    />
  );
}

