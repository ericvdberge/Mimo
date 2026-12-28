import {
  CanvasTexture,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Artifact, ArtifactType } from '#shared/artifact'

/**
 * The physical thing the mascot pulls out before it becomes an HTML panel.
 * `size` is its footprint at scale 1, which is what the panel is matched to.
 */
export interface PresentableProp {
  object: Group
  size: { width: number; height: number }
  /** Where the hands go, in prop space. */
  grip: { left: Vector3; right: Vector3 }
  /** 0 folded or blank, 1 fully open. Each prop decides what that means. */
  setOpen: (amount: number) => void
}

const PAPER = '#fffdf9'
const INK = '#4a4453'
const LINE = '#ded7e2'
const LAVENDER = '#b9a8e6'
const DEEP = '#7c69b8'
const SAGE = '#9cc3a5'
const ROSE = '#e3a9a4'

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, open: number) => void

function drawnTexture(width: number, height: number, draw: Draw) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * 900)
  canvas.height = Math.round(height * 900)
  const ctx = canvas.getContext('2d')!
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  const paint = (open: number) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    draw(ctx, canvas.width, canvas.height, open)
    texture.needsUpdate = true
  }
  paint(0)
  return { texture, paint }
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, r = h / 2) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

function slab(width: number, height: number, depth: number, color: string, radius = 0.03) {
  const mesh = new Mesh(
    new RoundedBoxGeometry(width, height, depth, 5, Math.min(radius, depth / 2 - 1e-3)),
    new MeshPhysicalMaterial({ color, roughness: 0.6, sheen: 0.3, envMapIntensity: 0.9 }),
  )
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function face(width: number, height: number, texture: Texture, z: number) {
  const mesh = new Mesh(
    new PlaneGeometry(width, height),
    new MeshStandardMaterial({ map: texture, roughness: 0.75, envMapIntensity: 0.6, transparent: true }),
  )
  mesh.position.z = z
  mesh.receiveShadow = true
  return mesh
}

/** Covers the canvas with an image once it loads, so the prop and the panel show the same picture. */
function pictureLoader(url: string | undefined, onLoad: (image: CanvasImageSource & { width: number; height: number }) => void) {
  if (!url) return
  new TextureLoader().load(url, (texture) => {
    onLoad(texture.image as HTMLImageElement)
    texture.dispose()
  })
}

function drawCover(ctx: CanvasRenderingContext2D, image: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number, r: number) {
  const scale = Math.max(w / image.width, h / image.height)
  const sw = w / scale
  const sh = h / scale
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.clip()
  ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h)
  ctx.restore()
}

const grips = (x: number, y: number) => ({ left: new Vector3(x, y, 0.02), right: new Vector3(-x, y, 0.02) })

/** Small floating screen for video. */
function createScreen(poster?: string): PresentableProp {
  const width = 0.62
  const height = 0.4
  const object = new Group()
  object.add(slab(width, height, 0.045, '#fbf7ff'))
  let picture: (CanvasImageSource & { width: number; height: number }) | null = null
  const inset = 0.028
  const { texture, paint } = drawnTexture(width - inset * 2, height - inset * 2, (ctx, w, h) => {
    if (picture) drawCover(ctx, picture, 0, 0, w, h, 26)
    else bar(ctx, 0, 0, w, h, LAVENDER, 26)
    ctx.fillStyle = 'rgba(255,255,255,.92)'
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, h * 0.17, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = DEEP
    ctx.beginPath()
    ctx.moveTo(w / 2 - h * 0.05, h / 2 - h * 0.08)
    ctx.lineTo(w / 2 + h * 0.09, h / 2)
    ctx.lineTo(w / 2 - h * 0.05, h / 2 + h * 0.08)
    ctx.fill()
  })
  pictureLoader(poster, (image) => { picture = image; paint(1) })
  object.add(face(width - inset * 2, height - inset * 2, texture, 0.0235))
  return { object, size: { width, height }, grip: grips(width / 2, -0.03), setOpen: () => {} }
}

/** A folded sheet that opens like a card. */
function createDocument(): PresentableProp {
  const width = 0.6
  const height = 0.46
  const object = new Group()
  const page = (left: boolean): Draw => (ctx, w, h) => {
    bar(ctx, 0, 0, w, h, PAPER, 4)
    const rows = left
      ? [[LINE, 0.7], [LINE, 0.5], [ROSE, 0.78], [ROSE, 0.6], [LINE, 0.66], [LINE, 0.4], [LINE, 0.72]]
      : [[LINE, 0.7], [LINE, 0.5], [SAGE, 0.8], [SAGE, 0.66], [SAGE, 0.5], [LINE, 0.62], [LINE, 0.44]]
    rows.forEach(([color, length], i) => {
      const y = h * (0.15 + i * 0.105)
      if (color !== LINE) {
        ctx.globalAlpha = 0.28
        bar(ctx, w * 0.07, y - h * 0.018, w * 0.86, h * 0.078, color as string, 6)
        ctx.globalAlpha = 1
      }
      bar(ctx, w * 0.12, y, w * (length as number), h * 0.036, color as string)
    })
  }
  const leaf = (side: 1 | -1) => {
    const hinge = new Group()
    const sheet = new Group()
    sheet.position.x = (side * width) / 4
    sheet.add(slab(width / 2, height, 0.016, PAPER, 0.007))
    sheet.add(face(width / 2 - 0.012, height - 0.012, drawnTexture(width / 2, height, page(side === -1)).texture, 0.0088))
    hinge.add(sheet)
    object.add(hinge)
    return hinge
  }
  const right = leaf(1)
  const left = leaf(-1)
  return {
    object,
    size: { width, height },
    grip: grips(width / 2 - 0.01, -0.04),
    setOpen(amount) {
      const fold = (1 - amount) * 1.42
      left.rotation.y = fold
      right.rotation.y = -fold
    },
  }
}

