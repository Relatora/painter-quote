#!/usr/bin/env node
/**
 * The photo test: runs real job photos through one or more vision models and scores
 * each against what a painter would actually charge for. See eval/README.md.
 *
 *   node eval/photo-test.mjs [options]
 *
 *   --cases <file>     cases file (default eval/cases.json)
 *   --models <a,b>     model ids to compare (default: the server's AI_MODEL)
 *   --provider <name>  provider for every model (default: the server's AI_PROVIDER)
 *   --url <origin>     dev server (default http://localhost:5173)
 *   --limit <n>        run at most n cases per model, e.g. 3 for a first look at cost
 *   --yes              keep going when the projected Neurons exceed today's free pool
 *   --report           score what is saved, with no model calls
 *
 * Needs `npm run dev` running with ALLOW_DEV_ROUTES=1 in .dev.vars, and for Workers AI,
 * AI_REMOTE=1 after `npx wrangler login`. Node 20 or later; no dependencies.
 *
 * Results are saved after every case in eval/results/, so a run stopped by the daily
 * quota picks up where it left off when started again after 00:00 UTC.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { hasExif, imageSize } from './images.mjs'
import { DEFAULT_PASS_BAR, FREE_NEURONS_PER_DAY, neuronsFor, summarize } from './score.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const RESULTS_DIR = join(HERE, 'results')

/** Must match the app: PHOTO_MAX_EDGE, PHOTO_MAX_BYTES and MAX_PHOTOS_ANALYSED. */
const MAX_EDGE = 1024
const MAX_BYTES = 4 * 1024 * 1024
const MAX_PHOTOS = 6
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }

const { values: args } = parseArgs({
  options: {
    cases: { type: 'string', default: join(HERE, 'cases.json') },
    models: { type: 'string' },
    provider: { type: 'string' },
    url: { type: 'string', default: 'http://localhost:5173' },
    limit: { type: 'string' },
    yes: { type: 'boolean', default: false },
    report: { type: 'boolean', default: false },
  },
})

main().catch((e) => {
  console.error(`\n${e.message}`)
  process.exit(1)
})

async function main() {
  const { cases, passBar, priceBookNames, casesDir } = await loadCases(args.cases)
  await checkPhotos(cases, casesDir)

  const models = args.models ? args.models.split(',').map((m) => m.trim()).filter(Boolean) : [null]
  const limit = args.limit ? Number(args.limit) : Infinity
  await mkdir(RESULTS_DIR, { recursive: true })

  const summaries = []
  for (const requested of models) {
    const label = requested ?? '(server AI_MODEL)'
    const file = join(RESULTS_DIR, `${slug(requested ?? 'default')}.json`)
    const saved = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : { model: requested, probe: null, runs: [] }
    const save = () => writeFile(file, JSON.stringify(saved, null, 2))

    if (!args.report) {
      console.log(`\n== ${label}`)
      const ctx = { requested, priceBookNames, casesDir }

      // A failed probe is retried on the next run: it may have been a passing outage.
      if (!saved.probe?.oneImage) {
        saved.probe = await probe(ctx, cases)
        await save()
      }
      if (!saved.probe.oneImage) {
        console.log(`  probe failed, skipping: ${saved.probe.error}`)
      } else {
        ctx.maxImagesPerCall = saved.probe.multiImage ? undefined : '1'
        // Failed runs are retried: a timeout or a passing outage should not count against
        // the model for good. A failure that is really the model's fails again.
        saved.runs = saved.runs.filter((r) => r.ok)
        const done = new Set(saved.runs.map((r) => r.caseId))
        const todo = cases.filter((c) => !done.has(c.id)).slice(0, Math.max(0, limit - done.size))

        for (const testCase of todo) {
          const result = await call(ctx, testCase, testCase.photos)
          if (result.quota) {
            await save()
            throw new Error(
              `The AI reported a quota or rate limit: ${result.detail}\n` +
                'Nothing was scored for that case. If this is the daily Workers AI quota, run the ' +
                'same command again after 00:00 UTC to continue where it stopped.',
            )
          }
          stopOnConfigError(result)

          saved.model = result.model ?? saved.model
          saved.runs.push({ caseId: testCase.id, ...result })
          await save()
          printRun(testCase, result)

          if (saved.runs.length === 2 && !args.yes) projectQuota(saved, cases.length, models.length)
        }
      }
    }

    if (saved.runs.length > 0) summaries.push(summarize(saved.model ?? label, saved.runs, cases, passBar))
  }

  const report = renderReport(summaries, passBar)
  console.log(`\n${report}`)
  await writeFile(join(RESULTS_DIR, 'report.md'), report)
  console.log(`Saved to ${join(RESULTS_DIR, 'report.md')}`)
}

