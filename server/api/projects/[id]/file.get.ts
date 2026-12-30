import { extname } from 'node:path'
import { z } from 'zod'

/** Only what a page of markdown is made of. */
const TYPES: Record<string, string> = {
  '.md': 'text/plain; charset=utf-8',
  '.markdown': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
}

const Query = z.object({
  path: z.string().min(1).max(4096),
  /** The review it is part of. The folder may hold another version. */
  walk: z.string().optional(),
})

/** A markdown file of the project, or a picture in one. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const { path, walk: walkId } = await getValidatedQuery(event, Query.parse)
  const missing = () => createError({ statusCode: 404, statusMessage: 'No such file' })
  const project = findProject(id)
  const type = TYPES[extname(path).toLowerCase()]
  if (!project || !type) throw missing()
  // After a restart the review is only on disk, until someone asks for it.
  if (walkId && !findWalk(walkId)) lastWalk(project, id)
  const walk = walkId ? findWalk(walkId) : undefined
  if (walkId && walk?.project !== project) throw missing()
  const commit = walk && !await isLive(walk) ? walk.head : undefined
  const bytes = await project.read(path, commit).catch(() => { throw missing() })
  setResponseHeaders(event, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin',
    // An SVG opened by itself is a page, and this one is not ours.
    'content-security-policy': 'default-src \'none\'; style-src \'unsafe-inline\'; sandbox',
  })
  return bytes
})
