import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Libraries get their own files. They change far less often than KREW's own code, so
 * after a deploy phones keep them cached and only download the screens that changed.
 */
function vendorChunk(id: string) {
  if (!id.includes("node_modules")) return undefined;
  if (/node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) return "react";
  if (/node_modules[\\/]@supabase[\\/]/.test(id)) return "supabase";
  if (/node_modules[\\/](radix-ui|@radix-ui)[\\/]/.test(id)) return "radix";
  if (/node_modules[\\/]lucide-react[\\/]/.test(id)) return "icons";
  return "vendor";
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: {
    rollupOptions: { output: { manualChunks: vendorChunk } },
  },
});
