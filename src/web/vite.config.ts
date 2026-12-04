import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const LEGAL_PAGES = ["privacy.html", "terms.html", "data-deletion.html"];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

/**
 * Fills {{PUBLIC_OPERATOR_NAME}} and {{PUBLIC_CONTACT_EMAIL}} in the static legal pages (public/*.html) after the build,
 * from VITE_OPERATOR_NAME and VITE_CONTACT_EMAIL. In CI a missing value fails the build; locally it only warns.
 */
function legalPlaceholders(env: Record<string, string>): Plugin {
  let outDir = "dist";
  return {
    name: "budgetwallet-legal-placeholders",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const operator = env.VITE_OPERATOR_NAME?.trim() ?? "";
      const email = env.VITE_CONTACT_EMAIL?.trim() ?? "";
      if (!operator || !email) {
        const message = "VITE_OPERATOR_NAME and VITE_CONTACT_EMAIL must be set to publish the legal pages.";
        if (process.env.CI === "true") throw new Error(message);
        this.warn(`${message} The pages keep their placeholders in this local build.`);
        return;
      }
      for (const page of LEGAL_PAGES) {
        const file = resolve(outDir, page);
        if (!existsSync(file)) continue;
        const html = readFileSync(file, "utf-8")
          .replaceAll("{{PUBLIC_OPERATOR_NAME}}", escapeHtml(operator))
          .replaceAll("{{PUBLIC_CONTACT_EMAIL}}", escapeHtml(email));
        writeFileSync(file, html);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  // Reads .env files and the process environment (VITE_*). Nothing secret belongs here.
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.VITE_DEV_API_PROXY || "http://localhost:5228";

  return {
    plugins: [
      react(),
      legalPlaceholders(env),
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
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/signin-/,
            /^\/mcp/,
            /^\/oauth\//,
            /^\/\.well-known\//,
            // Static legal pages are real files, not routes of the SPA.
            /^\/(privacy|terms|data-deletion)\.html/,
          ],
          globPatterns: ["**/*.{js,css,html,png,svg,webp,ico}"],
          // Legal pages get their operator details after the bundle is written, so they are not precached.
          globIgnores: ["privacy.html", "terms.html", "data-deletion.html", "legal.js", "legal.css"],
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
