import type { ScopeAnalysis } from '../../../shared/types'
import type { VisionProvider } from '../core'

/**
 * Offline stub used whenever DEMO_MODE is on, or when AI_PROVIDER is "demo".
 *
 * Returns a realistic bathroom repaint so the whole flow can be built and demonstrated
 * with no API key, no quota burn, and no network. It makes no model call, so its usage
 * is a true zero rather than unknown. It maps onto seeded price book names,
 * so the suggestions become real line items exactly as a live response would.
 */
export function demoProvider(): VisionProvider {
  return {
    name: 'demo',
    model: 'demo',
    async analyzeJob({ priceBookNames }) {
      const known = new Set(priceBookNames)
      const only = (name: string) => (known.has(name) ? name : null)

      const analysis: ScopeAnalysis = {
        surfaces: [
          {
            label: 'Repaint the bathroom walls',
            priceBookName: only('Interior walls'),
            confidence: 'high',
            reason: 'Painted drywall visible on all sides of the room.',
          },
          {
            label: 'Repaint the ceiling',
            priceBookName: only('Ceilings'),
            confidence: 'medium',
            reason: 'Ceiling shares the room but was not clearly shown. Confirm it is included.',
          },
          {
            label: 'Repaint door and casing',
            priceBookName: only('Doors'),
            confidence: 'high',
            reason: 'One painted door with casing is in frame.',
          },
        ],
        conditions: [
          {
            label: 'Patch and sand before coating',
            priceBookName: only('Patch and sand'),
            confidence: 'high',
            reason: 'Nail holes and a small dent visible above the towel bar.',
          },
          {
            label: 'Re-caulk around the tub surround',
            priceBookName: only('Caulking'),
            confidence: 'high',
            reason: 'Existing caulk line is split and discoloured where the wall meets the tub.',
          },
          {
            label: 'Spot prime the water stain',
            priceBookName: only('Priming'),
            confidence: 'medium',
            reason: 'Discolouration near the ceiling will bleed through paint unless sealed.',
          },
          {
            label: 'Mask fixtures and protect floor',
            priceBookName: only('Masking and protection'),
            confidence: 'high',
            reason: 'Vanity, mirror, and tiled floor all need covering in a room this tight.',
          },
        ],
        uncertainties: [
          'The source of the ceiling stain is not visible. If it is an active leak, it needs fixing before painting.',
          'Whether the vanity and trim are included could not be determined from the photos.',
        ],
        demo: true,
      }
      return {
        analysis,
        usage: { inputTokens: 0, outputTokens: 0 },
        calls: 0,
        provider: 'demo',
        model: 'demo',
      }
    },
  }
}