/**
 * Whether the model really reads images, and how many per call.
 *
 * A call that succeeds proves little: a model that accepts the message format but
 * silently ignores image parts would answer from the description alone and be scored as
 * if it had looked. So the probe sends the same request with no image, then one, and
 * requires the input token count to rise. Then two images, for the batching setting.
 */
async function probe(ctx, cases) {
  const photos = cases.flatMap((c) => c.photos)
  const checked = async (paths) => {
    const r = await call(ctx, cases[0], paths)
    if (r.quota) throw new Error(`Quota or rate limit during the probe: ${r.detail}`)
    stopOnConfigError(r)
    return r
  }

  const none = await checked([])
  const one = await checked(photos.slice(0, 1))
  if (!one.ok) return { oneImage: false, multiImage: false, error: `${one.error} ${one.detail ?? ''}`.trim() }

  const before = none.ok ? none.usage.inputTokens : null
  const after = one.usage.inputTokens
  let imageSeen = 'unverified'
  if (before != null && after != null) {
    // A 1024px image is hundreds of tokens on any current model; a few dozen is noise.
    if (after - before < 50) {
      return {
        oneImage: false,
        multiImage: false,
        error: `the image added ${after - before} input tokens (${before} without, ${after} with), so the model is not reading it`,
      }
    }
    imageSeen = `yes, about ${after - before} tokens per image`
  } else {
    console.log('  probe: token counts not reported, so image input is UNVERIFIED for this model')
  }

  if (photos.length < 2) return { oneImage: true, multiImage: false, imageSeen, note: 'only one photo to probe with' }
  const two = await checked(photos.slice(0, 2))
  console.log(`  probe: image read: ${imageSeen}; two images ${two.ok ? 'ok' : 'failed, will send one per call'}`)
  return { oneImage: true, multiImage: two.ok, imageSeen, error: two.ok ? undefined : two.detail ?? two.error }
}

/** Configuration and credential failures stop the run: no model is at fault, and every case would fail. */
function stopOnConfigError(result) {
  if (result.status === 503) throw new Error(`Server not configured: ${result.detail ?? result.error}`)
  if (result.status === 401 || result.status === 403) {
    throw new Error(`The provider rejected the credentials: ${result.detail ?? result.error}`)
  }
}

async function call(ctx, testCase, photoPaths) {
  const form = new FormData()
  form.set('description', testCase.description ?? '')
  if (ctx.priceBookNames) form.set('priceBookNames', JSON.stringify(ctx.priceBookNames))
  if (ctx.requested) form.set('model', ctx.requested)
  if (args.provider) form.set('provider', args.provider)
  if (ctx.maxImagesPerCall) form.set('maxImagesPerCall', ctx.maxImagesPerCall)
  for (const path of photoPaths) {
    const full = resolve(ctx.casesDir, path)
    form.append('photos', new Blob([await readFile(full)], { type: TYPES[extname(full).toLowerCase()] }), basename(full))
  }

  let res
  try {
    res = await fetch(`${args.url}/api/dev/scope`, { method: 'POST', body: form })
  } catch (e) {
    throw new Error(`Could not reach ${args.url}. Is \`npm run dev\` running? (${e.message})`)
  }
  if (res.status === 404) throw new Error('The photo test route is off. Put ALLOW_DEV_ROUTES=1 in .dev.vars and restart dev.')

  const body = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
  if (res.status === 429 || body.status === 429) return { quota: true, detail: body.detail ?? body.error ?? 'HTTP 429' }
  // A 4xx from our own route is a problem with the cases file, not with the model.
  if (res.status === 400 || res.status === 413) throw new Error(`Rejected ${testCase.id}: ${body.error}`)

  return {
    ok: Boolean(body.ok),
    status: body.status ?? res.status,
    error: body.error,
    detail: body.detail,
    ms: body.ms,
    model: body.model,
    jsonMode: body.jsonMode,
    calls: body.calls,
    usage: body.usage ?? { inputTokens: null, outputTokens: null },
    analysis: body.analysis,
  }
}

