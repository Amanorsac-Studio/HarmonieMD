/* global process */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // The website needs absolute asset paths so deep links like /join/CODE load.
  // The Electron app loads index.html from file://, which needs relative ones:
  // its build scripts set HMD_RELATIVE_BASE=1.
  base: process.env.HMD_RELATIVE_BASE ? './' : '/',
  plugins: [react()],
})
