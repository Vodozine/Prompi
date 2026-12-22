import { packager } from '@electron/packager'
import { access } from 'node:fs/promises'
import { join } from 'node:path'

const target = process.argv[2]
if (process.platform !== target || !['win32', 'darwin'].includes(target)) {
  throw Error('Package on the target operating system.')
}
await access('ui/assets/icons.svg')
await access('ui/assets/qrcode.mjs')
await access('node_modules/jose/dist/webapi/index.js')
await access('ui/assets/logo.svg')
await access('ui/assets/wordmark.svg')
await access('ui/assets/icon.png')
await access('ui/assets/inter.woff2')
await access('ui/assets/pdf/pdf.min.mjs')
await access('ui/assets/pdf/pdf.worker.min.mjs')
const outputs = await packager({
  dir: '.',
  out: 'dist',
  name: 'Prompi',
  appBundleId: 'io.github.vodozine.prompi',
  platform: target,
  icon: target === 'win32' ? 'desktop/Prompi.ico' : 'desktop/Prompi.icns',
  arch: target === 'darwin' ? ['arm64', 'x64'] : 'x64',
  overwrite: true,
  asar: true,
  prune: false,
  ignore: (path) =>
    !!path &&
    path !== '/' &&
    !/^\/node_modules(?:\/jose(?:\/(?:dist(?:\/webapi(?:\/.*)?)?|package\.json|LICENSE\.md))?)?$/.test(
      path,
    ) &&
    !/^\/(ui(\/|$)|desktop(\/(main|preload|output|output-preload|updates|remote|accounts|assistant|media)\.cjs|)$|package\.json$|LICENSE$)/.test(
      path,
    ),
})
for (const out of outputs) {
  const mac = target === 'darwin'
  await access(join(out, mac ? 'Prompi.app/Contents/MacOS/Prompi' : 'Prompi.exe'))
  await access(join(out, mac ? 'Prompi.app/Contents/Resources/app.asar' : 'resources/app.asar'))
  console.log('Packaged', out)
}
