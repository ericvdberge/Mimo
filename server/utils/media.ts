import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'

/** Pictures and films made during this run. They live in a temporary folder and go when the app stops. */
export const mediaDir = mkdtempSync(join(tmpdir(), 'atelier-'))

const TYPES: Record<string, string> = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.webm': 'video/webm' }
const files = new Map<string, { path: string; type: string }>()

/** Makes a file available to the page and returns its address. */
export function share(path: string) {
  const id = randomUUID()
  files.set(id, { path, type: TYPES[extname(path)] ?? 'application/octet-stream' })
  return `/api/media/${id}`
}

export async function shareBytes(bytes: Buffer, extension: string) {
  const path = join(mediaDir, `${randomUUID()}${extension}`)
  await writeFile(path, bytes)
  return share(path)
}

export const mediaFile = (id: string) => files.get(id)
export const clearMedia = () => rm(mediaDir, { recursive: true, force: true })
