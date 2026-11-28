import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";

const API_TARGET = "http://127.0.0.1:8787";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Dev-mode replacement for the site identity tokens in index.html. */
function bootJson(): string {
  return JSON.stringify({
    siteTitle: DEFAULT_SITE_SETTINGS.siteTitle,
    brandLatin: DEFAULT_SITE_SETTINGS.brandLatin,
    brandSubtitle: DEFAULT_SITE_SETTINGS.brandSubtitle,
    introSubtitle: DEFAULT_SITE_SETTINGS.introSubtitle,
    introKicker: DEFAULT_SITE_SETTINGS.introKicker,
  })
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
}

function siteTokensPlugin() {
  return {
    name: "malsa-site-tokens",
    transformIndexHtml(html: string, context?: { server?: unknown }) {
      // Keep the tokens in the production build: the API injects the current
      // admin-editable site identity per request. Only Vite dev needs defaults.
      if (!context?.server) return html;
      return html
        .replaceAll("__SITE_TITLE__", escapeHtml(DEFAULT_SITE_SETTINGS.siteTitle))
        .replaceAll("__SITE_DESCRIPTION__", escapeHtml(DEFAULT_SITE_SETTINGS.siteDescription))
        .replaceAll("__SITE_BRAND__", escapeHtml(DEFAULT_SITE_SETTINGS.brandLatin))
        .replaceAll("__SITE_BOOT_JSON__", bootJson());
    },
  };
}

export default defineConfig({
  plugins: [react(), siteTokensPlugin()],
  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: false },
      "/uploads": { target: API_TARGET, changeOrigin: false },
      "/rss.xml": { target: API_TARGET, changeOrigin: false },
      "/sitemap.xml": { target: API_TARGET, changeOrigin: false },
      "/robots.txt": { target: API_TARGET, changeOrigin: false },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1400,
  },
});
