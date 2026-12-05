import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Calls to /api are forwarded to the Node.js backend during development.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // The API (workshops-backend) listens on 5001: macOS keeps port 5000 for AirPlay.
      '/api': 'http://localhost:5001',
    },
  },
});
