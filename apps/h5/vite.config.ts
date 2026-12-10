import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { browserGatePlugin } from "./build/browser-gate";

export default defineConfig(() => {
  const apiProxyTarget =
    process.env.VITE_API_PROXY_TARGET ?? "http://127.0.0.1:3000";
  return {
    base: "/h5/",
    server: {
      proxy: {
        "/health": apiProxyTarget,
        "/api": apiProxyTarget,
      },
    },
    preview: {
      proxy: {
        "/health": apiProxyTarget,
        "/api": apiProxyTarget,
      },
    },
    plugins: [react(), tailwindcss(), browserGatePlugin()],
    build: { target: ["chrome111", "edge111", "firefox128", "safari16.4"] },
    resolve: { dedupe: ["react", "react-dom"] },
    optimizeDeps: { include: ["react", "react-dom", "react/jsx-runtime"] },
  };
});
