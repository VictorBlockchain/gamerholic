import type { NextConfig } from "next";

/**
 * Static export for Internet Computer asset canister (`gh_assets`).
 * Set NEXT_EXPORT=1 (or always for this project) to emit `out/`.
 */
const isExport =
  process.env.NEXT_EXPORT === "1" ||
  process.env.NEXT_EXPORT === "true" ||
  process.env.DFX_NETWORK === "ic";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(isExport
    ? {
        output: "export" as const,
        images: { unoptimized: true },
        trailingSlash: true,
        // The deploy path runs `npx tsc --noEmit` first. Next's embedded
        // checker and ESLint can stall on this large static export.
        eslint: { ignoreDuringBuilds: true },
        typescript: { ignoreBuildErrors: true },
        webpack: (config: { cache?: unknown }, { dev }: { dev: boolean }) => {
          // Large cache serializations can stall the export; production
          // builds are rare and deterministic without it.
          if (!dev) config.cache = false;
          return config;
        },
      }
    : {}),
};

export default nextConfig;
