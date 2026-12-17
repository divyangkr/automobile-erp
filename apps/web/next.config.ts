import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Simple security headers for every page (no extra packages).
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  // Only for `npm run share`: one public address serves the pages and passes /api on to the API.
  async rewrites() {
    const target = process.env.API_PROXY_TARGET;
    return target ? [{ source: '/api/:path*', destination: `${target}/api/:path*` }] : [];
  },
  // The browser tests (e2e/) build into their own folder so they never overwrite the normal build.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Keep the dev-mode indicator clear of the sidebar's collapse button.
  devIndicators: { position: 'bottom-right' },
  // The monorepo root, so Next resolves workspace packages from the single root lockfile.
  turbopack: {
    root: path.join(__dirname, '..', '..'),
  },
};

export default nextConfig;
