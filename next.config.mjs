/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Clickjacking: the shop app must never be framed by another
          // site. frame-ancestors only (no script-src), so Next.js
          // inline scripts keep working; connect-src documents the
          // Supabase API origin the browser talks to.
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; connect-src 'self' https://*.supabase.co wss://*.supabase.co",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
