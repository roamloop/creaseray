import * as THREE from 'three'
import { display } from './rig.js'
import { illuminate, ledBody, ledShader, concrete } from './light.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, abs, max, min, PI } = Math
export const span = display.panelWidth / 1000
export const height = display.height / 1000
export const recess = 1.54
const outer = span + 0.18
const half = height * 0.5

// Develop a smooth fillet at the common edge of the two cabinet faces.
export function chassis(angle) {
  const turn = ((180 - angle) * PI) / 360,
    radius = 0.56
  const tangent = radius * turn
  return function section(s, y, depth = 0) {
    const d = abs(s),
      phi = min(turn, d / radius),
      side = s < 0 ? -1 : 1
    const tail = max(0, d - tangent)
    return [
      side * (radius * sin(phi) + tail * cos(turn)),
      y,
      -(radius * (1 - cos(phi)) + tail * sin(turn)) + depth
    ]
  }
}

function material(color, metalness = 0.32, roughness = 0.41) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide })
}
function shape(rows, uCount = 64) {
  const xyz = [],
    uv = [],
    index = []
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i <= uCount; i++) {
      xyz.push(...rows[j](i / uCount))
      uv.push(i / uCount, j / (rows.length - 1))
      const a = j * (uCount + 1) + i,
        b = a + uCount + 1
      if (i < uCount && j + 1 < rows.length) index.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return (g.computeVertexNormals(), g)
}
export function disposeGroup(parent) {
  const mats = new Set(),
    geos = new Set()
  parent.traverse(o => {
    if (o.material) mats.add(o.material)
    if (o.geometry) geos.add(o.geometry)
  })
  geos.forEach(g => g.dispose())
  mats.forEach(m => {
    if (m.userData.localMap) m.map.dispose()
    m.dispose()
  })
  parent.removeFromParent()
}

