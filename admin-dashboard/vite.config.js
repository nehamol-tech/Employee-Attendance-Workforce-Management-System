import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Bind to all interfaces (0.0.0.0), not just localhost -- needed so the
  // dashboard is reachable via this machine's LAN IP (e.g. from another
  // device on the same network), not only from a browser on this machine.
  server: {
    host: true,
  },
})
