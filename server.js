import express from 'express'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, writeFile, rm, readdir } from 'node:fs/promises'
import { availableParallelism, tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { musicXML } from './src/archive.js'

const app = express()
const port = Number(process.env.PORT || 5173)
// Parallelize independent systems on a page. Keep page order and cross-page
// rhythm processing with Audiveris, including for multi-movement books.
const parallelSystems =
  availableParallelism() > 1 && process.env.KEYLEAF_OMR_PARALLEL !== '0'
const recognitionFlags = parallelSystems
  ? [
      '-constant',
      'org.audiveris.omr.ui.action.AdvancedTopics.processSystemsInParallel=true',
    ]
  : []
let busy = false

app.post(
  '/api/read',
  express.raw({ type: 'application/pdf', limit: '50mb' }),
  async (req, res) => {
    if (
      req.get('Origin') &&
      new URL(req.get('Origin')).host !== req.get('Host')
    )
      return res.sendStatus(403)
    if (!req.body?.subarray(0, 1024).includes('%PDF-'))
      return res.status(400).send('Please select a PDF file.')
    if (busy)
      return res
        .status(409)
        .send('Another score is being read. Try again in a moment.')
    busy = true
    let dir
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    try {
      dir = await mkdtemp(join(tmpdir(), 'keyleaf-'))
      const file = join(dir, 'sheet.pdf')
      await writeFile(file, req.body)
      await promisify(execFile)(
        process.env.AUDIVERIS_BIN ||
          resolve('.local/opt/audiveris/bin/Audiveris'),
        ['-batch', ...recognitionFlags, '-export', '-output', dir, '--', file],
        {
          cwd: dir,
          timeout: 15 * 60_000,
          maxBuffer: 16 * 1024 * 1024,
          signal: controller.signal,
          env: {
            ...process.env,
            TESSDATA_PREFIX:
              process.env.TESSDATA_PREFIX || resolve('.local/tessdata'),
          },
        },
      )
      const files = (await readdir(dir, { recursive: true }))
        .filter((f) => f.endsWith('.mxl'))
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      if (!files.length) throw new Error('No music')
      res.json(
        await Promise.all(
          files.map(async (f) => musicXML(await readFile(join(dir, f)))),
        ),
      )
    } catch (error) {
      if (error.code === 'ENOENT')
        res
          .status(503)
          .send(
            'PDF recognition is unavailable. Run npm run setup:omr on the server or attach MusicXML.',
          )
      else
        res
          .status(422)
          .send(
            'Could not read the notes. Try a clearer score or attach MusicXML.',
          )
    } finally {
      busy = false
      if (dir) await rm(dir, { recursive: true, force: true })
    }
  },
)
app.use((error, req, res, next) =>
  res
    .status(error.status || 500)
    .send(
      error.status === 413
        ? 'PDFs up to 50 MB are supported.'
        : 'Unable to read this file.',
    ),
)
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: { middlewareMode: true, watch: { ignored: ['**/.local/**'] } },
  })
  // Match express.static's directory redirect before Vite's HTML fallback.
  app.get(/^\/practice$/, (req, res) =>
    res.redirect(req.originalUrl.replace('/practice', '/practice/')),
  )
  app.use(vite.middlewares)
} else app.use(express.static('dist'))
app.listen(port, '127.0.0.1', () =>
  console.log('Keyleaf ready at http://localhost:' + port),
)
