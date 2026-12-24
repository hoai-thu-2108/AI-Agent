import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/producer/dance-plan": ["./docs/refs/dance-references/**/*.json"],
    "/api/products/[id]/brief/compile-image-prompts": [
      "./docs/refs/dance-references/**/*.json",
    ],
    "/api/producer/vision-video-prompt": [
      "./docs/refs/dance-references/**/*.json",
    ],
    "/api/producer/angle": ["./docs/refs/dance-references/**/*.json"],
    "/api/producer/dance-preview": ["./docs/refs/phase2b-review/*.jpg"],
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.r2.dev",
      },
      {
        protocol: "https",
        hostname: "**.public.blob.vercel-storage.com",
      },
      {
        protocol: "https",
        hostname: "**.blob.vercel-storage.com",
      },
    ],
  },
};

export default nextConfig;
