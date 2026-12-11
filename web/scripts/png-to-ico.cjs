// Builds electron/icon.ico from the per-size PNGs.
//
// Kept as a Node script rather than a shell pipeline because PowerShell's `>`
// redirection re-encodes the stream as text and corrupts the binary — the
// resulting file starts with a UTF-16 BOM and electron-builder rejects it with
// "image ... has unknown format".
const pngToIco = require('png-to-ico')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const sizes = [16, 24, 32, 48, 64, 128, 256]
const inputs = sizes.map(s => path.join(root, 'electron', `icon-${s}.png`))
const out = path.join(root, 'electron', 'icon.ico')

pngToIco(inputs)
  .then(buf => {
    fs.writeFileSync(out, buf)
    console.log(`  icon.ico written (${buf.length} bytes)`)
  })
  .catch(err => {
    console.error('png-to-ico failed:', err)
    process.exit(1)
  })
