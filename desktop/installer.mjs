import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const { ISCC, LOCALAPPDATA, ProgramFiles } = process.env
const paths = [
  ISCC,
  LOCALAPPDATA && join(LOCALAPPDATA, 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  ...[process.env['ProgramFiles(x86)'], ProgramFiles]
    .filter(Boolean)
    .map((root) => join(root, 'Inno Setup 6', 'ISCC.exe')),
]
const compiler = paths.find((path) => path && existsSync(path)) || 'ISCC.exe'
execFileSync(compiler, ['/Q', '/DAppVersion=' + version, 'desktop/Prompi.iss'], {
  stdio: 'inherit',
  windowsHide: true,
})
console.log('Created dist/Prompi-' + version + '-Windows-x64-Setup.exe')
