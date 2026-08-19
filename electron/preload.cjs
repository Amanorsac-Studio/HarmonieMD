// Preload runs in an isolated context before the web app loads.
// The app is a standard web app that talks to Supabase directly, so it needs
// no privileged bridge today. Expose a tiny, safe surface for future use.
const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('harmonie', {
  isDesktop: true,
  platform: process.platform,
})
