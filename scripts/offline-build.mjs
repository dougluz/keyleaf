import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const hash = (data) => createHash('sha256').update(data)

// Read the final bytes, including Vite's rewritten HTML, dynamic imports and
// the unbundled public assets. Never include user content or server routes.
export const offlineBuild = {
  name: 'keyleaf-offline',
  apply: 'build',
  async writeBundle({ dir }, bundle) {
    const files = [
      ...Object.keys(bundle).filter((path) => !path.endsWith('.map')),
      'leaf.svg',
      'valley.png',
      'manifest.webmanifest',
      'icon-180.png',
      'icon-192.png',
      'icon-512.png',
      ...(await readdir(join(dir, 'piano')))
        .filter((name) => name.endsWith('.mp3') || name === 'CREDITS.txt')
        .map((name) => 'piano/' + name),
    ]
    const assets = {}
    for (const path of files.sort()) {
      const bytes = await readFile(join(dir, path))
      assets['/' + path] = 'sha256-' + hash(bytes).digest('base64')
    }
    const worker = await readFile(
      new URL('../src/sw.js', import.meta.url),
      'utf8',
    )
    const version = hash(worker).update(JSON.stringify(assets)).digest('hex')
    await writeFile(
      join(dir, 'sw.js'),
      `const version = '${version}'\nconst assets = ${JSON.stringify(assets)}\n${worker}`,
    )
  },
}
