import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // Relative base so built assets load correctly when Electron serves
  // index.html from the local filesystem (file://) in the packaged app.
  base: './',
  plugins: [react()],
})
