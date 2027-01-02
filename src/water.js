import * as THREE from 'three'
import { height } from './cabinet.js'
import { randomSeries } from './city.js'

// Small banks of air rise behind the subject. A second set forms at the
// gill and follows its position in space before buoyancy takes over.
export function aquarium() {
  const rng = randomSeries(1591)
  const bubbles = []
  for (let n = 0; n < 122; n++) {
    const cluster = n % 7
    const size = 0.009 + 0.071 * Math.pow(rng(), 3)
    let x = [-3.2, 3.65, 2.82, -1.6, 0.4, 2.12, -2.31][cluster]
    x += (rng() + rng() - 1) * (cluster === 5 ? 0.72 : 1.25)
    const drift = 0.08 + 0.09 * rng()
    const z = cluster === 5 ? 1.65 + rng() * 0.66 : -0.41 - 1.06 * rng()
    bubbles.push({ phase: rng(), rate: n % 4 === 0 ? 2 : 1, x, z, drift, size, cluster })
  }
  const glass = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
     varying vec3 N;
     varying vec3 V;
     void main(){
       vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
       gl_Position=projectionMatrix*p;
       N=normalize(normalMatrix*mat3(instanceMatrix)*normal);
       V=normalize(-p.xyz);
     }
   `,
    fragmentShader: /* glsl */ `
    varying vec3 N;
    varying vec3 V;
    void main(){
     vec3 n=normalize(N);
     // Two normalized vectors may round to a dot just above one at
     // normal incidence. A negative base poisons the entire bloom pyramid.
     float f=pow(1.-clamp(dot(normalize(V),n),0.,1.),1.3);
     float large=pow(max(0.,dot(n,normalize(vec3(-.4,.55,.41)))),32.);
     float pin=pow(max(0.,dot(n,normalize(vec3(.42,.53,.58)))),90.);
     float bounce=pow(max(0.,dot(n,normalize(vec3(.3,-.68,.43)))),13.);
     vec3 color=vec3(.059,.239,.315)+vec3(.26,.78,1.06)*f;
     color+=vec3(.62,.93,1.)*(large*2.58+pin*3.52)+vec3(.22,.75,1.)*bounce;
     float opacity=clamp(.11+f*.98+1.7*large+pin+.63*bounce,.05,.96);
     gl_FragColor=vec4(color,opacity);
    }
   `
  })
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), glass, bubbles.length)
  mesh.frustumCulled = false
  const dummy = new THREE.Object3D()
  function update(phase, { mouth, eye, jamb }) {
    mesh.count = 0
    for (const b of bubbles) {
      const gill = b.cluster === 5
      const u = (phase * b.rate + b.phase) % 1,
        arc = (u * 2 - 1) * Math.PI
      const y = gill ? mouth.y + 1.72 * u : -1.82 + 3.65 * u
      const drift = b.drift * Math.sin(arc * 2 + b.phase * 14)
      const x = gill
        ? mouth.x + 0.17 + (0.218 + b.x - 2.05) * u + drift * 0.64
        : b.x + drift + 0.122 * Math.cos(arc)
      const z = (gill ? mouth.z + 0.1 + (b.z - 2.05) * u : b.z) + Math.sin(arc) * 0.13
      // Project onto the near face of the tank. Fade the whole sphere
      // before its rim can drift onto the roof or past a side post.
      const slope = (jamb.y / jamb.x) * Math.sign(x * eye.z - z * eye.x)
      const f = (eye.z - slope * eye.x) / (eye.z - z + slope * (x - eye.x))
      if (f <= 0) continue
      const side = jamb.x - Math.abs(eye.x + f * (x - eye.x))
      const rail = height / 2 - Math.abs(eye.y + f * (y - eye.y))
      const fade = THREE.MathUtils.smoothstep(Math.min(side, rail) - f * b.size, 0.14, 0.34)
      const r = fade * b.size * (gill ? 0.9 : 0.85) * Math.min(1, u * 8, (1 - u) * 7)
      if (r < 0.001) continue
      dummy.position.set(x, y, z)
      dummy.scale.set(r, r * (0.96 + 0.12 * Math.sin(arc * 3)), r)
      dummy.updateMatrix()
      mesh.setMatrixAt(mesh.count++, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  return {
    mesh,
    update,
    dispose() {
      mesh.geometry.dispose()
      glass.dispose()
      mesh.dispose()
    }
  }
}
