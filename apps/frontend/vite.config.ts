import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

const envDir = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const port = process.env.PORT ?? loadEnv(mode, envDir, "PORT").PORT ?? "3000";
  return {
    envDir,
    plugins: [react(), tailwind()],
    server: { proxy: { "/api": "http://127.0.0.1:" + port } },
  };
});
