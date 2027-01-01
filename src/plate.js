import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { fitPicture, fitSilhouette, lipScale, panelPoint } from './rig.js'

// Probe the same meshes and custom depth shaders as the beauty pass.
// Overscan is essential here: an ordinary strip cannot reveal which pixels
// were already lost. Accumulate every encoded pose before a single read.
const fitted = new WeakMap()
function measure(options) {
  const { subject, rig, key } = options
  if (subject.source.photo?.picture) return fitPicture(rig, subject.source.aspect, options.state)
  const cache = fitted.get(subject)
  if (cache?.key === key) return cache.fit
  // At maximum breakout and an oblique eye a very close object may
  // exceed the normal probe. Expand, never solve from a clipped input.
  for (const step of [1 / 46, 1 / 23, 2 / 23]) {
    const columns = probe(options, step)
    if (!columns) continue
    const fit = fitSilhouette(rig, columns)
    fitted.set(subject, { key, fit })
    return fit
  }
  throw Error('plate bounds')
}
function probe({ scene, renderer, subject, rig, pose }, step) {
  const w = 1024,
    h = 704
  const target = new THREE.WebGLRenderTarget(w, h)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80)
  camera.position.set(...rig.eye).multiplyScalar(0.001)
  const r = (0.05 * step) / camera.position.z
  // Centre overscan on the physical hinge irrespective of the eye.
  const cx = (-0.1 * camera.position.x) / camera.position.z
  const cy = (-0.1 * camera.position.y) / camera.position.z
  camera.projectionMatrix.makePerspective(cx - w * r, cx + w * r, cy + h * r, cy - h * r, 0.1, 80)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.layers.set(2)
  const old = renderer.getRenderTarget(),
    sky = scene.background,
    auto = renderer.autoClear
  const shadows = renderer.shadowMap.enabled
  const color = renderer.getClearColor(new THREE.Color()),
    alpha = renderer.getClearAlpha()
  const layers = subject.root.children.map(mesh => ({
    mesh,
    beauty: mesh.material,
    depth: mesh.customDepthMaterial
  }))
  const bytes = new Uint8Array(w * h * 4)
  try {
    scene.background = null
    renderer.autoClear = false
    renderer.shadowMap.enabled = false
    renderer.setRenderTarget(target)
    renderer.setClearColor(0, 0)
    renderer.clear()
    for (const { mesh, depth } of layers) {
      mesh.layers.enable(2)
      mesh.material = depth
      depth.depthPacking = THREE.BasicDepthPacking
      depth.alphaTest = 0.012
      depth.needsUpdate = true
    }
    for (let i = 0; i < 180; i++) {
      pose(i / 180)
      renderer.render(scene, camera)
    }
    renderer.readRenderTargetPixels(target, 0, 0, w, h, bytes)
  } finally {
    for (const { mesh, beauty, depth } of layers) {
      mesh.layers.disable(2)
      mesh.material = beauty
      depth.depthPacking = THREE.RGBADepthPacking
      depth.alphaTest = 0.5
      depth.needsUpdate = true
    }
    scene.background = sky
    renderer.autoClear = auto
    renderer.shadowMap.enabled = shadows
    renderer.setClearColor(color, alpha)
    renderer.setRenderTarget(old)
    target.dispose()
  }
  const columns = []
  for (let i = 0; i < w; i++) {
    let first = h,
      last = -1
    for (let j = 0; j < h; j++)
      if (bytes[4 * (j * w + i) + 3]) {
        first = Math.min(first, j)
        last = j
      }
    if (last >= 0) {
      if (!first || last === h - 1 || !i || i === w - 1) return null
      columns.push({
        x: (i + 0.5 - w / 2) * step,
        bottom: (first - h / 2) * step,
        top: (last + 1 - h / 2) * step
      })
    }
  }
  return columns
}

// No city, glass or interface enters this render. Map each physical diode
// centre through the calibrated camera, never through the live view's crop.
export function createPlate(options) {
  const { scene, renderer, subject, cabinet, air, rig, hdr } = options
  const fit = measure(options)
  const [l, r, h] = rig.pixels,
    w = l + r
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80)
  camera.position.set(...rig.eye).multiplyScalar(0.001)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const extents = new THREE.Box2()
  for (const u of [0, 0.5, 1])
    for (const v of [0, 1]) {
      const p = new THREE.Vector3(...panelPoint(rig, u, v))
        .multiplyScalar(0.001)
        .applyMatrix4(camera.matrixWorldInverse)
      extents.expandByPoint(new THREE.Vector2(-p.x / p.z, -p.y / p.z))
    }
  const { min, max } = extents
  const margin = 0.002
  camera.projectionMatrix.makePerspective(
    (min.x - margin) * 0.1,
    (max.x + margin) * 0.1,
    (max.y + margin) * 0.1,
    (min.y - margin) * 0.1,
    0.1,
    80
  )
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  const projection = new THREE.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse
  )
  const face = new THREE.WebGLRenderTarget(2560, 1360, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: 0
  })
  const flat = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false })
  const turn = (rig.bend * Math.PI) / 360
  const quad = new FullScreenQuad(
    new THREE.RawShaderMaterial({
      uniforms: {
        image: { value: face.texture },
        optic: { value: projection },
        toneMappingExposure: { value: renderer.toneMappingExposure },
        pose: {
          value: new THREE.Vector3(
            rig.left * 0.001 * Math.cos(turn),
            rig.height * 0.001,
            rig.left * 0.001 * Math.sin(turn)
          )
        }
      },
      vertexShader: `precision highp float;
    attribute vec3 position;attribute vec2 uv;varying vec2 v;
    void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D image;
    uniform vec3 pose;
    uniform mat4 optic;
    varying vec2 v;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    void main(){
      float along=2.*v.x-1.;
      vec4 clip=optic*vec4(along*pose.x,(.5-v.y)*pose.y,abs(along)*pose.z,1.);
      vec3 c=texture2D(image,.5+.5*clip.xy/clip.w).rgb;
      gl_FragColor=sRGBTransferOETF(vec4(ACESFilmicToneMapping(c),1.));
    }
   `,
      depthTest: false,
      depthWrite: false
    })
  )
  // Allocate once per job. Only the pose and the shadow map change between frames.
  const out = new Uint8Array(w * h * 4)
  async function draw() {
    const old = renderer.getRenderTarget(),
      sky = scene.background
    const shellY = cabinet.scale.y,
      glass = cabinet.getObjectByName('Curtain')
    const bubbles = air.mesh.visible
    const glassVisible = glass.visible
    try {
      scene.background = new THREE.Color(0x071526)
      air.mesh.visible = false
      glass.visible = false
      // The outer physical contour cannot emit light. Move the illustrated
      // lip inwards to retain the breakout cue and fit the virtual sculpture.
      cabinet.userData.physical.value = 1
      cabinet.scale.y = lipScale
      subject.placement.fromArray(fit)
      renderer.setRenderTarget(face)
      renderer.render(scene, camera)
      renderer.setRenderTarget(flat)
      quad.render(renderer)
      return renderer
        .readRenderTargetPixelsAsync(flat, 0, 0, w, h, out)
        .then(() => new Uint8ClampedArray(out.buffer))
    } finally {
      subject.placement.set(1, 0, 0)
      cabinet.userData.physical.value = 0
      cabinet.scale.y = shellY
      glass.visible = glassVisible
      air.mesh.visible = bubbles
      scene.background = sky
      renderer.setRenderTarget(old)
    }
  }
  function dispose() {
    quad.material.dispose()
    quad.dispose()
    face.dispose()
    flat.dispose()
  }
  return { draw, dispose, fit }
}
