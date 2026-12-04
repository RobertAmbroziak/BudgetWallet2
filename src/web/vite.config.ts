import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  // Reads .env files and the process environment (VITE_*). Nothing secret belongs here.
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.VITE_DEV_API_PROXY || "http://localhost:5228";

  return {
    plugins: [
      react(),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["icons/icon-192.png", "icons/icon-512.png"],
        manifest: {
          name: "BudgetWallet",
          short_name: "BudgetWallet",
          description: "Domowy budżet: wydatki, konta i budżety w jednym miejscu.",
          lang: "pl",
          start_url: "/",
          scope: "/",
          display: "standalone",
          orientation: "portrait-primary",
          background_color: "#0b0b0d",
          theme_color: "#0b0b0d",
          icons: [
            { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          ],
        },
        workbox: {
          navigateFallback: "/index.html",
          // API calls and OAuth redirects must never be answered from the app shell cache.
          navigateFallbackDenylist: [/^\/api\//, /^\/signin-/, /^\/mcp/, /^\/oauth\//, /^\/\.well-known\//],
          globPatterns: ["**/*.{js,css,html,png,svg,webp,ico}"],
          runtimeCaching: [],
        },
        devOptions: { enabled: false },
      }),
    ],
    server: {
      port: 5173,
      proxy: {
        // Same-origin in development, so the httpOnly refresh cookie behaves like in production.
        // changeOrigin: the API must see its own host (localhost:5228) to build the OAuth redirect_uri.
        "/api": { target: apiTarget, changeOrigin: true, secure: false },
      },
    },
    preview: {
      port: 4173,
      proxy: {
        "/api": { target: apiTarget, changeOrigin: false, secure: false },
      },
    },
  };
});
