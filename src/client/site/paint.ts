/** The wall colours on offer. All are dark enough for white lettering, and none is tape blue. */
export const PAINTS = [
  { name: 'Persimmon', color: '#c83c14' },
  { name: 'Bottle', color: '#14513f' },
  { name: 'Plum', color: '#5f2453' },
  { name: 'Ochre', color: '#9a5b00' },
] as const

const shade = (hex: string, amount: number) => {
  const n = Number.parseInt(hex.slice(1), 16)
  const channel = (shift: number) => Math.max(0, Math.min(255, ((n >> shift) & 255) + amount))
  return `rgb(${channel(16)} ${channel(8)} ${channel(0)}`
}

/**
 * One roller-width of paint, drawn once and then stamped down the wall. The fine vertical
 * streaks are the nap of the sleeve, and the uneven sides are why painters overlap passes.
 */
function strip(width: number, color: string): HTMLCanvasElement {
  const tile = document.createElement('canvas')
  tile.width = width
  tile.height = 256
  const ctx = tile.getContext('2d')!
  ctx.fillStyle = color
  for (let y = 0; y < tile.height; y += 4) {
    const left = Math.random() * 5
    ctx.fillRect(left, y, width - left - Math.random() * 5, 4)
  }
  ctx.globalCompositeOperation = 'source-atop'
  for (let x = 0; x < width; x += 2) {
    ctx.fillStyle = `${shade(color, Math.random() > 0.5 ? 16 : -16)} / ${Math.random() * 0.28})`
    ctx.fillRect(x, 0, 1 + Math.random() * 2, tile.height)
  }
  return tile
}

/** Paint on a canvas, in CSS pixels. */
export class Wall {
  readonly rollerWidth: number
  readonly width: number
  readonly height: number
  private readonly ctx: CanvasRenderingContext2D
  private readonly ratio: number
  private tile: HTMLCanvasElement | null = null
  private tileColor = ''

  constructor(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
  ) {
    this.width = width
    this.height = height
    this.ratio = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * this.ratio)
    canvas.height = Math.round(height * this.ratio)
    this.ctx = canvas.getContext('2d')!
    this.rollerWidth = Math.round(Math.min(230, Math.max(112, width / 5.5)))
  }

  /** Rolls between two heights with the sleeve centred on x. */
  roll(x: number, from: number, to: number, color: string) {
    if (this.tileColor !== color) {
      this.tile = strip(Math.round(this.rollerWidth * this.ratio), color)
      this.tileColor = color
    }
    const tile = this.tile!
    const left = (x - this.rollerWidth / 2) * this.ratio
    const end = Math.max(from, to) * this.ratio
    let y = Math.min(from, to) * this.ratio
    while (y < end) {
      // Lined up with the tile wherever the stroke starts, so passes don't show their seams.
      const offset = Math.floor(((y % tile.height) + tile.height) % tile.height)
      const height = Math.min(tile.height - offset, end - y)
      this.ctx.drawImage(tile, 0, offset, tile.width, height, left, y, tile.width, height + 1)
      y += height
    }
  }

  fill(color: string) {
    const step = this.rollerWidth * 0.86
    for (let x = step / 2; x < this.width + step; x += step) this.roll(x, 0, this.height, color)
  }
}
