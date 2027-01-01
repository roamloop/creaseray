// Millimetres. Origin on the hinge at mid-height, +x right, +y up, +z toward
// the viewer. The outside corner has a negative turn from flat. The seven
// fields intentionally match the existing CreaseRay rig reader.
export const display = Object.freeze({ panelWidth: 6800, height: 3850, pitch: 5 })
export function rigFor(state) {
  const { panelWidth, height, pitch } = display
  const theta = ((state.manual ? state.yaw : 0) * Math.PI) / 180
  return {
    left: panelWidth,
    right: panelWidth,
    height,
    bend: state.angle - 180,
    eye: [
      Math.round(15600 * Math.sin(theta)),
      Math.round(-1780 + state.pitch * 1000),
      Math.round(15600 * Math.cos(theta))
    ],
    pixels: [panelWidth / pitch, panelWidth / pitch, height / pitch],
    gap: [0, 0]
  }
}
export function panelPoint(rig, s, t) {
  const along = s < 0.5 ? (s * 2 - 1) * rig.left : (s * 2 - 1) * rig.right
  const a = (rig.bend * Math.PI) / 360
  return [along * Math.cos(a), rig.height * (0.5 - t), Math.abs(along) * Math.sin(a)]
}
export function unfold(rig, point) {
  // Intersect the eye ray with the two planes. Select the one whose horizontal
  // position has the sign of that panel, even with an off-centre view.
  const [ex, ey, ez] = rig.eye,
    [x, y, z] = point
  const a = (rig.bend * Math.PI) / 360,
    side = x * ez - z * ex < 0 ? -1 : 1
  const slope = Math.tan(a) * side
  const f = (ez - slope * ex) / (ez - z + slope * (x - ex))
  const u = (ex + (x - ex) * f) / Math.cos(a)
  return [0.5 + (0.5 * u) / (side < 0 ? rig.left : rig.right), 0.5 - (ey + (y - ey) * f) / rig.height]
}

// On the plane z = 0 both panels are trapezoids. Each column has a
// different printable height, particularly for a low or off-axis viewer.
export function projectedPanel(rig) {
  const [x, y, z] = rig.eye
  const rail = (s, t) => {
    const [px, py, pz] = panelPoint(rig, s, t)
    const f = z / (z - pz)
    return [(x + (px - x) * f) / 1000, (y + (py - y) * f) / 1000]
  }
  const side = s => {
    const [x, top] = rail(s, 0)
    return { x, top, bottom: rail(s, 1)[1] }
  }
  return [side(0), side(0.5), side(1)]
}

// The rim on an illuminated physical face takes space away from the
// recessed image. Keep an uncropped picture inside that smaller opening.
// Keep user pan and zoom whenever both still fit inside the opening.
export const lipScale = 0.8
export function pictureWindow(aspect) {
  const height = Math.min(3.57, 7.26 / aspect)
  return { width: height * aspect, height, y: -0.29 }
}
export function fitPicture(rig, aspect, state) {
  const { width, height, y } = pictureWindow(aspect)
  const mid = y + state.y
  const side = (height * state.scale) / 2
  const columns = [-0.5, 0, 0.5].map(k => ({
    x: state.x + k * width * state.scale,
    top: mid + side,
    bottom: mid - side
  }))
  return fitSilhouette({ ...rig, height: rig.height * lipScale }, columns, 0.127)
}

// Union of the projected silhouette over the entire sweep, one closed
// interval per occupied column. Solve for one scale and translation. No
// breathing as a tuft or fin travels past the fold. Units are metres.
export function fitSilhouette(rig, columns, margin = 0.096) {
  if (!columns.length) return [1, 0, 0]
  const [left, mid, right] = projectedPanel(rig)
  let xmin = Infinity,
    xmax = -Infinity
  for (const { x } of columns) {
    xmin = Math.min(xmin, x)
    xmax = Math.max(xmax, x)
  }
  function solve(scale) {
    const lo = left.x + margin - scale * xmin,
      hi = right.x - margin - scale * xmax
    if (lo > hi) return null
    const dx = Math.max(lo, Math.min(hi, 0))
    let down = -Infinity,
      up = Infinity
    for (const { x, top, bottom } of columns) {
      const u = x * scale + dx
      const side = u < 0 ? left : right
      const a = u / side.x
      const low = mid.bottom + (side.bottom - mid.bottom) * a + margin
      const high = mid.top + (side.top - mid.top) * a - margin
      down = Math.max(down, low - scale * bottom)
      up = Math.min(up, high - scale * top)
      if (up < down) return null
    }
    return [scale, dx, Math.max(down, Math.min(up, 0))]
  }
  const identity = solve(1)
  if (identity) return identity
  let low = 0,
    high = 1
  for (let i = 0; i < 17; i++) {
    const k = (low + high) / 2
    if (solve(k)) low = k
    else high = k
  }
  return solve(low)
}