/** An instant photo. */
function createPhoto(src?: string): PresentableProp {
  const width = 0.44
  const height = 0.46
  const object = new Group()
  object.add(slab(width, height, 0.02, PAPER, 0.009))
  let picture: (CanvasImageSource & { width: number; height: number }) | null = null
  const { texture, paint } = drawnTexture(width - 0.05, height - 0.11, (ctx, w, h) => {
    if (picture) drawCover(ctx, picture, 0, 0, w, h, 10)
    else bar(ctx, 0, 0, w, h, LAVENDER, 10)
  })
  pictureLoader(src, (image) => { picture = image; paint(1) })
  const print = face(width - 0.05, height - 0.11, texture, 0.0108)
  print.position.y = 0.03
  object.add(print)
  return {
    object,
    size: { width, height },
    grip: { left: new Vector3(-0.1, -height / 2 + 0.01, 0.02), right: new Vector3(-width / 2, -0.12, 0.02) },
    setOpen: () => {},
  }
}

/** A report card whose ticks appear one by one. */
function createReport(failed: boolean): PresentableProp {
  const width = 0.44
  const height = 0.54
  const object = new Group()
  object.add(slab(width, height, 0.024, PAPER, 0.011))
  const { texture, paint } = drawnTexture(width - 0.02, height - 0.02, (ctx, w, h, open) => {
    bar(ctx, w * 0.12, h * 0.12, w * 0.42, h * 0.045, INK)
    const rows = 5
    for (let i = 0; i < rows; i++) {
      const y = h * (0.28 + i * 0.125)
      bar(ctx, w * 0.3, y, w * [0.52, 0.4, 0.56, 0.46, 0.36][i]!, h * 0.034, LINE)
      const done = open * rows > i + 0.4
      const bad = failed && i === 2
      ctx.beginPath()
      ctx.arc(w * 0.18, y + h * 0.017, w * 0.052, 0, Math.PI * 2)
      ctx.fillStyle = done ? (bad ? ROSE : SAGE) : '#f0ecf2'
      ctx.fill()
      if (!done) continue
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = w * 0.018
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.beginPath()
      const cx = w * 0.18
      const cy = y + h * 0.017
      const s = w * 0.021
      if (bad) {
        ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s)
        ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s)
      } else {
        ctx.moveTo(cx - s * 1.2, cy); ctx.lineTo(cx - s * 0.2, cy + s); ctx.lineTo(cx + s * 1.3, cy - s)
      }
      ctx.stroke()
    }
  })
  object.add(face(width - 0.02, height - 0.02, texture, 0.0128))
  const clip = slab(0.13, 0.05, 0.036, LAVENDER, 0.014)
  clip.position.set(0, height / 2, 0.006)
  object.add(clip)
  let last = -1
  return {
    object,
    size: { width, height },
    grip: grips(width / 2, -0.06),
    setOpen(amount) {
      const step = Math.round(amount * 5)
      if (step === last) return
      last = step
      paint(step / 5)
    },
  }
}

/** A page with remarks on it. The ones that were dealt with turn green one by one. */
function createReview(settled: boolean[]): PresentableProp {
  const width = 0.5
  const height = 0.52
  const rows = 3
  const object = new Group()
  object.add(slab(width, height, 0.022, PAPER, 0.01))
  const { texture, paint } = drawnTexture(width - 0.02, height - 0.02, (ctx, w, h, open) => {
    for (let i = 0; i < rows; i++) {
      const y = h * (0.09 + i * 0.3)
      const done = !!settled[i] && open * rows > i + 0.4
      bar(ctx, w * 0.1, y, w * [0.62, 0.48, 0.7][i]!, h * 0.03, LINE)
      const top = y + h * 0.07
      bar(ctx, w * 0.1, top, w * 0.78, h * 0.13, done ? '#e3efe4' : '#efe8fb', h * 0.035)
      ctx.fillStyle = done ? SAGE : LAVENDER
      ctx.beginPath()
      ctx.arc(w * 0.18, top + h * 0.065, h * 0.03, 0, Math.PI * 2)
      ctx.fill()
      bar(ctx, w * 0.26, top + h * 0.05, w * [0.5, 0.56, 0.42][i]!, h * 0.03, done ? '#a9cbb0' : '#cbbcec')
    }
  })
  object.add(face(width - 0.02, height - 0.02, texture, 0.0118))
  let last = -1
  return {
    object,
    size: { width, height },
    grip: grips(width / 2, -0.05),
    setOpen(amount) {
      const step = Math.round(amount * rows)
      if (step === last) return
      last = step
      paint(step / rows)
    },
  }
}

