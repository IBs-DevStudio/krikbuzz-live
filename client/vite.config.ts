import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),

    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",

      includeAssets: [
        "cricket-logo.webp",
        "Stadium-3.png",
        "stadium2.webp",
        "stadium2-mobile.webp",
        "Cricket.webp",
        "Cricket-mobile.webp",
        "hero-right-bg.webp",
        "hero-right-bg-mobile.webp",
        "match-bg.webp",
        "match-bg-mobile.webp",
      ],

      manifest: {
        name: "Krikbuzz Live",
        short_name: "Krikbuzz",
        description:
          "Live cricket scores, commentary, predictions and AI match insights.",

        theme_color: "#35209A",
        background_color: "#F5F5FB",

        display: "standalone",
        orientation: "any",

        start_url: "/match",
        scope: "/",

        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
      },

      workbox: {
        importScripts: ["/push-sw.js"],
        
        globPatterns: [
          "**/*.{js,css,html,svg,png,jpg,jpeg,webp,woff,woff2}",
        ],

        navigateFallback: "/index.html",

        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/ws/,
        ],

        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,

        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },

      devOptions: {
        enabled: false,
      },
    }),
  ],

  server: {
    port: 5173,
  },
});