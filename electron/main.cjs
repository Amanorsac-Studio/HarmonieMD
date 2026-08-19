// HarmonieMD — Electron main process
// Wraps the Vite/React web app as a Windows desktop application.
const { app, BrowserWindow, session, shell } = require('electron')
const path = require('path')
const fs = require('fs')

// Pin the app name explicitly (must run before whenReady). Without this,
// Electron's userData path — where the login session and local audio cache
// live — is derived from package.json parsing that can vary between how the
// app is launched (dev vs. this custom asar packaging, no electron-builder).
// A wobbly userData path is the classic cause of "it forgot I was logged in."
app.setName('HarmonieMD')

// When VITE_DEV_SERVER_URL is set (dev), load the running Vite dev server.
// Otherwise load the production build bundled next to this file.
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

let mainWindow = null

function resolveIcon() {
  const icon = path.join(__dirname, 'icon.ico')
  return fs.existsSync(icon) ? icon : undefined
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#08090f',
    title: 'HarmonieMD',
    autoHideMenuBar: true,
    icon: resolveIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (DEV_SERVER_URL) {
    mainWindow.loadURL(DEV_SERVER_URL)
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  // Open external links in the user's real browser instead of a second
  // Electron window. Uses a proper parsed-origin check — `url.startsWith(...)`
  // would also match a phishing host like http://localhost.evil.com.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    let parsed
    try { parsed = new URL(url) } catch { return { action: 'deny' } }
    const isDevServer = DEV_SERVER_URL && parsed.origin === new URL(DEV_SERVER_URL).origin
    if (isDevServer || parsed.protocol === 'file:') return { action: 'allow' }
    if (parsed.protocol === 'https:') shell.openExternal(url)
    return { action: 'deny' }
  })

  // Never let the window itself navigate away from the packaged app (or the
  // dev server while developing) — closes off a class of redirect/phishing
  // tricks even though nothing in the app currently opens untrusted links.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    let parsed
    try { parsed = new URL(url) } catch { event.preventDefault(); return }
    const isDevServer = DEV_SERVER_URL && parsed.origin === new URL(DEV_SERVER_URL).origin
    if (isDevServer || parsed.protocol === 'file:') return
    event.preventDefault()
    if (parsed.protocol === 'https:') shell.openExternal(url)
  })

  mainWindow.on('closed', () => { mainWindow = null })
}

app.whenReady().then(() => {
  // The app records audio (getUserMedia). Electron denies media by default,
  // so explicitly allow microphone/media permission requests.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture')
  })
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    return permission === 'media' || permission === 'audioCapture'
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