/**
 * After two scans, projects the whole run's Neurons against today's free pool and stops
 * if it would not fit, rather than discovering that halfway through a model.
 */
function projectQuota(saved, caseCount, modelCount) {
  const per = saved.runs.map((r) => neuronsFor(saved.model, r.usage))
  if (per.some((n) => n === null)) {
    console.log('  (Neuron cost unknown for this model; watch the Workers AI dashboard instead.)')
    return
  }
  const avg = per.reduce((a, b) => a + b, 0) / per.length
  const projected = Math.round(avg * caseCount * modelCount)
  console.log(`  about ${Math.round(avg)} Neurons per scan; the whole run needs about ${projected} of ${FREE_NEURONS_PER_DAY} free today`)
  if (projected > FREE_NEURONS_PER_DAY) {
    throw new Error(
      `The full run would use about ${projected} Neurons, more than the ${FREE_NEURONS_PER_DAY} free per day. ` +
        'Use --limit, fewer --models, or --yes to run until the quota stops it and resume tomorrow.',
    )
  }
}

async function loadCases(path) {
  if (!existsSync(path)) {
    throw new Error(`No cases file at ${path}. Copy eval/cases.example.json to eval/cases.json and fill it in.`)
  }
  const file = JSON.parse(await readFile(path, 'utf8'))
  const cases = file.cases ?? []
  if (cases.length === 0) throw new Error('The cases file has no cases.')

  const ids = new Set()
  for (const c of cases) {
    if (!c.id || ids.has(c.id)) throw new Error(`Every case needs a unique id (problem at "${c.id}").`)
    ids.add(c.id)
    if (!Array.isArray(c.photos) || c.photos.length === 0) throw new Error(`${c.id}: needs at least one photo.`)
    if (c.photos.length > MAX_PHOTOS) throw new Error(`${c.id}: at most ${MAX_PHOTOS} photos, as in the app.`)
    if (!Array.isArray(c.expect) || c.expect.length === 0) throw new Error(`${c.id}: "expect" must list at least one price book name.`)
  }

  const priceBookNames = file.priceBookNames ?? null
  const known = new Set(priceBookNames ?? (await seededNames()))
  if (known.size > 0) {
    for (const c of cases) {
      for (const name of [...c.expect, ...(c.optional ?? [])]) {
        if (!known.has(name)) throw new Error(`${c.id}: "${name}" is not a price book name. Check the spelling.`)
      }
    }
  }

  return { cases, passBar: { ...DEFAULT_PASS_BAR, ...(file.passBar ?? {}) }, priceBookNames, casesDir: dirname(resolve(path)) }
}

/** The seeded price book names, read from the fixture the server seeds from, to catch typos. */
async function seededNames() {
  const source = await readFile(join(HERE, '..', 'src', 'server', 'fixtures', 'seed-price-book.ts'), 'utf8').catch(() => '')
  return [...source.matchAll(/^\s{4}name: '([^']+)'/gm)].map((m) => m[1])
}

/**
 * Refuses photos the app would never send. A model scored on 4000px originals would be
 * judged on detail it never sees in production, and charged for image tokens it never uses.
 */
