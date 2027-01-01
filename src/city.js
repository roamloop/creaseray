import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { disposeGroup } from './cabinet.js'

export function randomSeries(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const skyShader = /* glsl */ `
 varying vec3 ray;
 uniform vec3 horizon,zenith;
 uniform float stageStyle;
 void main(){
   vec3 dir=normalize(ray);
   float x=dir.x,y=dir.y;
   float v=1.-smoothstep(-.26,.84,y);
   vec3 c=mix(zenith,horizon,pow(v,1.58));
   float warm=exp(-dot(dir.xy-vec2(-.29,.23),dir.xy-vec2(-.29,.23))*7.);
   c+=warm*(stageStyle<.5?vec3(.037,.003,.032):vec3(.26,.136,.062));
   gl_FragColor=vec4(c,0.);
 }
`
const towersShader = /* glsl */ `
 varying vec3 p,n;
 uniform float stageStyle;
 uniform vec3 fogTone;
 float random(vec2 v){return fract(sin(dot(v,vec2(133.7,19.36)))*5367.54);}
 void main(){
   float day=stageStyle<.5?0.:1.;
   float front=abs(n.z);
   float id=floor(mix(p.x,p.z,front)*2.);
   float signId=random(vec2(id,25.4));
   float col=mix(p.z,p.x,front);
   float pane=.275+signId*.18;
   float floorH=.65+.32*signId;
   vec2 tile=vec2(col/pane,p.y/floorH+.14);
   vec2 q=fract(tile),d=abs(q-.5);
   vec2 grid=floor(tile);
   float seed=random(grid+vec2(id,71.3));
   float floorId=random(vec2(grid.y,id));
   float floorBank=random(vec2(floor(grid.x/4.),grid.y+id));
   float light=step(.63+floorId*.28-floorBank*.29,seed);
   float service=step(.77,random(vec2(floor(grid.y/2.),id+12.3)));
   float blinds=step(.45,floorBank)*step(.56,seed);
   vec3 unlit=vec3(.008,.013,.029);
   vec3 base=mix(unlit,vec3(.14,.14,.17),day);
   base*=.24+.68*signId;
   float wall=step(.47,abs(n.y));
   vec3 win=mix(vec3(.017,.047,.086),vec3(.155,.124,.15),day);
   win*=.12+.72*floorId+.06*seed;
   vec3 tungsten=mix(vec3(.29,.485,.679),vec3(1.2,.66,.28),step(.43,floorId));
   float blind=step(.66+.19*seed,q.y);
   win+=vec3(.09,.18,.27)*.29*smoothstep(-.5,6.,p.y)*(.31+.4*sin(col*.94+floorId));
   win*=1.-.19*blinds*step(.4,fract(8.*q.y));
   win+=tungsten*(.018+.22*seed*seed)*light*(.15+.85*smoothstep(.3,.9,q.y));
   win+=tungsten*light*blind*(.215+seed*.29)*step(.23,q.x);
   win+=tungsten*step(.94,seed)*step(.75,floorId)*1.28;
   vec2 margin=vec2(.34+.105*signId,.215+.162*signId);
   float mask=(1.-smoothstep(margin.x,margin.x+.036,d.x))*(1.-smoothstep(margin.y,margin.y+.03,d.y));
   float column=step(.085,fract(col/(pane*7.)));
   float beams=step(.032,fract((p.y+.096)/3.88));
   float arch=step(.55,signId);
   mask*=1.-service*(1.-step(.8,q.y));
   float slab=1.-smoothstep(.008,.053,abs(q.y-.14));
   vec3 c=mix(base,win,mask*column*beams*(1.-wall));
   c+=vec3(.073,.062,.047)*slab*arch*(.22+floorBank);
   c+=vec3(.065,.034,.012)*service*slab*step(.4,seed);
   if(day<.5){
     // Pooled light at the mounting rails plus a narrow reflection
     // broken up by mullions and individual units of tinted glass.
     vec2 near=vec2(abs(p.x)-9.43,p.y+.35);
     vec3 neon=p.x>0.?vec3(.83,.065,.029):vec3(.98,.012,.126);
     if(p.x<0.)near.x+=1.49;
     float spread=exp(-abs(near.x)*1.48-max(0.,abs(near.y)-1.)*1.9-abs(p.z+8.08)*.79);
     float flare=exp(-9.*abs(near.x+.37+.14*floorId)-.33*abs(near.y));
     float blue=exp(-.92*abs(abs(p.x)-10.18)-.76*abs(p.y+1.76)-abs(p.z+8.)*.91);
     c+=(neon*(.237*spread+.51*flare*mask*column)+vec3(.01,.046,.23)*blue)*(.29+.75*seed);
   }else{
     // The west-facing return catches the last light above the plaza.
     float sun=smoothstep(.3,7.,p.y+.38*p.x+1.5)*(1.-front);
     c+=sun*vec3(.41,.146,.051)*(.32+.51*mask);
   }
   c+=vec3(.04,.052,.065)*step(.979,q.y)*step(.6,signId);
   c*=.62+.38*front;
   float fog=smoothstep(9.,73.,length(cameraPosition-p));
   gl_FragColor=vec4(mix(c,fogTone,fog*.76),.65);
 }
`
function signTexture(text, color, horizontal = false) {
  const canvas = document.createElement('canvas')
  canvas.width = horizontal ? 1024 : 168
  canvas.height = horizontal ? 180 : 640
  const ctx = canvas.getContext('2d')
  const blade = !horizontal && text.length === 2
  ctx.fillStyle = blade ? '#151119' : '#0b101e'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineWidth = horizontal ? 6 : 4
  ctx.strokeStyle = color
  if (blade) {
    ctx.beginPath()
    ctx.roundRect(12, 10, 144, 620, 61)
    ctx.stroke()
    for (const y of [60, 320, 580]) {
      ctx.beginPath()
      ctx.arc(84, y, 6, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else if (horizontal) {
    ctx.fillStyle = color
    for (const x of [28, 696]) ctx.fillRect(x, 86, 300, 6)
    ctx.beginPath()
    ctx.moveTo(21, 15)
    ctx.lineTo(1005, 15)
    ctx.moveTo(21, 164)
    ctx.lineTo(1005, 164)
    ctx.stroke()
  } else ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14)
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (horizontal) {
    ctx.font = 'bold 98px system-ui, sans-serif'
    ctx.fillText(text, 512, 96)
  } else {
    ctx.font = '800 111px system-ui, sans-serif'
    for (let i = 0; i < text.length; i++)
      ctx.fillText(text[i], 84, blade ? 200 + 249 * i : (640 * (i + 0.5)) / text.length)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
// Split rooftop beacons over two offset mechanical cores.
function mast(scene) {
  const bars = [],
    vents = [],
    lamps = []
  const part = (batch, x, y, z, w, h, d) => batch.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
  for (const [x, z, h] of [
    [-0.79, 0, 10],
    [0.54, 0.52, 7.93]
  ]) {
    part(vents, x, h / 2, z, 1.17, h, 1.23)
    for (let y = 0.46; y < h; y += 0.64) part(bars, x, y, z, 1.24, 0.044, 1.29)
    for (const side of [-1, 1]) part(bars, x + side * 0.52, h / 2, z + 0.62, 0.056, h, 0.048)
    part(lamps, x, h - 0.12, z, 1.24, 0.102, 1.31)
    part(bars, x, h + 0.34, z, 0.47, 0.68, 0.47)
    part(bars, x, h + 2.23, z, 0.088, 3.43, 0.088)
    for (const y of [h + 2.5, h + 3.94]) part(lamps, x, y, z, 0.13, 0.15, 0.13)
  }
  for (const [geo, light] of [
    [bars, [0.137, 0.059, 0.048]],
    [lamps, [1.17, 0.058, 0.034]],
    [vents, [0.051, 0.049, 0.081]]
  ]) {
    const mesh = new THREE.Mesh(
      mergeGeometries(geo),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...light) })
    )
    mesh.userData.portraitOnly = true
    mesh.position.set(-1.67, 6.22, -23.91)
    mesh.rotation.y = 0.17
    scene.add(mesh)
    geo.forEach(g => g.dispose())
  }
}
function city(look) {
  const rand = randomSeries(look.id === 1 ? 19128 : 3756),
    root = new THREE.Scene()
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(130, 40, 22),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        horizon: { value: new THREE.Color(look.sky[1]) },
        zenith: { value: new THREE.Color(look.sky[0]) },
        stageStyle: { value: look.id }
      },
      vertexShader:
        'varying vec3 ray;void main(){ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: skyShader
    })
  )
  sky.renderOrder = -20
  root.add(sky)
  if (look.id === 2) return root
  const geo = [],
    aerials = []
  function tower(x, y, z, w, d) {
    const block = new THREE.BoxGeometry(w, y + 24, d)
    block.translate(x, (y - 24) / 2, z)
    geo.push(block)
    if (rand() > 0.26) {
      geo.push(new THREE.BoxGeometry(w * 0.56, 0.84, d * 0.53).translate(x - 0.21, y + 0.415, z - 0.03))
      if (rand() > 0.36) {
        geo.push(new THREE.BoxGeometry(0.036, 2.4, 0.036).translate(x + 0.4, y + 1.59, z))
        aerials.push(new THREE.BoxGeometry(0.074, 0.082, 0.074).translate(x + 0.4, y + 2.8, z))
      }
    }
  }
  for (let row = 0; row < 4; row++) {
    for (let i = -10; i <= 10; i++) {
      const w = 3 + rand() * 3.8
      const x = 7 * i + rand() * 1.3
      const top = rand() * 6 + row * 3.6 + (Math.abs(i) >= 2 ? rand() * 9 : -4)
      tower(x, top, -15 - row * 10 - rand() * 3, w, 4 + rand() * 3)
    }
  }
  tower(-9.9, 2.35, -9.1, 4.25, 4)
  tower(10.8, 3.84, -10.2, 5.1, 4)
  tower(-13.6, 7.38, -6.6, 4.35, 4)
  tower(12.16, 1.82, -3.75, 5.2, 5)
  tower(15, look.id ? 5.05 : 12.75, -16, 4, 6)
  tower(-16, 15, -19, 6, 7)
  tower(-7.1, look.id ? 6.15 : 12.6, -19.85, 4.78, 5.13)
  tower(7.4, look.id ? 8.21 : 14.65, -22.1, 5.6, 6.27)
  tower(3.35, look.id ? 4.15 : 6.47, -19.35, 2.73, 5.38)
  tower(-1.16, 8.83, -26.9, 3.86, 4.37)
  const mat = new THREE.ShaderMaterial({
    uniforms: { fogTone: { value: new THREE.Color(look.fog) }, stageStyle: { value: look.id } },
    vertexShader:
      'varying vec3 p,n;void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: towersShader
  })
  root.add(new THREE.Mesh(mergeGeometries(geo), mat))
  root.add(
    new THREE.Mesh(
      mergeGeometries(aerials),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.013, 0.005) })
    )
  )
  geo.concat(aerials).forEach(g => g.dispose())
  // A stepped escape stair at the return of the east block. Separate
  // landings, handrails and stringers read against the glazed offices.
  const iron = [],
    caps = [],
    fixtures = []
  const bar = (batch, x, y, z, w, h, d, roll = 0) => {
    const g = new THREE.BoxGeometry(w, h, d)
    if (roll) g.rotateZ(roll)
    batch.push(g.translate(x, y, z))
  }
  for (let k = 0; k < 9; k++) {
    const y = -4.8 + k * 0.96
    const face = look.id === 0 ? 8.14 : 8.38
    const side = k % 2 ? 1 : -1
    bar(iron, face, y, -7.87, 1.46, 0.093, 0.59)
    bar(caps, face, y + 0.047, -7.56, 1.47, 0.024, 0.04)
    for (const dx of [-0.68, 0, 0.68]) bar(iron, face + dx, y + 0.21, -7.56, 0.025, 0.42, 0.027)
    bar(caps, face, y + 0.404, -7.56, 1.39, 0.022, 0.033)
    if (k < 8) {
      bar(iron, face, y + 0.49, -7.88, 1.5, 0.079, 0.23, side * 0.689)
      bar(caps, face, y + 0.83, -7.78, 1.5, 0.029, 0.022, side * 0.689)
    }
    if (k === 2 || k === 5 || k === 8) bar(fixtures, face + 0.378, y - 0.071, -7.73, 0.45, 0.027, 0.049)
  }
  for (const x of [7.52, 8.85]) bar(iron, x, -0.9, -7.59, 0.06, 7.87, 0.07)
  // Vertical sun screens on the opposite facade and staggered service
  // decks catch grazing light at distinctly different heights.
  for (let k = 0; k < 12; k++) {
    const x = -11.82 + k * 0.35
    bar(iron, x, -2.35, -7.01, 0.078, 9.23, 0.2)
    bar(caps, x + 0.038, -2.35, -6.91, 0.017, 9.23, 0.06)
  }
  for (const y of [-4.89, -2.53, 0.48, 2.36]) {
    bar(iron, -9.87, y, -6.99, 4.3, 0.186, 0.59)
    bar(caps, -9.87, y + 0.083, -6.69, 4.31, 0.042, 0.05)
    bar(fixtures, -9.6, y - 0.105, -6.82, 3.21, 0.018, 0.025)
  }
  if (look.id === 1) {
    for (let k = 0; k < 13; k++) bar(caps, 13.23 + k * 0.298, 1.8, -12.96, 0.08, 6.3, 0.32)
    for (let k = 0; k < 9; k++) {
      const x = 10.18 + k * 0.616
      bar(iron, x, -1.32, -1.15, 0.083, 6.28, 0.28)
      bar(caps, x - 0.039, -1.32, -1, 0.031, 6.28, 0.062)
    }
    for (let k = 0; k < 3; k++) {
      const y = 2.16 + k * 0.254
      bar(caps, -9.93, y, -6.95, 4.29, 0.081, 0.41)
    }
  }
  for (const [group, c] of [
    [iron, look.id ? [0.067, 0.061, 0.084] : [0.005, 0.009, 0.017]],
    [caps, look.id ? [0.52, 0.266, 0.18] : [0.095, 0.115, 0.155]],
    [fixtures, [1.74, 0.802, 0.323]]
  ]) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) })
    root.add(new THREE.Mesh(mergeGeometries(group), m))
    group.forEach(g => g.dispose())
  }
  function sign(x, y, z, w, h, text, color, yaw = 0, horizontal = false, portrait = null) {
    const t = signTexture(text, color, horizontal)
    const m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.42, 1.42, 1.42) })
    m.userData.localMap = true
    const o = new THREE.Group()
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
    o.add(panel)
    const shell = [],
      rim = [],
      hardware = []
    bar(shell, 0, 0, -0.092, w + 0.058, h + 0.063, 0.178)
    bar(rim, 0, 0, -0.039, w + 0.072, h + 0.082, 0.032)
    const direction = Math.sign(x)
    const reach = horizontal ? 0.53 : 0.91
    for (const side of [-1, 1]) {
      const b = side * h * 0.367
      bar(hardware, 0, b, -0.41, 0.089, 0.086, 0.596)
      bar(hardware, 0.39 * direction, b, -reach, 1.02, 0.085, 0.132)
      bar(rim, 0, b, -0.308, 0.102, 0.025, 0.292)
      if (!horizontal) {
        bar(hardware, w * 0.59 * direction, b, -0.212, w * 0.29, 0.11, 0.487)
        bar(hardware, 0.21 * direction, b - 0.21, -0.511, 0.719, 0.067, 0.089, direction * 0.66)
        bar(rim, w * 0.528 * side, 0, -0.109, 0.019, h * 0.85, 0.035)
      }
    }
    const edge = new THREE.Color(color)
    for (const [parts, tint] of [
      [shell, edge.clone().multiplyScalar(0.039).addScalar(0.003)],
      [hardware, edge.clone().multiplyScalar(0.1).addScalar(0.019)],
      [rim, edge.clone().multiplyScalar(0.438).addScalar(0.02)]
    ]) {
      const material = new THREE.MeshBasicMaterial({ color: tint })
      o.add(new THREE.Mesh(mergeGeometries(parts), material))
      parts.forEach(g => g.dispose())
    }
    o.position.set(x, y, z)
    if (portrait) o.userData.placement = [[x, y], portrait]
    o.rotation.y = yaw
    root.add(o)
  }
  if (!look.id) {
    mast(root)
    sign(-7.69, -0.54, -6.51, 0.76, 3.35, '音楽堂', '#ff2864', 0.43)
    sign(-8.76, -1.33, -6.61, 0.69, 2.58, '映画館', '#30cbff', 0.29)
    sign(-9.16, 1.82, -6.6, 2.61, 0.54, '光　影', '#ff859b', 0.14, true)
    sign(9.53, -0.55, -7.52, 0.805, 2.96, '夜食', '#ff6145', -0.64, false, [7.4, -3.13])
    sign(9.836, -3.334, -7.04, 0.623, 2.2, '珈琲', '#5c95ff', -0.21)
    sign(10.58, 3.42, -7.78, 3.17, 0.588, '青　空', '#3e9adb', -0.13, true)
    sign(14.81, 8.61, -12.76, 2.9, 0.58, '食　堂', '#d76e43', -0.2, true)
  }
  return root
}

