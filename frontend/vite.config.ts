import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Port 5173 is in the backend's default CORS allow-list.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: { manualChunks: { recharts: ["recharts"], react: ["react", "react-dom", "react-router-dom"] } },
    },
  },
});
