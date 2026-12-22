import { describe, it, expect } from 'vitest'
import { deflateSync } from 'node:zlib'
import { breaksRules, neuronsFor, scoreCase, summarize, DEFAULT_PASS_BAR } from './score.mjs'
import { hasExif, imageSize } from './images.mjs'

const item = (priceBookName, confidence = 'high', label = priceBookName ?? 'x') => ({
  label,
  priceBookName,
  confidence,
  reason: '',
})

const testCase = {
  id: 'c1',
  expect: ['Interior walls', 'Caulking', 'Priming'],
  optional: ['Ceilings'],
}

describe('scoreCase', () => {
  it('counts expected names caught, wrong confident flags and unmapped items', () => {
    const score = scoreCase(testCase, {
      surfaces: [item('Interior walls'), item('Ceilings', 'medium'), item('Doors', 'high')],
      conditions: [item('Caulking', 'low'), item('Wallpaper removal', 'low'), item(null, 'low', 'Mildew')],
    })
    expect(score.caught).toBe(2) // walls, and caulking even at low confidence
    expect(score.missed).toEqual(['Priming'])
    expect(score.flags).toBe(3) // walls, ceilings, doors; low confidence does not count
    expect(score.wrong).toEqual(['Doors']) // ceilings is optional, so not wrong
    expect(score.unmapped).toBe(1)
  })

  it('counts low-confidence names outside expect and optional as extras, once each', () => {
    const score = scoreCase(testCase, {
      surfaces: [item('Doors', 'low'), item('Doors', 'low'), item('Windows', 'high'), item('Windows', 'low')],
      conditions: [item('Ceilings', 'low'), item('Priming', 'low')],
    })
    // Ceilings is optional and Priming expected; Windows is already a (wrong) flag.
    expect(score.lowExtras).toEqual(['Doors'])
  })

  it('counts a name claimed twice as one flag', () => {
    const score = scoreCase(testCase, { surfaces: [item('Doors'), item('Doors')], conditions: [] })
    expect(score.flags).toBe(1)
    expect(score.wrong).toEqual(['Doors'])
  })
})

describe('breaksRules', () => {
  it.each(['About 120 sq ft of wall', 'Needs 2 gallons', 'Roughly $400', '3 hours of prep', '40 linear feet of trim'])(
    'flags "%s"',
    (label) => expect(breaksRules({ label, reason: '' })).toBe(true),
  )
  it.each(['Two coats on the walls', 'One door and casing', 'Second floor window'])('allows "%s"', (label) =>
    expect(breaksRules({ label, reason: '' })).toBe(false),
  )
})

describe('neuronsFor', () => {
  it('prices a scan from the model rates', () => {
    const n = neuronsFor('@cf/meta/llama-4-scout-17b-16e-instruct', { inputTokens: 1_000_000, outputTokens: 0 })
    expect(n).toBe(24_545)
  })
  it('is unknown without token counts or without rates', () => {
    expect(neuronsFor('@cf/meta/llama-4-scout-17b-16e-instruct', { inputTokens: null, outputTokens: 5 })).toBeNull()
    expect(neuronsFor('deepseek-flash', { inputTokens: 1, outputTokens: 1 })).toBeNull()
  })
})

describe('summarize', () => {
  const model = '@cf/meta/llama-4-scout-17b-16e-instruct'
  const good = (caseId, usage = { inputTokens: 2000, outputTokens: 400 }) => ({
    caseId,
    ok: true,
    ms: 3000,
    usage,
    analysis: { surfaces: [item('Interior walls')], conditions: [item('Caulking'), item('Priming')] },
  })
  const cases = [testCase, { ...testCase, id: 'c2' }]

  it('passes a model that clears every bar, with cost figures', () => {
    const s = summarize(model, [good('c1'), good('c2')], cases)
    expect(s.recall).toBe(1)
    expect(s.wrongFlagRate).toBe(0)
    expect(s.passed).toBe(true)
    // 2000 x 24,545 / 1M + 400 x 77,273 / 1M
    expect(s.neuronsPerScan).toBeCloseTo(80, 0)
    expect(s.freeScansPerDay).toBe(125)
  })

  it('fails on errors and reports which bar was missed', () => {
    const s = summarize(model, [good('c1'), { caseId: 'c2', ok: false, error: 'unreadable' }], cases)
    expect(s.errorRate).toBe(0.5)
    expect(s.passed).toBe(false)
    expect(s.failures).toEqual(['errors'])
  })

  it('reports cost as unknown when any scan lacked usage, never as a partial average', () => {
    const s = summarize(model, [good('c1'), good('c2', { inputTokens: null, outputTokens: null })], cases)
    expect(s.neuronsPerScan).toBeNull()
    expect(s.inputTokensPerScan).toBeNull()
  })

  it('fails a model that pads recall by listing everything at low confidence', () => {
    const everything = ['Doors', 'Windows', 'Ceilings', 'Crown molding', 'Exterior paint', 'Sundries', 'Interior walls', 'Caulking', 'Priming']
    const padded = (caseId) => ({
      caseId,
      ok: true,
      ms: 1,
      usage: { inputTokens: 1, outputTokens: 1 },
      analysis: { surfaces: everything.map((n) => item(n, 'low')), conditions: [] },
    })
    const s = summarize(model, [padded('c1'), padded('c2')], cases)
    expect(s.recall).toBe(1)
    expect(s.wrongFlagRate).toBe(0)
    expect(s.failures).toEqual(['low-confidence noise'])
  })

  it('uses the default pass bar unless given one', () => {
    expect(DEFAULT_PASS_BAR.minRecall).toBe(0.7)
    const strict = summarize(model, [good('c1')], cases, { ...DEFAULT_PASS_BAR, maxRuleViolations: 0, minRecall: 1.01 })
    expect(strict.failures).toEqual(['recall'])
  })
})

describe('image headers', () => {
  it('reads PNG dimensions', () => {
    const ihdr = Buffer.alloc(13)
    ihdr.writeUInt32BE(800, 0)
    ihdr.writeUInt32BE(600, 4)
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from([0, 0, 0, 13]),
      Buffer.from('IHDR'),
      ihdr,
      Buffer.alloc(4),
      deflateSync(Buffer.alloc(1)),
    ])
    expect(imageSize(png)).toEqual({ width: 800, height: 600 })
  })

  it('reads JPEG dimensions past an APP0 segment, and spots EXIF', () => {
    const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00])
    const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, 0x08]), Buffer.from('Exif'), Buffer.alloc(2)])
    const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x04, 0x00, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    const plain = Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof])
    const withExif = Buffer.concat([Buffer.from([0xff, 0xd8]), exif, app0, sof])

    expect(imageSize(plain)).toEqual({ width: 1024, height: 720 })
    expect(hasExif(plain)).toBe(false)
    expect(hasExif(withExif)).toBe(true)
  })

  it('returns null for something that is not an image', () => {
    expect(imageSize(Buffer.from('not an image at all'))).toBeNull()
  })
})