async function checkPhotos(cases, casesDir) {
  const problems = []
  for (const path of new Set(cases.flatMap((c) => c.photos))) {
    const full = resolve(casesDir, path)
    if (!existsSync(full)) {
      problems.push(`${path}: not found`)
      continue
    }
    const type = TYPES[extname(full).toLowerCase()]
    if (!type) {
      problems.push(`${path}: use .jpg, .png or .webp`)
      continue
    }
    const bytes = await readFile(full)
    if (bytes.length > MAX_BYTES) problems.push(`${path}: larger than 4 MB`)
    const size = imageSize(bytes)
    if (!size) problems.push(`${path}: could not read its dimensions`)
    else if (Math.max(size.width, size.height) > MAX_EDGE) {
      problems.push(`${path}: ${size.width} x ${size.height}, over ${MAX_EDGE}px`)
    }
    // The app strips metadata after baking in the rotation. A photo that still carries
    // EXIF has not been through that step and may reach the model on its side.
    if (type === 'image/jpeg' && hasExif(bytes)) problems.push(`${path}: still has EXIF metadata`)
  }
  if (problems.length > 0) {
    throw new Error(
      `These photos are not prepared the way the app prepares them:\n  ${problems.join('\n  ')}\n` +
        'Run them through http://localhost:5173/eval/resize.html (with `npm run dev` running) and save the results in eval/photos/.',
    )
  }
}

function printRun(testCase, r) {
  if (!r.ok) {
    console.log(`  ${testCase.id}: FAILED ${r.error}${r.detail ? ` (${String(r.detail).slice(0, 160)})` : ''}`)
    return
  }
  const names = [...r.analysis.surfaces, ...r.analysis.conditions].map((i) => i.priceBookName).filter(Boolean)
  const caught = testCase.expect.filter((n) => names.includes(n)).length
  const tokens = r.usage.inputTokens == null ? 'tokens unknown' : `${r.usage.inputTokens} in / ${r.usage.outputTokens} out`
  console.log(`  ${testCase.id}: caught ${caught}/${testCase.expect.length}, ${r.ms} ms, ${tokens}`)
}

const pct = (v) => (v == null ? 'unknown' : `${Math.round(v * 100)}%`)
const num = (v, digits = 0) => (v == null ? 'unknown' : v.toFixed(digits))

function renderReport(summaries, bar) {
  const lines = [
    `# Photo test report`,
    ``,
    `Pass bar: recall at least ${pct(bar.minRecall)}, wrong flags at most ${pct(bar.maxWrongFlagRate)}, ` +
      `errors at most ${pct(bar.maxErrorRate)}, rule breaks at most ${bar.maxRuleViolations}, ` +
      `low-confidence extras at most ${bar.maxLowExtrasPerScan} per scan.`,
    ``,
    `| Model | Cases | Recall | Wrong flags | Errors | Rule breaks | Low-conf. extras/scan | Unmapped/scan | Seconds/scan | Tokens in/out per scan | Neurons/scan | Free scans/day | USD/scan beyond free | Verdict |`,
    `|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`,
  ]
  for (const s of summaries) {
    lines.push(
      `| ${s.model} | ${s.cases} | ${pct(s.recall)} | ${pct(s.wrongFlagRate)} | ${pct(s.errorRate)} | ${s.ruleBreaks} | ` +
        `${num(s.lowExtrasPerScan, 1)} | ` +
        `${num(s.unmappedPerScan, 1)} | ${s.msPerScan == null ? 'unknown' : (s.msPerScan / 1000).toFixed(1)} | ` +
        `${num(s.inputTokensPerScan)} / ${num(s.outputTokensPerScan)} | ${num(s.neuronsPerScan)} | ${s.freeScansPerDay ?? 'unknown'} | ` +
        `${s.usdPerScanBeyondFree == null ? 'unknown' : `$${s.usdPerScanBeyondFree.toFixed(4)}`} | ` +
        `${s.passed ? 'PASS' : `fail: ${s.failures.join(', ')}`} |`,
    )
  }
  lines.push('', 'Neuron figures use the rates in eval/score.mjs; "unknown" means the provider did not report tokens or the model has no rate there.', '')
  return lines.join('\n')
}

function slug(text) {
  return text.replace(/^@cf\//, '').replace(/[^a-z0-9.-]+/gi, '_')
}
