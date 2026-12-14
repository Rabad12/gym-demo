import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev-only: lets phones reach `next dev` through an ngrok HTTPS tunnel (camera needs HTTPS).
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok-free.dev", "*.ngrok.app"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
};

export default nextConfig;
