import { defineConfig } from 'vite'
import { demo } from './src/moonlight.js'
import { offlineBuild } from './scripts/offline-build.mjs'

export default defineConfig({
  build: {
    rolldownOptions: {
      input: ['index.html', 'practice/index.html'],
    },
  },
  plugins: [
    offlineBuild,
    {
      // Engrave the built-in study once so the home page doesn't download
      // the entire Verovio engine just to play a single known piece.
      name: 'keyleaf-demo',
      resolveId(id) {
        if (id === 'virtual:study') return '\0virtual:study'
      },
      async load(id) {
        if (id !== '\0virtual:study') return
        const { renderScore } = await import('./src/notation.js')
        const score = await renderScore(demo.xml)
        return (
          'export default ' +
          JSON.stringify({
            ...score,
            title: demo.title,
            composer: demo.composer,
          })
        )
      },
    },
  ],
})
