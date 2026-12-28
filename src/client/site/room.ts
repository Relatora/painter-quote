import {
  BackSide, BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry,
  DirectionalLight, ExtrudeGeometry, FrontSide, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NeutralToneMapping, Object3D, Path, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, Shape, SphereGeometry, SRGBColorSpace,
  Texture, TubeGeometry, Vector3, WebGLRenderer, type Material,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export interface Room {
  resize(width: number, height: number): void
  /** progress: 0 at the door, 1 when the prep is done and the walls are painted. */
  draw(progress: number, paint: string, leanX: number, leanY: number): void
  dispose(): void
}

// One unit is a foot. The back wall is at z = 0 and the room runs toward the viewer.
const HALF = 5.6
const HEIGHT = 8
const DEPTH = 13
const TUB = { left: -HALF, right: -0.4, front: 2.7, rim: 1.75 }

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const between = (p: number, from: number, to: number) => clamp((p - from) / (to - from))
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/** Repeatable scatter, so the room is the same room on every visit. */
function scatter(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

function drawn(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Where the camera stands and what it looks at, for wide screens and for phones. */
const WIDE = [
  { at: [0.5, 4.5, 11.4], to: [0, 3.9, 0] },
  { at: [-1.5, 3.7, 5.1], to: [-2.7, 1.9, 0] },
  { at: [-0.9, 3.5, 6.6], to: [-1.9, 7.9, 2.3] },
  { at: [2.2, 5.1, 4.1], to: [1.25, 4.95, 0] },
  { at: [-0.5, 4.3, 11.9], to: [0, 3.9, 0] },
] as const
const TALL = [
  { at: [0.2, 4.4, 12.2], to: [-0.6, 3.9, 0] },
  { at: [-2.1, 4, 5.7], to: [-2.7, 2.6, 0] },
  { at: [-1.4, 3, 7], to: [-1.9, 7.9, 2.3] },
  { at: [1.7, 5.1, 4.7], to: [1.2, 4.8, 0] },
  { at: [0.2, 4.4, 12.4], to: [0, 3.9, 0] },
] as const
/** [arrive, leave] for each stop. The camera is moving in the gaps. */
const STOPS = [[0, 0.06], [0.21, 0.35], [0.47, 0.59], [0.7, 0.82], [0.93, 1]] as const
const PEELS = [[0.23, 0.34], [0.48, 0.58], [0.71, 0.81]] as const

/** A strip of tape that bends off the wall around a moving fold. */
class Strip extends Group {
  private readonly sheet: PlaneGeometry
  private readonly skins: MeshStandardMaterial[]
  private readonly length: number
  constructor(length: number, width: number, seed: number) {
    super()
    this.length = length
    this.sheet = new PlaneGeometry(length, width, 90, 1)
    const map = drawn(1024, Math.round((1024 * width) / length), (ctx) => {
      const { width: w, height: h } = ctx.canvas
      const random = scatter(seed)
      ctx.beginPath()
      ctx.moveTo(4, 0)
      ctx.lineTo(w - 4, 0)
      for (let y = 0; y <= h; y += h / 9) ctx.lineTo(w - random() * 14, y)
      ctx.lineTo(4, h)
      for (let y = h; y >= 0; y -= h / 9) ctx.lineTo(random() * 14, y)
      ctx.clip()
      ctx.fillStyle = '#1767c5'
      ctx.fillRect(0, 0, w, h)
      for (let x = 0; x < w; x += 2) {
        ctx.fillStyle = random() > 0.5 ? `rgb(255 255 255 / ${random() * 0.13})` : `rgb(0 20 60 / ${random() * 0.14})`
        ctx.fillRect(x, 0, 1 + random() * 3, h)
      }
    })
    const skin = (side: typeof FrontSide | typeof BackSide, color: string) =>
      new MeshStandardMaterial({ map, color, side, roughness: 0.85, transparent: true, alphaTest: 0.02 })
    this.skins = [skin(FrontSide, '#ffffff'), skin(BackSide, '#ffffff')]
    // The back of the tape is the same blue, washed out by the adhesive.
    this.skins[1].emissive = new Color('#6f9fdc')
    this.skins[1].emissiveIntensity = 0.55
    for (const material of this.skins) this.add(new Mesh(this.sheet, material))
  }
  peel(p: number) {
    this.visible = p < 1
    const radius = 0.16 + p * 0.22
    const fold = this.length * (0.5 - Math.min(1, p / 0.86) * 1.06)
    const fall = Math.max(0, p - 0.72) / 0.28
    const at = this.sheet.attributes.position
    const columns = 91
    for (let i = 0; i < columns; i++) {
      const s = (i / (columns - 1) - 0.5) * this.length
      const past = s - fold
      let x = s
      let z = 0
      if (past > 0) {
        const angle = Math.min(Math.PI * 0.92, past / radius)
        const rest = Math.max(0, past - Math.PI * 0.92 * radius)
        x = fold + Math.sin(angle) * radius + Math.cos(Math.PI * 0.92) * rest
        z = (1 - Math.cos(angle)) * radius + Math.sin(Math.PI * 0.92) * rest
      }
      for (const row of [0, columns]) at.setXYZ(row + i, x, at.getY(row + i), z + 0.004)
    }
    at.needsUpdate = true
    this.sheet.computeVertexNormals()
    for (const skin of this.skins) skin.opacity = 1 - ease(clamp(fall * 1.05))
    this.children.forEach((child) => child.position.set(-fall * 0.6, -fall * 0.5, fall * 0.9))
  }
}

export function createRoom(canvas: HTMLCanvasElement): Room {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 0.93
  // Nothing that casts a shadow ever moves, so they are worked out once and kept.
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const scene = new Scene()
  scene.background = new Color('#dfe2e0')
  const pmrem = new PMREMGenerator(renderer)
  const surroundings = pmrem.fromScene(new RoomEnvironment(), 0.04)
  pmrem.dispose()
  scene.environment = surroundings.texture
  scene.environmentIntensity = 0.36
  const camera = new PerspectiveCamera(46, 1, 0.1, 60)

  scene.add(new HemisphereLight('#ffffff', '#f3ede3', 1.75))
  const sun = new DirectionalLight('#fff0d8', 1.05)
  sun.position.set(-3.6, 7.4, 11)
  sun.target.position.set(1.2, 2, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 5
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 26 })
  scene.add(sun, sun.target)

  const add = (
    shape: BufferGeometry, material: Material, x: number, y: number, z: number,
    { cast = true, parent = scene as Object3D } = {},
  ) => {
    const mesh = new Mesh(shape, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = cast
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const plain = (color: string, roughness = 0.7, metalness = 0) =>
    new MeshStandardMaterial({ color, roughness, metalness })

  const trim = plain('#f7f7f3', 0.45)
  const enamel = plain('#ffffff', 0.12)
  const chrome = plain('#d9dede', 0.16, 1)
  const wood = plain('#a8744a', 0.6)

  // --- Walls: primed plaster that can be rolled with the visitor's colour, strip by strip.
  const roll = { value: 0 }
  const rolled = { value: new Color('#c83c14') }
  const wall = plain('#e6e4de', 0.92)
  wall.onBeforeCompile = (shader) => {
    shader.uniforms.uRoll = roll
    shader.uniforms.uRolled = rolled
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nuniform float uRoll;\nuniform vec3 uRolled;\nfloat hash(float n) { return fract(sin(n * 91.7) * 4375.5); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float run = vAt.x + 20.0 - vAt.z * sign(vAt.x + 0.001) * step(${(HALF - 0.02).toFixed(2)}, abs(vAt.x));
        run += (hash(floor(vAt.y * 14.0)) - 0.5) * 0.05;
        float pass = floor(run / 0.8);
        float done = uRoll * 2.1 - hash(pass) * 0.45 - abs(vAt.x) / 14.0;
        float edge = ${HEIGHT.toFixed(1)} * (1.0 - done / 0.7) + sin(run * 7.0) * 0.05;
        float nap = 0.96 + 0.08 * hash(floor(run * 26.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, uRolled * nap * 0.86, step(edge, vAt.y) * step(0.0001, uRoll));`)
  }
  const side = new PlaneGeometry(DEPTH, HEIGHT)
  add(new PlaneGeometry(HALF * 2, HEIGHT), wall, 0, HEIGHT / 2, 0, { cast: false })
  add(side, wall, -HALF, HEIGHT / 2, DEPTH / 2, { cast: false }).rotation.y = Math.PI / 2
  add(side, wall, HALF, HEIGHT / 2, DEPTH / 2, { cast: false }).rotation.y = -Math.PI / 2
  add(new PlaneGeometry(HALF * 2, DEPTH), plain('#f4f4f0', 0.95), 0, HEIGHT, DEPTH / 2, { cast: false }).rotation.x = Math.PI / 2

  // Corners gather a little shade. It is what makes a box read as a room.
  const shade = drawn(8, 128, (ctx) => {
    const fade = ctx.createLinearGradient(0, 0, 0, 128)
    fade.addColorStop(0, 'rgb(40 34 28 / 0.3)')
    fade.addColorStop(0.35, 'rgb(40 34 28 / 0.09)')
    fade.addColorStop(1, 'rgb(40 34 28 / 0)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 8, 128)
  })
  const shadow = new MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })
  const gather = (length: number, reach: number, x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
    const mesh = new Mesh(new PlaneGeometry(length, reach), shadow)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz, 'YXZ')
    scene.add(mesh)
  }
  gather(HALF * 2, 1.4, 0, HEIGHT - 0.7, 0.012, 0, 0, 0)
  gather(HALF * 2, 1.4, 0, HEIGHT - 0.012, 0.7, Math.PI / 2, 0, Math.PI)
  gather(HEIGHT, 1.1, -HALF + 0.55, HEIGHT / 2, 0.014, 0, 0, Math.PI / 2)
  gather(HEIGHT, 1.1, HALF - 0.55, HEIGHT / 2, 0.014, 0, 0, -Math.PI / 2)
  for (const s of [-1, 1]) gather(DEPTH, 1.2, s * (HALF - 0.012), HEIGHT - 0.6, DEPTH / 2, 0, (-s * Math.PI) / 2, 0)

  // --- Floor: small hexagons.
  const hex = drawn(512, 512, (ctx) => {
    ctx.fillStyle = '#b9b6ae'
    ctx.fillRect(0, 0, 512, 512)
    const random = scatter(7)
    const w = 64
    const h = 512 / 9.142857
    for (let row = -1; row < 11; row++)
      for (let col = -1; col < 9; col++) {
        const x = col * w + (((row % 2) + 2) % 2) * (w / 2)
        const y = (row * 512) / 8
        ctx.beginPath()
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k + Math.PI / 6
          ctx.lineTo(x + Math.cos(a) * (h * 0.6), y + Math.sin(a) * (h * 0.68))
        }
        const tone = 236 + random() * 12
        ctx.fillStyle = `rgb(${tone} ${tone} ${tone - 5})`
        ctx.fill()
      }
  })
  hex.wrapS = hex.wrapT = RepeatWrapping
  hex.repeat.set(HALF * 1.1, DEPTH * 0.55)
  const floor = add(new PlaneGeometry(HALF * 2, DEPTH), new MeshStandardMaterial({ map: hex, roughness: 0.35 }), 0, 0, DEPTH / 2, { cast: false })
  floor.rotation.x = -Math.PI / 2

  // --- Tub and tile.
  const tile = drawn(512, 512, (ctx) => {
    ctx.fillStyle = '#c4c8c4'
    ctx.fillRect(0, 0, 512, 512)
    const random = scatter(3)
    for (let row = 0; row < 4; row++)
      for (let col = -1; col < 3; col++) {
        const x = col * 256 + (row % 2) * 128
        const y = row * 128
        const tone = 240 + random() * 12
        const glaze = ctx.createLinearGradient(0, y, 0, y + 128)
        glaze.addColorStop(0, '#ffffff')
        glaze.addColorStop(0.2, `rgb(${tone} ${tone} ${tone})`)
        glaze.addColorStop(1, `rgb(${tone - 9} ${tone - 7} ${tone - 8})`)
        ctx.fillStyle = glaze
        ctx.beginPath()
        ctx.roundRect(x + 4, y + 4, 248, 120, 7)
        ctx.fill()
      }
  })
  const tiles = (width: number, height: number) => {
    const map: Texture = tile.clone()
    map.wrapS = map.wrapT = RepeatWrapping
    map.repeat.set(width / 1.3, height / 1.3)
    return new MeshStandardMaterial({ map, roughness: 0.16 })
  }
  const tubWidth = TUB.right - TUB.left
  const tubMiddle = (TUB.left + TUB.right) / 2
  const tiled = 6.7 - TUB.rim
  add(new BoxGeometry(tubWidth, tiled, 0.06), tiles(tubWidth, tiled), tubMiddle, TUB.rim + tiled / 2, 0.03)
  const wing = add(new BoxGeometry(TUB.front, tiled, 0.06), tiles(TUB.front, tiled), -HALF + 0.03, TUB.rim + tiled / 2, TUB.front / 2)
  wing.rotation.y = Math.PI / 2

  const rounded = <T extends Shape | Path>(shape: T, x: number, y: number, w: number, h: number, r: number): T => {
    shape.moveTo(x + r, y)
    shape.lineTo(x + w - r, y)
    shape.quadraticCurveTo(x + w, y, x + w, y + r)
    shape.lineTo(x + w, y + h - r)
    shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    shape.lineTo(x + r, y + h)
    shape.quadraticCurveTo(x, y + h, x, y + h - r)
    shape.lineTo(x, y + r)
    shape.quadraticCurveTo(x, y, x + r, y)
    return shape
  }
  const rim = rounded(new Shape(), 0, 0, tubWidth, TUB.front, 0.12)
  rim.holes.push(rounded(new Path(), 0.42, 0.34, tubWidth - 0.84, TUB.front - 0.7, 0.62))
  const tub = add(
    new ExtrudeGeometry(rim, { depth: TUB.rim - 0.1, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 20 }),
    enamel, TUB.left, TUB.rim - 0.05, 0,
  )
  tub.rotation.x = Math.PI / 2
  add(new PlaneGeometry(tubWidth - 0.6, TUB.front - 0.5), enamel, tubMiddle, 0.4, TUB.front / 2, { cast: false }).rotation.x = -Math.PI / 2

  const tube = (points: [number, number, number][], radius: number, material: Material = chrome) =>
    add(new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 40, radius, 12), material, 0, 0, 0)
  tube([[-HALF, 6.5, 1.35], [-HALF + 0.5, 6.65, 1.35], [-HALF + 0.95, 6.35, 1.35]], 0.05)
  const head = add(new CylinderGeometry(0.1, 0.34, 0.2, 28), chrome, -HALF + 1.02, 6.24, 1.35)
  head.rotation.z = 0.5
  tube([[-HALF, 2.6, 1.35], [-HALF + 0.35, 2.62, 1.35], [-HALF + 0.55, 2.45, 1.35]], 0.09)
  const dial = add(new CylinderGeometry(0.26, 0.26, 0.09, 32), chrome, -HALF + 0.1, 3.7, 1.35)
  dial.rotation.z = Math.PI / 2

  // --- Door, trim and towel.
  const doorX = 4.15
  for (const s of [-1, 1]) add(new BoxGeometry(0.26, 7, 0.12), trim, doorX + s * 1.22, 3.5, 0.06)
  add(new BoxGeometry(2.7, 0.28, 0.14), trim, doorX, 7.02, 0.07)
  add(new BoxGeometry(2.18, 6.86, 0.08), trim, doorX, 3.43, 0.04)
  for (const [y, h] of [[1.75, 2.5], [5, 3]] as const) {
    add(new BoxGeometry(1.5, h, 0.05), plain('#ecece6', 0.5), doorX, y, 0.085)
    add(new BoxGeometry(1.32, h - 0.18, 0.06), trim, doorX, y, 0.1)
  }
  add(new SphereGeometry(0.11, 24, 16), chrome, doorX - 0.92, 3.2, 0.24)
  add(new BoxGeometry(doorX - 1.35 - TUB.right, 0.42, 0.09), trim, (doorX - 1.35 + TUB.right) / 2, 0.21, 0.045)
  for (const s of [-1, 1]) add(new BoxGeometry(0.09, 0.42, DEPTH - TUB.front), trim, s * (HALF - 0.045), 0.21, TUB.front + (DEPTH - TUB.front) / 2)

  tube([[0.35, 4.25, 0.3], [1.2, 4.25, 0.3], [2.05, 4.25, 0.3]], 0.045)
  for (const x of [0.35, 2.05]) add(new CylinderGeometry(0.1, 0.1, 0.32, 20), chrome, x, 4.25, 0.16).rotation.x = Math.PI / 2
  const cotton = plain('#ede7da', 1)
  add(new RoundedBoxGeometry(1.25, 2.1, 0.13, 4, 0.06), cotton, 1.15, 3.24, 0.39)
  add(new RoundedBoxGeometry(1.25, 1.5, 0.1, 4, 0.05), cotton, 1.15, 3.54, 0.22)
  for (const y of [2.45, 2.56]) add(new BoxGeometry(1.255, 0.035, 0.14), plain('#8f8a7e', 1), 1.15, y, 0.39)

  // --- Window on the left, vanity and mirror on the right.
  const glass = new MeshBasicMaterial({ color: '#eef6fb' })
  const pane = add(new PlaneGeometry(2.6, 3), glass, -HALF + 0.02, 4.9, 5.6, { cast: false })
  pane.rotation.y = Math.PI / 2
  for (const z of [4.2, 5.6, 7]) add(new BoxGeometry(0.14, 3.3, z === 5.6 ? 0.08 : 0.24), trim, -HALF + 0.07, 4.9, z)
  for (const y of [3.3, 4.9, 6.5]) add(new BoxGeometry(y === 3.3 ? 0.3 : 0.14, y === 4.9 ? 0.08 : 0.24, 3), trim, -HALF + 0.07, y, 5.6)

  add(new RoundedBoxGeometry(1.7, 2.5, 3.2, 3, 0.04), wood, HALF - 0.85, 1.45, 4.6)
  for (const z of [3.82, 5.38]) {
    add(new BoxGeometry(0.05, 2, 1.42), plain('#b5805a', 0.55), HALF - 1.71, 1.45, z)
    add(new SphereGeometry(0.06, 16, 12), chrome, HALF - 1.8, 2, z + (z < 4.6 ? 0.5 : -0.5))
  }
  add(new RoundedBoxGeometry(1.86, 0.16, 3.4, 3, 0.05), enamel, HALF - 0.93, 2.78, 4.6)
  const basin = add(new SphereGeometry(0.72, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), enamel, HALF - 0.95, 3.32, 4.6)
  basin.scale.set(0.85, 0.65, 1.15)
  tube([[HALF - 0.2, 2.8, 4.6], [HALF - 0.2, 3.75, 4.6], [HALF - 0.45, 3.95, 4.6], [HALF - 0.75, 3.7, 4.6]], 0.05)
  const mirror = add(new CylinderGeometry(1.15, 1.15, 0.05, 64), plain('#f4fafb', 0.04, 1), HALF - 0.04, 5.6, 4.6)
  mirror.rotation.z = Math.PI / 2

  // --- What a painter brings: a drop cloth, and a can of whatever colour was picked.
  const cloth = new PlaneGeometry(4.4, 3.4, 26, 20)
  const folds = cloth.attributes.position
  for (let i = 0; i < folds.count; i++) {
    const x = folds.getX(i)
    const y = folds.getY(i)
    folds.setZ(i, 0.05 + 0.028 * Math.sin(x * 4.1 + y * 1.7) + 0.022 * Math.sin(y * 5.3 - x * 2.2))
    folds.setXY(i, x + 0.09 * Math.sin(y * 3.1), y + 0.08 * Math.sin(x * 2.7))
  }
  cloth.computeVertexNormals()
  const drop = add(cloth, plain('#d9cdb4', 1), 1.55, 0, 3.5, { cast: false })
  drop.rotation.set(-Math.PI / 2, 0, 0.12)
  const wet = plain('#c83c14', 0.22)
  const can = new Group()
  can.position.set(1.1, 0.06, 3.1)
  scene.add(can)
  add(new CylinderGeometry(0.5, 0.5, 1.12, 48, 1, true), plain('#cfd4d4', 0.3, 0.85), 0, 0.56, 0, { parent: can })
  add(new CylinderGeometry(0.505, 0.505, 0.66, 48, 1, true), plain('#ffffff', 0.6), 0, 0.52, 0, { parent: can })
  add(new CylinderGeometry(0.51, 0.51, 0.24, 48, 1, true), wet, 0, 0.42, 0, { parent: can })
  add(new CylinderGeometry(0.47, 0.47, 0.02, 48), wet, 0, 1.03, 0, { parent: can })
  const sleeve = add(new CylinderGeometry(0.17, 0.17, 1.35, 32), wet, 2.75, 0.25, 3.75)
  sleeve.rotation.set(0, 0.5, Math.PI / 2)
  tube([[3.38, 0.25, 3.4], [3.5, 0.25, 3.62], [2.98, 0.2, 4.25], [3.1, 0.18, 4.6]], 0.03)
  const grip = add(new CylinderGeometry(0.08, 0.1, 0.9, 20), plain('#1b1e1d', 0.6), 3.24, 0.17, 5)
  grip.rotation.set(Math.PI / 2, 0, -0.32)

  // --- The three things the quote missed.
  const flaw = (map: Texture) => new MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.9 })
  const caulk = flaw(drawn(2048, 128, (ctx) => {
    const random = scatter(11)
    ctx.fillStyle = 'rgb(214 204 176 / 0.95)'
    ctx.fillRect(0, 52, 2048, 40)
    for (let x = 0; x < 2048; ) {
      const w = 14 + random() * 90
      if (random() > 0.42) {
        ctx.fillStyle = `rgb(${30 + random() * 30} ${26 + random() * 24} 20 / ${0.65 + random() * 0.35})`
        ctx.beginPath()
        ctx.ellipse(x + w / 2, 72 + (random() - 0.5) * 12, w / 2, 3 + random() * 9, (random() - 0.5) * 0.08, 0, 7)
        ctx.fill()
      }
      x += w
    }
    for (let i = 0; i < 520; i++) {
      ctx.fillStyle = `rgb(52 54 38 / ${random() * 0.5})`
      ctx.beginPath()
      ctx.arc(random() * 2048, 58 - random() * random() * 56, 1 + random() * 4, 0, 7)
      ctx.fill()
    }
  }))
  const caulkLine = new Mesh(new PlaneGeometry(tubWidth, 0.33), caulk)
  caulkLine.position.set(tubMiddle, TUB.rim + 0.12, 0.068)
  const stain = flaw(drawn(1024, 768, (ctx) => {
    const random = scatter(23)
    for (let ring = 0; ring < 7; ring++) {
      const size = 1 - ring * 0.12
      ctx.beginPath()
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += Math.PI / 40) {
        const wobble = 1 + 0.1 * Math.sin(a * 3 + ring) + 0.07 * Math.sin(a * 7 + ring * 2) + 0.03 * Math.sin(a * 15)
        ctx.lineTo(512 + Math.cos(a) * 400 * size * wobble + ring * 8, 384 + Math.sin(a) * 280 * size * wobble)
      }
      ctx.fillStyle = `rgb(158 104 44 / ${0.1 + ring * 0.012})`
      ctx.fill()
      ctx.strokeStyle = `rgb(120 70 22 / ${0.36 - ring * 0.035})`
      ctx.lineWidth = 3 + random() * 6
      ctx.stroke()
    }
  }))
  const stained = new Mesh(new PlaneGeometry(3.5, 2.6), stain)
  stained.position.set(-1.9, HEIGHT - 0.02, 2.4)
  stained.rotation.x = Math.PI / 2
  const holes = flaw(drawn(1024, 512, (ctx) => {
    const random = scatter(31)
    const dent = ctx.createRadialGradient(640, 300, 6, 640, 300, 74)
    dent.addColorStop(0, 'rgb(70 60 50 / 0.75)')
    dent.addColorStop(0.55, 'rgb(90 80 70 / 0.34)')
    dent.addColorStop(1, 'rgb(90 80 70 / 0)')
    ctx.fillStyle = dent
    ctx.fillRect(0, 0, 1024, 512)
    for (const [x, y] of [[170, 210], [300, 330], [450, 170], [800, 220], [905, 340], [390, 400]]) {
      ctx.strokeStyle = 'rgb(80 70 60 / 0.55)'
      ctx.lineWidth = 3
      for (let k = 0; k < 4; k++) {
        const a = random() * 7
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + Math.cos(a) * (24 + random() * 34), y + Math.sin(a) * (24 + random() * 30))
        ctx.stroke()
      }
      ctx.fillStyle = '#231e19'
      ctx.beginPath()
      ctx.arc(x, y, 12 + random() * 7, 0, 7)
      ctx.fill()
    }
  }))
  const holed = new Mesh(new PlaneGeometry(2, 1), holes)
  holed.position.set(1.2, 5.25, 0.016)
  for (const mesh of [caulkLine, stained, holed]) {
    mesh.receiveShadow = true
    scene.add(mesh)
  }

  const strips = [new Strip(4, 0.46, 5), new Strip(3.9, 0.62, 9), new Strip(2.2, 0.5, 13)]
  strips[0].position.set(-2.75, TUB.rim + 0.21, 0.08)
  strips[1].position.set(-1.9, HEIGHT - 0.03, 2.4)
  strips[1].rotation.set(Math.PI / 2, 0, 0.32)
  strips[2].position.set(1.2, 5.27, 0.03)
  strips[2].rotation.z = 0.07
  scene.add(...strips)

  const at = new Vector3()
  const to = new Vector3()
  const place = (p: number, shots: typeof WIDE | typeof TALL) => {
    let next = STOPS.findIndex(([, leave]) => p <= leave)
    if (next < 0) next = STOPS.length - 1
    const from = Math.max(0, next - 1)
    const t = next === 0 ? 1 : ease(between(p, STOPS[from][1], STOPS[next][0]))
    at.fromArray(shots[from].at).lerp(to.fromArray(shots[next].at), t)
    // Steps back between stops rather than sliding along the wall.
    at.z += Math.sin(Math.PI * t) * (next > 1 && next < 4 ? 1.6 : 0)
    camera.position.copy(at)
    to.fromArray(shots[from].to).lerp(at.fromArray(shots[next].to), t)
  }

  return {
    resize(width, height) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(width, height, false)
      camera.aspect = width / Math.max(1, height)
      camera.fov = camera.aspect < 1.1 ? 56 : 46
      camera.updateProjectionMatrix()
    },
    draw(progress, paint, leanX, leanY) {
      place(progress, camera.aspect < 1.1 ? TALL : WIDE)
      camera.position.x += leanX * 0.55
      camera.position.y -= leanY * 0.3
      camera.lookAt(to)
      strips.forEach((strip, i) => strip.peel(between(progress, PEELS[i][0], PEELS[i][1])))
      const mended = 1 - between(progress, 0.83, 0.88)
      for (const material of [caulk, stain, holes]) material.opacity = mended
      roll.value = between(progress, 0.85, 0.99)
      rolled.value.set(paint)
      wet.color.set(paint)
      renderer.render(scene, camera)
    },
    dispose() {
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return
        object.geometry.dispose()
        for (const material of [object.material].flat() as MeshStandardMaterial[]) {
          material.map?.dispose()
          material.dispose()
        }
      })
      surroundings.dispose()
      renderer.dispose()
    },
  }
}