const metalFinish = /* glsl */ `
 float glow=0.;
 float scuff=fract(sin(dot(floor(vLocal.xy*vec2(155.,520.)),vec2(34.2,27.6)))*3671.45);
 float plate=1.-smoothstep(.002,.007,abs(fract(vPanel.x*16.+.5)-.5));
 outgoingLight *= (1.-.37*plate)*(.945+scuff*.11)*mix(.24,1.,lightArea(.0046));
`
const concreteFinish = /* glsl */ `
 float glow=0.;
 vec2 section=vec2(vPanel.x*13.96-.22,vLocal.y+.41);
 float sun=smoothstep(.11,.86,vPanel.x);
 float rake=.32+.39*sun+.13*max(.0,sin(section.x*1.55));
 outgoingLight*=formed(section)*mix(.26,1.,lightArea(.0046));
 outgoingLight*=mix(vec3(.52,.61,.77),vec3(1.31,1.017,.876),rake);
`
const glassSetup = /* glsl */ `
 uniform float clockPhase,stageStyle;
 uniform vec3 tint;
 uniform sampler2D subject,coverage;
 uniform mat4 worldToRelief;
 uniform vec2 reliefSize;
 float cell(vec2 p){return fract(sin(dot(p,vec2(12.27,171.3)))*3383.794);}
`
const glassFragment = /* glsl */ `
 // The ray behind each pane hits a side, ceiling or back wall of a
 // shallow room. Interior features move more slowly than the mullions.
 vec2 f=vec2(24.,8.)*vPanel;
 vec2 w=fract(f),roomId=floor(f);
 float room=cell(roomId);
 float bayGroup=cell(vec2(floor(roomId.x/3.),roomId.y));
 float row=cell(vec2(roomId.y,8.17));
 vec3 view=normalize(vLocal-cameraPosition);
 vec3 face=normalize(cross(dFdx(vLocal),dFdy(vLocal)));
 vec3 along=normalize(cross(vec3(0.,1.,0.),face));
 vec2 ray=vec2(dot(view,along)*1.89,view.y)/max(.18,abs(dot(view,face)));
 vec2 box=(step(vec2(.0),ray)-w)/(ray+.00001);
 float through=max(.0,min(.91,min(box.x,box.y)));
 vec2 hit=w+through*ray;
 float side=step(box.x,min(box.y,.91));
 float overhead=step(box.y,min(box.x,.91))*step(.0,ray.y);
 float bright=cell(vec2(floor(roomId.x/3.),roomId.y));
 float occupied=smoothstep(.45,.67,bright)*(.46+.54*room);
 vec3 tungsten=mix(vec3(.14,.39,.51),vec3(.94,.55,.29),smoothstep(.27,.58,row+room*.23));
 float shade=mix(.46,1.,hit.y);
 vec3 office=vec3(.007,.013,.021)+occupied*tungsten*(.07+.12*room)*shade;
 office*=1.-.36*side;
 float endwall=smoothstep(.905,.91,through);
 float blind=step(.62,room)*endwall;
 office*=1.-blind*.39*(.48+.52*cos(hit.y*54.));
 float post=1.-smoothstep(.07,.13,abs(hit.x-.55));
 office*=1.-endwall*.43*post;
 float strip=(1.-smoothstep(.014,.046,abs(through-.37)))*smoothstep(.03,.22,hit.x)*smoothstep(.05,.23,1.-hit.x);
 office+=overhead*occupied*tungsten*(.09+.91*strip);
 float transom=smoothstep(.74,.76,w.y)*(1.-smoothstep(.84,.86,w.y));
 float bay=1.-smoothstep(.23,.38,abs(w.x-.5));
 office+=tungsten*(.01+occupied*1.18)*transom*bay*(.17+.49*room);
 office+=tungsten*.31*occupied*pow(w.y,3.);
 // A few shops sit behind the dark upper offices. Counters, chairs
 // and pendant lights move on separate depth planes behind the glazing.
 if(stageStyle<1.5&&roomId.y<7.){
   float block=floor(f.x/4.);
   float shop=cell(vec2(block+4.,roomId.y+30.23));
   float lit=smoothstep(.38,.83,shop);
   if(roomId.y==5.)lit=.22+.64*step(6.,f.x)*step(f.x,18.);
   if(roomId.y==6.)lit*=.58;
   vec3 warm=vec3(.96,.438,.153);
   vec2 wall=vec2(f.x,w.y)+ray*.57;
   vec2 front=vec2(f.x,w.y)+ray*.18;
   float z=fract(.5*wall.x+row)-.5;
   float lineAA=min(.5,fwidth(wall.x)*1.5);
   float timber=.75+.25*smoothstep(.012,.081+lineAA,abs(fract(wall.x*2.4+row)-.5));
   float pool=exp(-6.*z*z-3.*(wall.y-.45)*(wall.y-.45));
   float inRoom=smoothstep(.02,.12,wall.y)*(1.-smoothstep(.84,.89,wall.y));
   vec3 interior=warm*(.074+.37*pool)*inRoom*timber;
   float bulb=.49+.18*shop;
   float stem=1.-smoothstep(.001,.019+lineAA*.23,abs(z));
   float cord=stem*smoothstep(bulb-.04,bulb,wall.y);
   float spot=exp(-132.*z*z-450.*(wall.y-bulb)*(wall.y-bulb));
   interior*=1.-.8*cord;
   interior+=vec3(1.,.69,.44)*spot*.99;
   float tabletop=.16+.13*row;
   vec2 seat=vec2(fract(front.x*.75+row)-.5,front.y-tabletop);
   float chair=(1.-smoothstep(.129,.169,abs(seat.x)))*(1.-smoothstep(.072,.081,seat.y));
   float counter=1.-smoothstep(-.014,.002,seat.y);
   interior*=1.-.83*max(counter,chair);
   float horizon=1.-smoothstep(.005,.021,abs(seat.y));
   float pelmet=1.-smoothstep(.008,.037,abs(wall.y-.775));
   interior+=warm*(.19*horizon+.41*pelmet);
   float stanchion=1.-smoothstep(.028,.056,abs(fract(front.x*.33)-.33));
   interior*=1.-.9*stanchion;
   office=office*mix(1.,.57,lit)+interior*lit*.62;
 }
 office*=smoothstep(.0,.13,min(w.x,1.-w.x))*.46+.54;
 office*=smoothstep(.0,.12,min(w.y,1.-w.y))*.6+.4;
 // Broad coloured reflections travel from pane to pane with the lens.
 vec3 r=reflect(view,face);
 float streaks=.5+.5*sin(5.*vLocal.x+5.5*r.x+2.8*sin(vLocal.x*1.91)+room*.5);
 float gem=cell(floor(vec2(17.*r.x,8.*r.y)+f*vec2(.87,1.57)));
 float fuzz=smoothstep(.68,.91,gem);
 vec3 cityLight=mix(vec3(.007,.021,.047),vec3(.023,.087,.136),streaks);
 cityLight+=mix(vec3(.012,.054,.118),vec3(.139,.034,.051),row)*fuzz*.42;
 float upper=pow(vPanel.y,6.);
 float spill=smoothstep(.01,.35,1.-w.y);
 // Broad spill from the display's principal layer. Project the current
 // physical pose into the glass and sample a rough mip of its light.
 vec3 onSign=vec3(vLocal.x*.98+r.x*.82,-1.97+8.7*(1.-vPanel.y),.13);
 vec2 uv=.5+(worldToRelief*vec4(onSign,1.)).xy/reliefSize;
 uv+=vec2(.025,.036)*(room-.5);
 float a=textureLod(coverage,uv,5.7).g;
 vec2 edge=abs(uv-.5);
 float field=1.-smoothstep(.45,.54,max(edge.x,edge.y));
 vec3 refl=textureLod(subject,uv,5.7).rgb*a*field;
 vec3 c=cityLight*.39+office*(.73+.69*bayGroup);
 if(roomId.y>6.5&&roomId.x<10.)c+=vec3(.54,.217,.057)*smoothstep(.24,.58,bayGroup)*(.16+.22*room);
 c+=(tint*(.029+.084*streaks)+refl*.345*(.4+.5*streaks))*(.21+.79*spill)*upper;
 c+=tint*(.027+.032*room)*(1.-smoothstep(.0,.05,abs(w.y-.82)))*upper;
 float frame=smoothstep(.018,.043,min(w.x,1.-w.x))*smoothstep(.02,.036,min(w.y,1.-w.y));
 outgoingLight=outgoingLight*.42+c*frame*(stageStyle>1.5?.55:1.);
 float glow=.6;
`