/** A tiny app window. */
function createWindow(): PresentableProp {
  const width = 0.6
  const height = 0.44
  const object = new Group()
  object.add(slab(width, height, 0.04, '#fbf7ff'))
  const { texture } = drawnTexture(width - 0.03, height - 0.03, (ctx, w, h) => {
    bar(ctx, 0, 0, w, h, '#eef2e8', 22)
    bar(ctx, 0, 0, w, h * 0.13, '#ffffff', 22)
    ;[LAVENDER, '#e6dcf7', '#f3edfb'].forEach((color, i) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(w * (0.05 + i * 0.045), h * 0.065, h * 0.024, 0, Math.PI * 2)
      ctx.fill()
    })
    bar(ctx, w * 0.07, h * 0.23, w * 0.34, h * 0.06, '#2f4a3a')
    ;[0, 1, 2].forEach((i) => {
      bar(ctx, w * (0.07 + i * 0.295), h * 0.38, w * 0.26, h * 0.5, '#ffffff', 16)
      bar(ctx, w * (0.12 + i * 0.295), h * 0.72, w * 0.16, h * 0.05, ['#c9704c', '#7ea588', '#7ea588'][i]!)
    })
  })
  object.add(face(width - 0.03, height - 0.03, texture, 0.0205))
  return { object, size: { width, height }, grip: grips(width / 2, -0.03), setOpen: () => {} }
}

/** A note that unrolls downward. */
function createNote(width = 0.36, height = 0.5): PresentableProp {
  const object = new Group()
  const sheet = new Group()
  const paper = slab(width, height, 0.014, PAPER, 0.006)
  const { texture } = drawnTexture(width - 0.02, height - 0.02, (ctx, w, h) => {
    ctx.strokeStyle = LINE
    ctx.lineWidth = w * 0.014
    ctx.beginPath()
    ctx.moveTo(w * 0.17, h * 0.16)
    ctx.lineTo(w * 0.17, h * 0.84)
    ctx.stroke()
    for (let i = 0; i < 5; i++) {
      const y = h * (0.16 + i * 0.17)
      ctx.fillStyle = i < 3 ? LAVENDER : '#eae3f4'
      ctx.beginPath()
      ctx.arc(w * 0.17, y, w * 0.045, 0, Math.PI * 2)
      ctx.fill()
      bar(ctx, w * 0.3, y - h * 0.016, w * [0.5, 0.38, 0.54, 0.44, 0.32][i]!, h * 0.032, LINE)
    }
  })
  sheet.add(paper, face(width - 0.02, height - 0.02, texture, 0.0078))
  sheet.position.y = -height / 2
  const hang = new Group()
  hang.position.y = height / 2
  hang.add(sheet)
  const roll = slab(width + 0.03, 0.05, 0.05, LAVENDER, 0.024)
  roll.position.y = height / 2
  object.add(hang, roll)
  return {
    object,
    size: { width, height },
    grip: grips(width / 2 + 0.02, height / 2),
    setOpen(amount) { hang.scale.y = Math.max(0.03, amount) },
  }
}

export function createProp(artifact: Artifact): PresentableProp {
  const build: Record<ArtifactType, () => PresentableProp> = {
    'video': () => createScreen(artifact.type === 'video' ? artifact.data.poster : undefined),
    'git-diff': createDocument,
    'screenshot': () => createPhoto(artifact.type === 'screenshot' ? artifact.data.src : undefined),
    'test-results': () => createReport(
      artifact.type === 'test-results' && artifact.data.suites.some(s => s.cases.some(c => c.status === 'failed')),
    ),
    'review': () => createReview(artifact.type === 'review' ? artifact.data.comments.map(c => c.status === 'fixed') : []),
    'live-preview': createWindow,
    'activity': () => createNote(),
    'story': () => createScreen(),
    'parts': () => createNote(0.58, 0.48),
  }
  const prop = build[artifact.type]()
  prop.setOpen(0)
  return prop
}

/** Three soft forms the mascot turns over in its hands while it works. */
export function createCraft(): { object: Group; pieces: Object3D[] } {
  const object = new Group()
  const material = (color: string) => new MeshPhysicalMaterial({ color, roughness: 0.7, sheen: 0.4, envMapIntensity: 0.9 })
  const pieces = [
    new Mesh(new RoundedBoxGeometry(0.105, 0.105, 0.105, 5, 0.026), material(LAVENDER)),
    new Mesh(new RoundedBoxGeometry(0.09, 0.09, 0.09, 8, 0.0449), material(PAPER)),
    new Mesh(new RoundedBoxGeometry(0.15, 0.05, 0.075, 5, 0.022), material('#d9cff3')),
  ]
  for (const piece of pieces) {
    piece.castShadow = true
    object.add(piece)
  }
  object.visible = false
  return { object, pieces }
}
