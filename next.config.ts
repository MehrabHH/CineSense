import type { NextConfig } from "next";

import { TMDB_IMAGE_HOSTNAME } from "./src/lib/tmdb/images";

const nextConfig: NextConfig = {
  images: {
    // Posters and backdrops are the only remote images the app loads.
    remotePatterns: [
      {
        protocol: "https",
        hostname: TMDB_IMAGE_HOSTNAME,
        pathname: "/t/p/**",
      },
    ],
  },
};

export default nextConfig;