export function buildCabinet(look, angle, clock, relief, portrait = false) {
  const { source, background } = relief
  const root = new THREE.Group(),
    profile = chassis(angle),
    batches = new Map()
  const line = (x, y, d) => profile(x * (portrait ? 0.806 : 1), y, d)
  const shell = illuminate(
    material(look.shell, look.sheen, look.id ? 0.82 : 0.38),
    {},
    look.id ? concreteFinish : metalFinish,
    look.id ? concrete : ''
  )
  const trim = illuminate(material(look.trim, 0.68, 0.27), {}, metalFinish)
  const edge = illuminate(material(0x111621, 0.43, 0.31), {}, metalFinish)
  const brushed = illuminate(material(look.id ? 0xd5b599 : 0x9ab8c4, 0.49, 0.42), {}, metalFinish)
  const diode = new THREE.MeshBasicMaterial({
    color: new THREE.Color(look.led).multiplyScalar(2.46),
    side: THREE.DoubleSide
  })
  const warm = new THREE.MeshBasicMaterial({
    color: new THREE.Color(look.light).multiplyScalar(3.95),
    side: THREE.DoubleSide
  })
  const marker = new THREE.MeshBasicMaterial({
    color: new THREE.Color(3, 0.025, 0.008),
    side: THREE.DoubleSide
  })
  const tint = { value: new THREE.Color(look.led) }
  const principal = source.name === 'silk' || source.name === 'iris' ? 2 : 0
  const { color, data } = source.layers[principal]
  const emitter = relief.root.children[principal]
  const { width: emitterWidth, height: emitterHeight } = emitter.geometry.parameters
  const worldToRelief = { value: new THREE.Matrix4() }
  const physical = { value: 0 }
  root.userData.physical = physical
  const uniforms = {
    physical,
    water: relief.water,
    plate: { value: background?.texture || color },
    hasImage: { value: background ? 1 : 0 },
    photoShadow: { value: background ? 1 : source.photo ? 0.72 : 0 },
    clockPhase: clock,
    stageStyle: { value: look.id },
    tint,
    worldToRelief,
    reliefSize: { value: new THREE.Vector2(emitterWidth, emitterHeight) },
    subject: { value: color },
    coverage: { value: data }
  }
  const count = m => Math.round((1000 * m) / display.pitch)
  const wide = count(span * 2 * (portrait ? 0.806 : 1))
  function panel(mode, w, h) {
    const extra = { ...uniforms, surfaceMode: { value: mode }, triads: { value: new THREE.Vector2(w, h) } }
    return illuminate(
      material(look.room, mode ? 0.23 : 0.05, mode ? 0.43 : 0.64),
      extra,
      ledBody,
      ledShader
    )
  }
  const wall = panel(0, wide, count(height))
  const ceiling = panel(1, wide, count(recess))
  const sides = panel(1, count(recess), count(height))
  const glass = illuminate(material(look.glass, 0.76, 0.16), uniforms, glassFragment, glassSetup)
  function batch(mat, geometry) {
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat).push(geometry)
  }
  function strip(mat, profile, x0 = -outer, x1 = outer, res = 80) {
    batch(
      mat,
      shape(
        profile.map(
          ([y, d]) =>
            u =>
              line(x0 + (x1 - x0) * u, y, d)
        ),
        res
      )
    )
  }
  function band(mat, y0, y1, d, x0, x1, res) {
    strip(
      mat,
      [
        [y0, d],
        [y1, d]
      ],
      x0,
      x1,
      res
    )
  }
  function rail(mat, y0, y1, d, width = 0.17, bevel = 0.022) {
    strip(mat, [
      [y0, d - width],
      [y0, d - bevel],
      [y0 + 0.4 * bevel, d - 0.24 * bevel],
      [y0 + bevel, d],
      [y1 - bevel, d],
      [y1 - 0.4 * bevel, d - 0.24 * bevel],
      [y1, d - bevel],
      [y1, d - width]
    ])
  }
  // The lit faces retreat behind a closed, shadow-receiving box.
  band(wall, -half, half, -recess, -span, span, 100)
  strip(
    ceiling,
    [
      [half, -recess],
      [half, 0.008]
    ],
    -span,
    span
  )
  strip(
    ceiling,
    [
      [-half, 0.008],
      [-half, -recess]
    ],
    -span,
    span
  )
  for (const side of [-1, 1]) {
    const x = side * span
    batch(
      sides,
      shape([u => line(x, -half, -recess + u * recess), u => line(x, half, -recess + u * recess)], 2)
    )
    band(trim, -half - 0.16, half + 0.16, 0.04, Math.min(x, outer * side), Math.max(x, outer * side), 1)
    band(diode, -half, half, 0.043, x - 0.009, x + 0.009, 1)
    batch(
      shell,
      shape(
        [
          u => line(side * outer, -half - 0.29, -1.85 + u * 1.92),
          u => line(side * outer, half + 0.34, -1.85 + u * 1.92)
        ],
        2
      )
    )
  }
  for (const side of [-1, 1]) {
    const y = half * side
    const bandAt = (m, a, b, d) =>
      band(m, Math.min(y + side * a, y + side * b), Math.max(y + side * a, y + side * b), d)
    bandAt(diode, 0.001, 0.029, 0.018)
    bandAt(edge, 0.029, 0.061, 0.016)
    rail(
      trim,
      Math.min(y + side * 0.06, y + side * 0.187),
      Math.max(y + side * 0.06, y + side * 0.187),
      0.105,
      0.28,
      0.024
    )
    bandAt(brushed, 0.065, 0.08, 0.108)
    bandAt(edge, 0.186, 0.222, 0.042)
  }
  function box(m, x, y, z, w, h, d) {
    batch(m, new THREE.BoxGeometry(w, h, d).translate(x, y, z))
  }
  // The parapet hides a louvred service shed and safety railing. Its
  // heights stay below the transport controls in a landscape composition.
  if (look.id !== 2) {
    const top = half + 0.43
    const s = portrait ? 0.83 : 1
    const plant = (m, x, y, z, w, h, d) => box(m, x * s, top + y, z - 2.61, w * s, h, d)
    plant(shell, -0.67, 0.195, 0, 2.64, 0.584, 0.93)
    plant(trim, -0.67, 0.493, 0, 2.72, 0.045, 1.01)
    plant(edge, -0.79, 0.229, 0.47, 1.97, 0.36, 0.018)
    for (let i = 0; i < 6; i++) plant(trim, -0.79, 0.097 + i * 0.053, 0.497, 1.93, 0.022, 0.025)
    plant(edge, -1.21, 0.572, 0, 1.04, 0.13, 0.53)
    plant(shell, -1.21, 0.653, 0, 1.18, 0.031, 0.63)
    for (let i = 0; i < 9; i++) {
      plant(trim, 0.22 + 0.241 * i, 0.192, -1.19, 0.017, 0.518, 0.019)
    }
    plant(brushed, 1.18, 0.45, -1.19, 1.953, 0.022, 0.025)
    plant(trim, 1.18, 0.311, -1.19, 1.953, 0.02, 0.017)
    plant(edge, -1.59, 0.74, 0, 0.024, 0.31, 0.024)
    if (look.id === 0) plant(marker, -1.59, 0.918, 0, 0.047, 0.042, 0.047)
  }
  // Roof coping, rain groove and projection above the glazing.
  rail(shell, half + 0.205, half + 0.344, 0.145, 1.89, 0.028)
  rail(trim, half + 0.335, half + 0.4, 0.265, 2.07, 0.014)
  band(edge, half + 0.394, half + 0.427, 0.2)
  band(shell, half + 0.414, half + 0.5, -0.025)
  rail(shell, -half - 0.55, -half - 0.21, 0.14, 1.82, 0.047)
  band(trim, -half - 0.48, -half - 0.468, 0.145)
  band(diode, -half - 0.535, -half - 0.516, 0.114)
  rail(edge, -half - 0.72, -half - 0.55, 0.01, 1.12, 0.018)
  const base = -half - 0.65
  band(glass, base - 8.8, base, -0.282, -outer + 0.04, outer - 0.04)
  for (let j = 0; j < 8; j++) {
    const y = base - 1.1 * j - 0.01
    rail(shell, y - 0.114, y - 0.002, -0.14, 0.23, 0.013)
    band(trim, y - 0.07, y - 0.062, -0.13)
  }
  for (let i = -12; i <= 12; i++) {
    const x = (i * (outer - 0.06)) / 12
    const width = i === 0 ? 0.055 : 0.016
    band(edge, base - 8.8, base, -0.18, x - width, x + width, 1)
    band(trim, base - 8.8, base, -0.161, x - width, x - width + 0.013, 1)
  }
  // Recessed downlights and retaining clips just under the display.
  for (let i = -10; i <= 10; i++) {
    const x = 0.65 * i
    band(edge, base + 0.141, base + 0.179, 0.148, x - 0.096, x + 0.096, 1)
    band(warm, base + 0.145, base + 0.163, 0.15, x - 0.032, x + 0.032, 1)
    if (i % 2 === 0) {
      band(trim, base + 0.192, base + 0.217, 0.151, x - 0.023, x + 0.023, 1)
      band(brushed, base + 0.212, base + 0.217, 0.153, x - 0.023, x + 0.023, 1)
    }
  }
  for (const [mat, parts] of batches) {
    const mesh = new THREE.Mesh(parts.length === 1 ? parts[0] : mergeGeometries(parts), mat)
    if (parts.length > 1) parts.forEach(g => g.dispose())
    if (mat === glass || mat === wall || mat === ceiling || mat === sides)
      mesh.onBeforeRender = () => worldToRelief.value.copy(emitter.matrixWorld).invert()
    mesh.receiveShadow = true
    mesh.name =
      mat === wall
        ? 'LED • L / R'
        : mat === ceiling || mat === sides
          ? 'Alcove'
          : mat === glass
            ? 'Curtain'
            : 'Cabinet'
    root.add(mesh)
  }
  return root
}
