// Run from the repository root via npm run build:windows.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const sharp = require('sharp')
const {version} = require('../package.json')
process.chdir(path.resolve(__dirname,'..'))

// Reuse the site's own SVG. ICO images are PNGs at each display size.
async function makeIcon(html) {
  const match = html.match(/<link rel="icon" href="data:image\/svg\+xml,([^"]+)"/)
  if (!match) throw Error('离线版中缺少应用图标')
  const svg = Buffer.from(decodeURIComponent(match[1]))
  const sizes = [16,24,32,48,64,128,256]
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  const images = []
  let cursor = head.length
  for (const size of sizes) {
    const png = await sharp(svg, {density:576}).resize(size,size).png().toBuffer()
    const i = 6 + 16 * images.length
    head[i] = head[i+1] = size % 256
    head.writeUInt16LE(1, i+4)
    head.writeUInt16LE(32, i+6)
    head.writeUInt32LE(png.length, i+8)
    head.writeUInt32LE(cursor, i+12)
    images.push(png)
    cursor += png.length
  }
  fs.writeFileSync('dist/lijing.ico', Buffer.concat([head,...images]))
}

async function build() {
  if (process.platform !== 'win32') throw Error('请在 Windows 10 或 11 上构建 EXE。')
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('请使用三段数字版本号。')
  const csc = ['Framework64','Framework']
    .map(dir => path.join(process.env.SystemRoot,'Microsoft.NET',dir,'v4.0.30319','csc.exe'))
    .find(p => fs.existsSync(p))
  if (!csc) throw Error('未找到 .NET Framework 4.x 自带的 C# 编译器。')
  await makeIcon(fs.readFileSync('dist/lijing.html','utf8'))
  fs.writeFileSync('dist/version.cs', 'using System.Reflection;\n'
    + '[assembly: AssemblyVersion("' + version + '.0")]\n'
    + '[assembly: AssemblyFileVersion("' + version + '.0")]\n'
    + '[assembly: AssemblyInformationalVersion("' + version + '")]\n')
  const exe = path.join('dist','lijing-windows.exe')
  execFileSync(csc, [
    '/nologo','/target:winexe','/platform:anycpu','/optimize+','/debug-','/codepage:65001',
    '/reference:System.Windows.Forms.dll','/win32icon:' + path.join('dist','lijing.ico'),
    '/resource:' + path.join('dist','lijing.html') + ',lijing.html','/out:' + exe,
    path.join('windows','Lijing.cs'),path.join('dist','version.cs')
  ],{stdio:'inherit',windowsHide:true})
  console.log('Built', exe, version, Math.round(fs.statSync(exe).size / 1024), 'KiB')
}

build().catch(error => { console.error(error.message); process.exitCode = 1 })
