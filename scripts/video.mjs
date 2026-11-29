#!/usr/bin/env node
/**
 * Records the sky as it really runs, in real time, and encodes the share video: a looping,
 * faststart H.264 MP4 that link previews (iMessage, Discord, Slack) can play inline.
 *
 *   node scripts/video.mjs [--url 'http://localhost:3417/?hour=18.3&mood=2'] \
 *     [--size 1200x630] [--dpr 2] [--seconds 12] [--fade 2] [--wait 7000] [--crf 23] \
 *     [--out public/og-video.mp4] [--from .context/og-video.webm] [--headed]
 *
 * The page's own canvas is recorded inside Chrome (`captureStream` into a near-lossless VP9
 * MediaRecorder), so the frames are the engine's, at its own pace; a screenshot loop would be far
 * slower than the sky. Recording starts after `--wait`, once the reveal, TAA and exposure have
 * settled. At `--dpr 2` the canvas is rendered at twice the size, though Chrome scales the
 * stream to `--size`. The encoder smooths the film grain away rather than spend bits keeping it
 * (`--crf`, 23 by default: about 1.2 MB for 12 s), and keeps the clouds.
 *
 * The loop is seamless: `--seconds` plus `--fade` are recorded, and the last `--fade` seconds
 * dissolve into the first, so the video ends on the very frame it starts from. ffmpeg comes from
 * Homebrew (`brew install ffmpeg`). The raw recording is kept in `.context/og-video.webm`, out of
 * `public/`; `--from` encodes an earlier one again without recording.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { launchChrome, openPage, parseSize, requireWebGpu, served } from './browser.mjs'

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: `${served}/?hour=18.3&mood=2` },
    size: { type: 'string', default: '1200x630' },
    dpr: { type: 'string', default: '2' },
    seconds: { type: 'string', default: '12' },
    fade: { type: 'string', default: '2' },
    wait: { type: 'string', default: '7000' },
    out: { type: 'string', default: 'public/og-video.mp4' },
    from: { type: 'string' },
    crf: { type: 'string', default: '23' },
    headed: { type: 'boolean', default: false },
  },
})

const seconds = Number(values.seconds)
const fade = Number(values.fade)
const [width, height] = parseSize(values.size)
const raw = values.from ?? '.context/og-video.webm'
const ffmpeg = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find(existsSync)
if (!ffmpeg) throw new Error('No ffmpeg; install it with `brew install ffmpeg`')
mkdirSync(dirname(values.out), { recursive: true })
mkdirSync(dirname(raw), { recursive: true })

/** Runs in the page: records the canvas for `ms` and resolves with the frame rate it kept. */
function record(ms) {
  const canvas = document.querySelector('canvas')
  const recorder = new MediaRecorder(canvas.captureStream(60), {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: 80_000_000,
  })
  const chunks = []
  let frames = 0
  const count = () => {
    frames++
    if (recorder.state === 'recording') requestAnimationFrame(count)
  }
  recorder.ondataavailable = (event) => chunks.push(event.data)
  return new Promise((resolve) => {
    recorder.onstop = () => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
      link.download = 'sky.webm'
      link.click()
      resolve(frames / (ms / 1000))
    }
    recorder.start()
    requestAnimationFrame(count)
    setTimeout(() => recorder.stop(), ms)
  })
}

if (!values.from) await recordSky()

async function recordSky() {
  const browser = await launchChrome({ headed: values.headed })
  try {
    const page = await openPage(browser, values)
    await page.goto(values.url, { waitUntil: 'load' })
    console.log(`WebGPU adapter: ${await requireWebGpu(page)}`)
    await page.waitForTimeout(Number(values.wait))

    const download = page.waitForEvent('download', { timeout: (seconds + fade) * 1000 + 30_000 })
    const fps = await page.evaluate(record, (seconds + fade) * 1000)
    await (await download).saveAs(raw)
    console.log(`Recorded ${raw} at ${fps.toFixed(1)} fps`)
  } finally {
    await browser.close()
  }
}

// The first `seconds + fade` of the recording, the head held back: the body plays from `fade`,
// and its last `fade` seconds dissolve into the head, which ends where the body begins.
const filter = [
  `[0:v]fps=30,scale=${width}:${height}:flags=lanczos,format=yuv420p,split[a][b]`,
  `[a]trim=${fade}:${seconds + fade},setpts=PTS-STARTPTS[body]`,
  `[b]trim=0:${fade},setpts=PTS-STARTPTS[head]`,
  `[body][head]xfade=transition=fade:duration=${fade}:offset=${seconds - fade},format=yuv420p[out]`,
].join(';')

const encoded = spawnSync(
  ffmpeg,
  ['-y', '-v', 'error', '-i', raw, '-filter_complex', filter, '-map', '[out]', '-an',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryslow', '-crf', values.crf,
    '-movflags', '+faststart', values.out],
  { stdio: 'inherit' },
)
if (encoded.status !== 0) throw new Error(`ffmpeg failed (${encoded.status})`)
console.log(`Saved ${values.out}`)
