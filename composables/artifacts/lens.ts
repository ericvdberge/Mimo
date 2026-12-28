import { type PerspectiveCamera, Vector3 } from 'three'
import type { Lens } from './Stage'

const _v = new Vector3()

/** The camera, as the stage sees it. Kept apart from Stage so the interface can load without Three.js. */
export function createLens(camera: PerspectiveCamera, size: { width: number; height: number }): Lens {
  return {
    project(point) {
      _v.copy(point as Vector3).project(camera)
      return { x: (_v.x * 0.5 + 0.5) * size.width, y: (-_v.y * 0.5 + 0.5) * size.height }
    },
    unproject(x, y, z, out) {
      _v.set((x / size.width) * 2 - 1, -(y / size.height) * 2 + 1, 0.5).unproject(camera).sub(camera.position)
      _v.multiplyScalar((z - camera.position.z) / _v.z).add(camera.position)
      out.x = _v.x
      out.y = _v.y
      out.z = _v.z
    },
    pixelsPerUnit: () => size.height / (2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360)),
  }
}