// Depth of field outside the hero building. A separate far pass means the
// camera can move past the bokeh without feathering the subject or bezel.
export function skyline(renderer, scene, camera, hdr) {
  const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType
  const raw = new THREE.WebGLRenderTarget(1, 1, { type })
  const lens = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false })
  const aperture = new THREE.Vector2(1, 1)
  const focus = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tex: { value: raw.texture }, aperture: { value: aperture } },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: /* glsl */ `
    uniform sampler2D tex;
    uniform vec2 aperture;
    varying vec2 v;
    void main(){
      vec3 c=vec3(0.);
      float total=0.;
      for(int i=0;i<16;i++){
        float a=float(i)*2.399963;
        vec2 o=vec2(cos(a),sin(a))*sqrt((float(i)+.2)/16.);
        vec3 point=texture2D(tex,v+o*aperture).rgb;
        float weight=1.+.62*dot(point,vec3(.3,.57,.13));
        c+=point*weight;total+=weight;
      }
      gl_FragColor=vec4(c/total,.85);
    }
   `,
      depthTest: false,
      depthWrite: false
    })
  )
  let world
  function stage(look) {
    if (world) disposeGroup(world)
    world = city(look)
  }
  function size(w, h) {
    const ratio = Math.min(0.78, 1136 / Math.max(w, h))
    raw.setSize(Math.round(w * ratio), Math.round(h * ratio))
    lens.setSize(raw.width, raw.height)
    const r = Math.max(0.75, Math.min(w, h) * 0.00212)
    aperture.set(r / w, r / h)
  }
  function draw() {
    const prev = renderer.getRenderTarget()
    const portrait = camera.aspect < 0.82
    for (const obj of world.children) {
      const { portraitOnly, placement } = obj.userData
      if (portraitOnly) obj.visible = portrait
      if (placement) obj.position.set(...placement[+portrait], obj.position.z)
    }
    renderer.setRenderTarget(raw)
    renderer.render(world, camera)
    renderer.setRenderTarget(lens)
    focus.render(renderer)
    renderer.setRenderTarget(prev)
    scene.background = lens.texture
  }
  return {
    stage,
    size,
    draw,
    dispose() {
      if (world) disposeGroup(world)
      raw.dispose()
      lens.dispose()
      focus.material.dispose()
      focus.dispose()
    }
  }
}
