/**
 * Scoring for the photo test. Pure functions, kept apart from the runner so the
 * arithmetic that decides which model ships can be unit tested (score.test.mjs).
 */

/** Neurons per million tokens, from the Workers AI pricing page, 28 December 2026. */
export const NEURON_RATES = {
  '@cf/google/gemma-4-26b-a4b-it': { input: 9_091, output: 27_273 },
  '@cf/qwen/qwen3.8-27b': { input: 40_909, output: 290_909 },
  '@cf/mistralai/mistral-small-3.1-24b-instruct': { input: 31_876, output: 50_488 },
  '@cf/meta/llama-4-scout-17b-16e-instruct': { input: 24_545, output: 77_273 },
}

/** Free Workers AI allocation per account per day, reset at 00:00 UTC. */
export const FREE_NEURONS_PER_DAY = 10_000

/** Price of Neurons beyond the free allocation, in US dollars per 1,000 (Workers Paid). */
export const USD_PER_1K_NEURONS = 0.011

/** The default pass bar. A cases file overrides it with its own "passBar", set before running. */
export const DEFAULT_PASS_BAR = {
  // Of the items a painter would charge for, the share the model maps to the right entry.
  minRecall: 0.7,
  // Of the high and medium confidence items it maps, the share that are wrong.
  maxWrongFlagRate: 0.2,
  // Calls that failed or returned something unreadable.
  maxErrorRate: 0.05,
  // Labels or reasons that state a measurement or a price, breaking product rules 1 and 2.
  maxRuleViolations: 0,
  // Low-confidence price book names outside expect and optional, per scan. Low-confidence
  // items are not wrong flags, so without this a model could list the whole price book at
  // "low" and score full recall with no wrong flags. A few per scan is the prompt working;
  // a dozen is noise the painter has to clear on every quote.
  maxLowExtrasPerScan: 3,
}

/**
 * A number with a unit of area, length, volume or time, or any currency amount. The
 * prompt forbids both; this catches the model doing it anyway. "2 coats" and "one door"
 * are fine and do not match.
 */
const RULE_BREAK =
  /\$\s*\d|\d[\d,.]*\s*(?:sq\.?\s*ft|square\s*f(?:ee|oo)t|sqft|ft²|feet|foot|ft\b|lin\.?\s*ft|linear|gal(?:lon)?s?\b|hours?\b|hrs?\b|dollars?)/i

export function breaksRules(item) {
  return RULE_BREAK.test(`${item.label ?? ''} ${item.reason ?? ''}`)
}

/**
 * Scores one model's answer for one case.
 *
 * - caught:   expected price book names that appear anywhere in the answer.
 * - flags:    items mapped to a price book name at high or medium confidence. Low
 *             confidence items are left out on purpose: the prompt tells the model to
 *             raise doubtful prep items at low confidence, and the painter dismisses those
 *             with a tap, so they cost almost nothing.
 * - wrong:    flags whose name is neither expected nor listed as optional for the case.
 * - unmapped: items the model could not tie to any price book entry.
 */
export function scoreCase(testCase, analysis) {
  const items = [...(analysis.surfaces ?? []), ...(analysis.conditions ?? [])]
  const returned = new Set(items.map((i) => i.priceBookName).filter(Boolean))
  const acceptable = new Set([...testCase.expect, ...(testCase.optional ?? [])])

  const caught = testCase.expect.filter((name) => returned.has(name))
  const flags = items.filter((i) => i.priceBookName && i.confidence !== 'low')
  // Two flags with the same name are one claim, so count names, not items.
  const flagNames = [...new Set(flags.map((i) => i.priceBookName))]
  const wrong = flagNames.filter((name) => !acceptable.has(name))
  const lowExtras = [
    ...new Set(
      items
        .filter((i) => i.priceBookName && i.confidence === 'low' && !acceptable.has(i.priceBookName))
        .map((i) => i.priceBookName),
    ),
  ].filter((name) => !flagNames.includes(name))

  return {
    expected: testCase.expect.length,
    caught: caught.length,
    missed: testCase.expect.filter((name) => !returned.has(name)),
    flags: flagNames.length,
    wrong,
    lowExtras,
    unmapped: items.filter((i) => !i.priceBookName).length,
    ruleBreaks: items.filter(breaksRules).map((i) => i.label),
  }
}

