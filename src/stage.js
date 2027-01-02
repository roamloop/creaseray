import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { createLight, looks } from './light.js'
import { buildCabinet, disposeGroup } from './cabinet.js'
import { aquarium } from './water.js'
import { skyline } from './city.js'
import { makeFilters } from './maps.js'
import { buildSubject } from './relief.js'
const { min, max, atan, PI, sin, cos } = Math
export const initial = {
  stage: 'night',
  angle: 90,
  relief: 1,
  breakout: 1,
  scale: 1,
  x: 0,
  y: 0,
  yaw: 0,
  pitch: 0,
  zoom: 1,
  manual: false,
  background: true,
  whole: false
}
export const bearing = (state, phase, aspect = 1) =>
  state.manual ? state.yaw : -14.4 * (aspect < 0.82 ? 0.76 : 1) * Math.cos(phase * PI * 2 + 0.25)
export function createStage(canvas, mobile) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  })
  if (!gl) throw new Error('webgl2')
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    alpha: false,
    preserveDrawingBuffer: true
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(38, 1, 0.15, 190)
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: mobile ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES))
  })
  const composer = new EffectComposer(renderer, target)
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.35, 0.78)
  // Every lit material writes a bloom weight in alpha. Geometry can catch
  // direct light without leaking the whole bright facade into the halo.
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
    'texel, alpha',
    'texel, texel.a * alpha'
  )
  const finish = new OutputPass()
  finish.material.fragmentShader = finish.material.fragmentShader.replace(
    'gl_FragColor = texture2D( tDiffuse, vUv );',
    `
    gl_FragColor = texture2D( tDiffuse, vUv );
    vec2 corner=vUv-.5;
    gl_FragColor.rgb*=1.-.385*dot(corner,corner);
    gl_FragColor.a=1.;
 `
  )
  composer.addPass(new RenderPass(scene, camera))
  if (hdr) composer.addPass(bloom)
  composer.addPass(finish)
  const clock = { value: 0 },
    filters = makeFilters(renderer),
    lighting = createLight(scene, renderer)
  const air = aquarium()
  scene.add(air.mesh)
  const background = skyline(renderer, scene, camera, hdr)
  let cabinet,
    subject,
    style,
    lastAngle,
    lastPortrait,
    aspect = 1,
    width = 0,
    height = 0,
    frameKind = 'free'
  function size(w, h, kind = 'free') {
    frameKind = kind
    w = max(2, Math.round(w))
    h = max(2, Math.round(h))
    if (width === w && height === h) return
    width = w
    height = h
    aspect = w / h
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    background.size(w, h)
    camera.aspect = aspect
  }
  function layout(state, portrait) {
    if (style !== state.stage) {
      style = state.stage
      const look = looks[style]
      background.stage(look)
      lighting.stage(look)
      lastAngle = 0
    }
    if (lastAngle !== state.angle || lastPortrait !== portrait) {
      if (cabinet) disposeGroup(cabinet)
      cabinet = buildCabinet(looks[style], state.angle, clock, subject, portrait)
      scene.add(cabinet)
      lastAngle = state.angle
      lastPortrait = portrait
    }
  }
  function setSource(source) {
    const next = buildSubject(source, filters, mobile, clock)
    if (subject) {
      scene.remove(subject.root)
      subject.dispose()
    }
    subject = next
    scene.add(subject.root)
    lastAngle = 0
  }
  function pose(state, phase, portrait = aspect < 0.82, designEye = null) {
    const t = phase * 2 * PI
    clock.value = t
    layout(state, portrait)
    lighting.animate(t, !!subject.source.photo)
    const azimuth = (bearing(state, phase, aspect) * PI) / 180
    const radius = 11.6 - (portrait ? 0.155 : 0.45) * cos(t)
    const up = -2.96 + state.pitch + 0.15 * sin(t)
    camera.position.set(radius * sin(azimuth), up, radius * cos(azimuth))
    const compact = frameKind === 'compact'
    const targetY = compact ? -1.194 : aspect < 0.82 ? -1.02 : frameKind === 'free' ? -0.58 : -0.42
    camera.lookAt(0, targetY, 0)
    const w = aspect < 0.82 ? 6.94 : 7.83
    const fullView = Math.max(compact ? 8.57 : aspect > 1.62 ? 6.83 : 7.42, w / aspect)
    camera.fov = (2 * atan(fullView / (2 * 11.6 * state.zoom)) * 180) / PI
    camera.updateProjectionMatrix()
    if (designEye) subject.eye.fromArray(designEye).multiplyScalar(0.001)
    else subject.eye.copy(camera.position)
    subject.pose(state, t, portrait, !!designEye)
    // The tank, its wall reflections and the fish share one water setting.
    air.mesh.visible = state.stage === 'night' && subject.source.name === 'silk'
    subject.water.value = Number(air.mesh.visible)
    if (air.mesh.visible) air.update(phase, subject)
  }
  let linked = false
  function draw(state, phase) {
    pose(state, phase)
    if (!linked) {
      // Queue heavy material links together before the first draw waits on
      // any uniforms. Compile with the same linear target as the composer.
      const prev = renderer.getRenderTarget()
      renderer.setRenderTarget(composer.readBuffer)
      renderer.compile(scene, camera)
      for (const { color, data } of subject.source.layers) {
        renderer.initTexture(color)
        renderer.initTexture(data)
      }
      renderer.setRenderTarget(prev)
      linked = true
    }
    background.draw()
    composer.render(0)
  }
  async function openPlate(state, rig) {
    const { createPlate } = await import('./plate.js')
    layout(state, false)
    const designPose = phase => pose(state, phase, false, rig.eye)
    const plate = createPlate({
      scene,
      renderer,
      subject,
      cabinet,
      air,
      rig,
      hdr,
      pose: designPose,
      state,
      key: JSON.stringify([state, rig])
    })
    return {
      fit: plate.fit,
      draw(phase) {
        designPose(phase)
        return plate.draw()
      },
      dispose: plate.dispose
    }
  }
  async function printPlate(state, phase, rig) {
    const sheet = await openPlate(state, rig)
    try {
      return await sheet.draw(phase)
    } finally {
      sheet.dispose()
    }
  }
  function dispose() {
    air.dispose()
    background.dispose()
    if (cabinet) disposeGroup(cabinet)
    subject?.dispose()
    lighting.dispose()
    filters.dispose()
    composer.dispose()
    bloom.dispose()
    finish.dispose()
    renderer.dispose()
  }
  return {
    canvas,
    draw,
    size,
    setSource,
    dispose,
    printPlate,
    openPlate,
    screen: () => [width, height, frameKind],
    get info() {
      return {
        grid: subject?.grid,
        gl: gl.getParameter(gl.VERSION),
        hdr,
        draws: renderer.info.render.calls,
        programs: renderer.info.programs.length
      }
    }
  }
}
