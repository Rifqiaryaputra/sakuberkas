import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Static export: no server features are required. Output goes to `out/`.
  output: 'export',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