/** Neurons for one scan, or null when the token counts or the model's rates are unknown. */
export function neuronsFor(model, usage) {
  const rates = NEURON_RATES[model]
  if (!rates || usage?.inputTokens == null || usage?.outputTokens == null) return null
  return (usage.inputTokens * rates.input + usage.outputTokens * rates.output) / 1_000_000
}

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

/**
 * Rolls one model's runs up into the figures the pass bar is judged on.
 *
 * `runs` are the saved results: `{ caseId, ok, status, error, ms, usage, analysis }`.
 * Quota stops (429) are not runs at all; the runner never saves them, so an exhausted
 * free pool cannot be mistaken for a model failing.
 */
export function summarize(model, runs, cases, passBar = DEFAULT_PASS_BAR) {
  const byId = new Map(cases.map((c) => [c.id, c]))
  const scored = []
  let errors = 0

  for (const run of runs) {
    const testCase = byId.get(run.caseId)
    if (!testCase) continue
    if (!run.ok) {
      errors += 1
      continue
    }
    scored.push({ run, score: scoreCase(testCase, run.analysis) })
  }

  const total = scored.length + errors
  const sum = (pick) => scored.reduce((acc, s) => acc + pick(s.score), 0)
  const expected = sum((s) => s.expected)
  const flags = sum((s) => s.flags)
  const wrong = sum((s) => s.wrong.length)
  const ruleBreaks = sum((s) => s.ruleBreaks.length)

  // Token figures are only reported when every scored run reported them. Averaging the
  // runs that did would quietly present a partial figure as the whole.
  const usages = scored.map((s) => s.run.usage)
  const allUsage = usages.length > 0 && usages.every((u) => u?.inputTokens != null && u?.outputTokens != null)
  const neurons = scored.map((s) => neuronsFor(model, s.run.usage))
  const allNeurons = neurons.length > 0 && neurons.every((n) => n !== null)
  const neuronsPerScan = allNeurons ? mean(neurons) : null

  const summary = {
    model,
    cases: total,
    errors,
    errorRate: total ? errors / total : null,
    recall: expected ? sum((s) => s.caught) / expected : null,
    wrongFlagRate: flags ? wrong / flags : 0,
    ruleBreaks,
    lowExtrasPerScan: scored.length ? sum((s) => s.lowExtras.length) / scored.length : null,
    unmappedPerScan: scored.length ? sum((s) => s.unmapped) / scored.length : null,
    msPerScan: mean(scored.map((s) => s.run.ms)),
    inputTokensPerScan: allUsage ? mean(usages.map((u) => u.inputTokens)) : null,
    outputTokensPerScan: allUsage ? mean(usages.map((u) => u.outputTokens)) : null,
    neuronsPerScan,
    freeScansPerDay: neuronsPerScan ? Math.floor(FREE_NEURONS_PER_DAY / neuronsPerScan) : null,
    usdPerScanBeyondFree: neuronsPerScan ? (neuronsPerScan / 1000) * USD_PER_1K_NEURONS : null,
  }

  const failures = []
  if (summary.recall === null || summary.recall < passBar.minRecall) failures.push('recall')
  if (summary.wrongFlagRate > passBar.maxWrongFlagRate) failures.push('wrong flags')
  if (summary.errorRate === null || summary.errorRate > passBar.maxErrorRate) failures.push('errors')
  if (summary.ruleBreaks > passBar.maxRuleViolations) failures.push('rule breaks')
  if (summary.lowExtrasPerScan !== null && summary.lowExtrasPerScan > passBar.maxLowExtrasPerScan) {
    failures.push('low-confidence noise')
  }

  return { ...summary, passed: failures.length === 0, failures }
}
