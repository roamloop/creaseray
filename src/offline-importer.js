// A downloaded HTML project has no network access. Existing layers retain
// their depth, and newly added images can use alpha or the whole-frame mode.
import { readPhoto, nativeMask, prepare } from './fields.js'
let sequence = 0
export function cancelImport() {
  sequence++
}
export async function bringPhoto(file, { progress, done, error }) {
  const job = ++sequence
  try {
    progress('decode', 5)
    const image = await readPhoto(file)
    if (job !== sequence) return
    const photo = prepare(image, nativeMask(image.color), null)
    done(photo, {
      width: photo.width,
      height: photo.height,
      matte: photo.alpha ? 'alpha' : 'none',
      depth: 'none',
      elapsed: 0
    })
  } catch (e) {
    if (job === sequence) error(['size', 'empty'].includes(e.message) ? e.message : 'invalid')
  }
}
