import * as THREE from 'three'
import { chassis, span, height as cabinetHeight } from './cabinet.js'
import { cropEdges, edgeColors } from './fields.js'
import { pictureWindow, lipScale } from './rig.js'
import { asset } from './assets.js'
const loader = new THREE.TextureLoader()
export const kits = {
  silk: ['silk-back', 'silk-tail', 'silk', 'silk-fin'],
  iris: ['iris-outer', 'iris-middle', 'iris', 'iris-heart'],
  frame: ['frame-body', 'frame']
}
function configure(tex, rgb) {
  if (rgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}
function textureFrom(bytes, w, h, rgb) {
  const tex = new THREE.DataTexture(bytes, w, h, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.flipY = true
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipMapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return configure(tex, rgb)
}
export function photoSource(photo) {
  const { width: w, height: h, fields } = photo
  return {
    name: 'photo',
    aspect: w / h,
    layers: [
      {
        color: textureFrom(edgeColors(photo), w, h, true),
        data: textureFrom(fields, w, h, false)
      }
    ],
    photo
  }
}
export async function sampleSource(name) {
  const layers = await Promise.all(
    kits[name].map(async id => {
      const [color, data] = await Promise.all(
        [id + '.webp', id + '-da.png'].map(file => loader.loadAsync(asset('art/' + file)))
      )
      return { color: configure(color, true), data: configure(data, false) }
    })
  )
  return { name, layers, aspect: layers[0].color.image.width / layers[0].color.image.height }
}
export function releaseSource(source) {
  source?.layers.forEach(({ color, data }) => {
    color.dispose()
    data.dispose()
  })
}
export function contacts(photo) {
  return new THREE.Vector4(...(photo ? cropEdges(photo) : [0, 0, 0, 0]))
}
const deform = /* glsl */ `
  #include <displacementmap_vertex>
  vPaper=vec2(.5);
  vGround=uv;
  vField=texture2D(displacementMap,uv).r;
  // A travelling bending wave along the caudal peduncle. The same field
  // drives the shadow camera so the fin never leaves its contact shadow.
  float sweep=1.-smoothstep(.0,.51,uv.x);
  float lobe=smoothstep(.42,.59,uv.y)-.5;
  float wave=sin(uTime*2.-uv.x*8.+lobe*.83);
  transformed.z+=sweep*(wave*.62-.82-.44*cos(uTime))*uTail;
  transformed.x+=uTail*(cos(uTime*2.-uv.x*8.)-.55)*.08*sweep;
  transformed.y+=uTail*sweep*(sin(uTime*2.-uv.x*9.+.8)*.17+lobe*.23*sin(3.*uTime-uv.x*7.));
  // The pelvic fin trails under the curved sill. Move its wet end behind
  // the actual extrusion, independently of the pectoral fin in front.
  if(uRear>.5){
    float pelvic=smoothstep(.106,.229,.5-uv.y)*(1.-smoothstep(.52,.65,uv.x))*smoothstep(.235,.31,uv.x);
    vec3 p=(modelMatrix*vec4(transformed,1.)).xyz;
    float trim=abs(p.x)*uJamb.y/uJamb.x+.13;
    p.z=mix(p.z,trim-.464,pelvic);
    p.y-=pelvic*(.248+.152*cos(uTime*2.-uv.x*4.));
    transformed=(inverse(modelMatrix)*vec4(p,1.)).xyz;
  }
  float fan=smoothstep(.27,.74,1.-uv.y);
  transformed.z+=uFin*fan*.278*sin(uTime*2.+uv.x*4.);
  transformed.y+=uFin*fan*.104*sin(uTime*2.-uv.x*3.);
  // Keep the upper lip on the snout. The lower jaw eases open from a
  // hinge in the cheek and settles when the fish turns towards the lens.
  float breath=(.5-.5*cos(3.*uTime-.22))*(.69+.31*cos(uTime));
  float jaw=uv.y-.49;
  float lip=uFace*smoothstep(.783,.867,uv.x)*exp(-162.*jaw*jaw);
  float lower=1.-smoothstep(-.028,.017,jaw);
  transformed.xy-=lip*lower*breath*vec2(.011,.048);
  vec2 eyeDistance=(uv-vec2(.7346,.56045))*vec2(10.,6.67);
  float pupil=1.-smoothstep(.15,.36,length(eyeDistance));
  transformed.xy+=uFace*pupil*vec2(.014*sin(uTime-.65),.007*cos(2.*uTime));
  vVolume=(modelMatrix*vec4(transformed,1.)).xyz;
  #if defined(CR_PICTURE)
  if(uWrap.x>0.){
    // Single continuous relief for vistas and for the "Use full photo"
    // option. Vertices around the perimeter always stay behind the sill.
    float s=(uv.x*2.-1.)*uWrap.x;
    float phi=min(uWrap.y,abs(s)/.56);
    float run=max(0.,abs(s)-.56*uWrap.y);
    float x=sign(s)*(.56*sin(phi)+run*cos(uWrap.y));
    float z=-.56*(1.-cos(phi))-run*sin(uWrap.y)-.42;
    bool plate=uLip<1.9;
    vec3 wall=vec3(x,(uv.y-.5)*(plate?${(cabinetHeight * lipScale).toFixed(2)}:${cabinetHeight.toFixed(2)}),z);
    vec3 designEye=plate?uEye:vec3(0.,-1.78,15.6);
    float projection=1.-z/designEye.z;
    vec2 projected=designEye.xy+(wall.xy-designEye.xy)/projection;
    if(plate) projected=(projected-uFit.yz)/uFit.x;
    vec2 st=(projected-uLayout.xy)/vec2(uLayout.w*uWrap.z,uLayout.w)/uWrap.w+.5;
    vPaper=st;
    vGround=clamp(st,.0,1.);
    vField=texture2D(displacementMap,vGround).r;
    float margin=min(min(uv.y,1.-uv.y),min(uv.x,1.-uv.x));
    float border=smoothstep(0.,.18,margin);
    float edge=max(abs(st.x-.5),abs(st.y-.5));
    float lift=displacementScale*(vField-.48)*.47+.14+.36*uLayout.z;
    lift*=border*(1.-smoothstep(.43,.615,edge));
    vec3 point=wall+(designEye-wall)*(lift/(designEye.z-z));
    transformed=(inverse(modelMatrix)*vec4(point,1.)).xyz;
    #ifdef USE_MAP
      vMapUv=vGround;
    #endif
    #ifdef USE_NORMALMAP
      vNormalMapUv=vGround;
    #endif
    #ifdef USE_AOMAP
      vAoMapUv=vGround;
    #endif
  }
  #else
  bool plate=uLip<1.9;
  #ifdef CR_CONTACTS
    vPaper=vec2(1.);
  #endif
  if(plate||dot(uEdge,vec4(1.))>.5){
    vec3 p=vVolume;
    float z=uEye.z;
    float t=(z-p.z)/z;
    vec2 q=uEye.xy+(p.xy-uEye.xy)/t;
    #ifdef CR_CONTACTS
      // Only the cropped edge curls into the wall. Pulling a narrow crop
      // out to a distant jamb turns hair into stripes.
      vec4 margin=vec4(uv.x,1.-uv.x,uv.y,1.-uv.y);
      // Sample the matte along the cut, averaging a few neighbouring rows
      // so an isolated strand cannot pull the rest of the outline inwards.
      float wide=smoothstep(.75,1.16,uWrap.z);
      float edgeX=step(.5,uv.x);
      float support=smoothstep(.025,.61,textureLod(alphaMap,vec2(edgeX,uv.y),5.).g);
      float taper=mix(.074,.195,wide);
      float arc=.003+support*taper*pow(abs(uv.y-.475)*1.9,2.);
      float cut=min(margin.x+1.-uEdge.x,margin.y+1.-uEdge.y)-arc;
      float crown=margin.w+1.-uEdge.w-.012-.112*pow(abs(uv.x-.5)*2.,2.);
      vPaper.y=smoothstep(.0,.026,min(cut,crown));
      float side=1.-smoothstep(-.006,mix(.082,.162,wide),cut);
      // A shallow return gives the shoulder a rounded silhouette at the
      // largest orbit. Keep its tip local even with a very narrow lens.
      float shoulder=1.-smoothstep(.016,mix(.152,.269,wide),cut);
      q.y-=mix(.125,.218,wide)*side*smoothstep(.57,.856,uv.y);
      float curveY=uv.y-mix(.537,.422,wide);
      q.x+=(uEdge.y-uEdge.x)*shoulder*(.148+.136*cos(curveY*9.15));
      float top=1.-smoothstep(.0,.132,crown);
      // At an oblique eye the cropped shoulder may reach the end of
      // a wall. Turn that margin under the metal side, without pulling
      // any part of a narrow composition toward the post.
      if(!plate && wide>0.){
        float dir=sign(q.x);
        float az=uEye.x+(dir*uJamb.x-uEye.x)*z/(z-uJamb.y);
        float room=dir*(az-q.x);
        float atSide=dir<0.?uEdge.x:uEdge.y;
        float affected=wide*atSide*(1.-smoothstep(.12,.36,cut));
        side=max(side,affected*(1.-smoothstep(.0,.35,room)));
        vPaper.y*=1.-affected*(1.-smoothstep(.0,.068,room));
      }
    #endif
    // Fit *before* curling into the recess. Otherwise a shoulder aimed
    // at a distant part of the original wall can end up behind the new one.
    if(plate) q=q*uFit.x+uFit.yz;
    float slope=(uJamb.y+.012)/uJamb.x*sign(q.x);
    float denom=max(1.,z+slope*(q.x-uEye.x));
    float face=(z-slope*uEye.x)/denom;
    float reach=face+.58/denom;
    #ifdef CR_CONTACTS
      float rail=uEye.y+(-uLip-uEye.y)/reach;
      float heel=(1.-smoothstep(.0,.173,uv.y))*uEdge.z;
      if(plate) q.y=mix(q.y,min(q.y,rail-.08),heel);
      else q.y+=heel*clamp(rail-.10-q.y,-.54,0.);
      float bottom=(1.-smoothstep(.0,.43,q.y-rail))*uEdge.z;
      float roll=max(max(bottom,heel),max(top,side));
      vPaper.x=1.-.48*smoothstep(.32,1.,roll);
      t=mix(t,reach,roll);
    #endif
    if (plate) {
      // Keep intact contours ahead of the solid wall or lip. Travel only
      // along the design ray, preserving the shape measured by the probe.
      vec2 onFace=uEye.xy+face*(q-uEye.xy);
      float head=smoothstep(uLip-.30,uLip-.095,onFace.y);
      float flank=smoothstep(uJamb.x-.47,uJamb.x-.15,abs(onFace.x));
      float base=smoothstep(uLip-.25,uLip-.055,-onFace.y)*(1.-uEdge.z)*(1.-uRear);
      float rim=max(max(head,flank),base);
      t=min(t,face+mix(.91,-.59,rim)/denom);
    }
    p=uEye+t*vec3(q-uEye.xy,-z);
    transformed=(inverse(modelMatrix)*vec4(p,1.)).xyz;
    if(plate)vVolume=p;
  }
  #endif
`
// A height step inside the mask may connect two unrelated surfaces.
// Cull the connecting facets in both render passes, leaving smooth slopes.
const cliffs = /* glsl */ `
  #ifdef CR_CONTACTS
    diffuseColor.a*=vPaper.y;
  #endif
  #ifdef CR_SOFT
    // Blend only through the matte's narrow transition.
    // Coverage below one byte should never write to the depth buffer.
    float coverage=clamp((diffuseColor.a-.014)*1.033,0.,1.);
    if(coverage<=.004)discard;
  #elif defined(ALPHA_TO_COVERAGE)
    // Center four-sample edge coverage on the exact shadow threshold.
    // The non-MSAA physical projection keeps the original hard cut.
    float halfWidth=uMultisample?clamp(fwidth(diffuseColor.a)*.62,.025,.5):.00001;
    float coverage=smoothstep(alphaTest-halfWidth,alphaTest+halfWidth,diffuseColor.a);
    if(coverage<=0.)discard;
  #else
    #include <alphatest_fragment>
  #endif
  vec2 dx=vec2(uTexel,0.),dy=dx.yx;
  vec2 dz=vec2(texture2D(uField,vGround+dx).r-texture2D(uField,vGround-dx).r,
               texture2D(uField,vGround+dy).r-texture2D(uField,vGround-dy).r);
  float actual=texture2D(uField,vGround).r;
  if(uWrap.x<=0. && length(dz)>uCliff && abs(actual-vField)>uCliff*.21) discard;
`
function configureSurface(material, layer, photo, segments, beauty) {
  const extras = {
    uWrap: layer.wrap,
    uLayout: layer.layout,
    uEye: layer.eye,
    uEdge: layer.edge,
    uJamb: layer.jamb,
    uLip: layer.lip,
    uFit: layer.placement,
    uField: { value: layer.depth.texture },
    uTime: layer.clock,
    uTexel: { value: 1 / segments },
    uCliff: { value: photo ? 0.155 : 0.235 },
    uMultisample: layer.multisample,
    uFace: { value: layer.face },
    uTail: { value: layer.tail },
    uFin: { value: layer.fin },
    uRear: { value: layer.rear },
    uWater: layer.water,
    uDirect: { value: photo ? 0.71 : 0.77 }
  }
  if (photo) {
    material.defines = { ...material.defines, [layer.full ? 'CR_PICTURE' : 'CR_CONTACTS']: 1 }
    if (beauty && !layer.full) material.defines.CR_SOFT = 1
  }
  material.customProgramCacheKey = () => (beauty ? 'relief.2' : 'caster.2')
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, extras)
    const common =
      'uniform vec4 uWrap; uniform vec4 uLayout; varying vec2 vPaper, vGround; varying float vField; varying vec3 vVolume;\n'
    shader.vertexShader =
      common +
      '#ifdef CR_CONTACTS\nuniform sampler2D alphaMap;\n#endif\n' +
      'uniform vec3 uEye;uniform vec3 uFit;uniform vec4 uEdge;uniform vec2 uJamb;uniform float uLip,uTime,uTail,uFin,uFace,uRear;\n' +
      shader.vertexShader.replace('#include <displacementmap_vertex>', deform)
    shader.fragmentShader =
      common +
      'uniform sampler2D uField; uniform bool uMultisample; uniform float uTexel,uCliff,uDirect,uTime,uWater,uFace;\n' +
      shader.fragmentShader.replace('#include <alphatest_fragment>', cliffs)
    if (beauty) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
          #include <map_fragment>
          // The separate green mask carries coverage in both render paths.
          // Transparent PNGs would otherwise multiply it by itself here.
          diffuseColor.a=opacity;
          #ifdef CR_PICTURE
          if(uWrap.x>0.){
            // Fill beyond the safe picture rectangle with defocused edge
            // colours. The original stays inside at its natural aspect.
            vec2 distance=abs(vPaper-.5);
            float border=length(pow(2.*distance,vec2(2.)));
            float edge=smoothstep(.82,1.01,border);
            // Fold the low frequencies back from the perimeter. A
            // clamped column here produced streaks across tall portraits.
            vec2 haze=.5+vec2(.418,.346)*sin((vPaper-.5)*vec2(3.03,2.36));
            vec3 sides=textureLod(map,haze,7.32).rgb;
            float surround=smoothstep(.46,1.35,max(distance.x,distance.y));
            sides=mix(sides*.39,vec3(.019,.045,.062),.32+.54*surround);
            diffuseColor.rgb=mix(diffuseColor.rgb,sides,edge);
          }
          #endif
        `
        )
        .replace(
          '#include <normal_fragment_maps>',
          THREE.ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv ).xyz', 'vNormalMapUv ).gba')
        )
        .replace(
          '#include <opaque_fragment>',
          `
          vec3 lens=normalize(vViewPosition);
          float grazing=pow(1.-clamp(dot(lens,normal),.0,1.),2.4);
          float softbox=pow(max(dot(normal,normalize(lens+vec3(-.68,.88,.24))),0.),42.);
          outgoingLight=outgoingLight*.48 + diffuseColor.rgb*(uDirect-.054)*(.83+.17*texture2D(aoMap,vGround).r);
          outgoingLight+=vec3(.042,.125,.18)*grazing+vec3(.116,.158,.18)*softbox;
          #ifdef CR_CONTACTS
            outgoingLight*=vPaper.x;
          #endif
          if(uWater>.5){
            // The part of the body still inside the tank picks up the
            // blue bounce. Caustics travel through world space over folds.
            float immersed=1.-smoothstep(-.78,1.9,vVolume.z);
            vec2 cell=vVolume.xy*vec2(4.1,4.9)+vVolume.z*vec2(1.13,.72);
            vec2 tide=cell+vec2(cos(cell.y*.8+uTime),sin(cell.x*.73-uTime));
            float wave=sin(tide.x+.27*tide.y)+.68*cos(tide.y+.52*tide.x-uTime)+.36*cos(2.11*tide.y+uTime);
            float caustic=.027/(.032+wave*wave);
            float glint=pow(max(0.,dot(normal,normalize(vec3(.61*sin(uTime),.62,.79)))),10.);
            outgoingLight*=mix(vec3(1.),vec3(.66,.83,.98),immersed);
            outgoingLight+=immersed*vec3(.002,.008,.024);
            outgoingLight+=vec3(.075,.148,.19)*caustic*(.054+.42*immersed+.33*glint);
            outgoingLight+=vec3(.089,.069,.036)*glint;
          }
          if(uFace>.5){
            // The reflected light bank slides across the cornea as the
            // eye turns. Keep the dark pupil clear of the body's sheen.
            vec2 iris=(vGround-vec2(.7346,.56045))/vec2(.0294,.04575);
            float dome=1.-smoothstep(.77,1.,length(iris));
            vec2 sight=normalize(cameraPosition-vVolume).xy;
            vec2 catchlight=iris-vec2(-.136,.43)-sight*vec2(.48,.27);
            catchlight.y+=.41*catchlight.x*catchlight.x-.19*catchlight.x;
            float gleam=exp(-dot(catchlight*catchlight,vec2(30.,116.)));
            vec3 eye=diffuseColor.rgb*.84+vec3(1.28,1.55,1.72)*gleam;
            outgoingLight=mix(outgoingLight,eye,dome);
          }
          #include <opaque_fragment>
          #if defined(ALPHA_TO_COVERAGE) || defined(CR_SOFT)
            gl_FragColor.a=coverage;
          #else
            gl_FragColor.a=.38;
          #endif
        `
        )
    }
  }
}

export function buildSubject(source, filters, mobile, clock) {
  const root = new THREE.Group()
  const mouth = new THREE.Vector3()
  const { name, layers, aspect } = source
  const isPhoto = name === 'photo'
  const water = { value: 0 }
  const grid = mobile ? 128 : 256
  const wrap = { value: new THREE.Vector4(0, 0, aspect, 0) },
    layout = { value: new THREE.Vector4() }
  const eye = { value: new THREE.Vector3(0, -2, 12) },
    edge = { value: contacts(source.photo) },
    jamb = { value: new THREE.Vector2() },
    lip = { value: 1.95 },
    placement = { value: new THREE.Vector3(1, 0, 0) }
  const w = Math.min(isPhoto ? 5.8 : 6.02, (isPhoto ? 3.65 : 4.42) * aspect)
  const h = w / aspect
  const geo = new THREE.PlaneGeometry(w, h, grid, grid)
  const items = layers.map(({ color, data }, i) => {
    const { depth, surface } = filters.relief(data, mobile)
    const layer = {
      depth,
      surface,
      clock,
      water,
      edge,
      jamb,
      lip,
      placement,
      eye,
      wrap,
      layout,
      multisample: { value: false },
      full: source.photo?.picture,
      face: name === 'silk' && i === 2 ? 1 : 0,
      tail: name === 'silk' && i < 3 ? 1 : 0,
      rear: name === 'silk' && i === 0 ? 1 : 0,
      fin: name === 'silk' && i === 3 ? 1 : 0
    }
    const options = {
      displacementMap: depth.texture,
      displacementScale: 1,
      displacementBias: 0,
      alphaMap: data,
      alphaTest: 0.5,
      side: THREE.DoubleSide
    }
    const material = new THREE.MeshStandardMaterial({
      ...options,
      map: color,
      roughness: isPhoto ? 0.71 : 0.46,
      metalness: 0.025,
      normalMap: surface.texture,
      normalScale: new THREE.Vector2(0.7, 0.7),
      aoMap: surface.texture,
      aoMapIntensity: 0.77,
      envMapIntensity: 0.47
    })
    // Coverage consumes the fragment alpha before blending. Keep the RGB
    // opaque and apply the selective bloom weight only on the alpha write.
    if (isPhoto && !source.photo.picture)
      Object.assign(material, {
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ConstantAlphaFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        blendAlpha: 0.38
      })
    else if (!mobile)
      Object.assign(material, {
        alphaToCoverage: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ConstantAlphaFactor,
        blendDstAlpha: THREE.ZeroFactor,
        blendAlpha: 0.38
      })
    const mesh = new THREE.Mesh(geo, material)
    // The rim must blend over the already lit cabinet, including in
    // the off-screen design-eye pass. Unlit sky otherwise leaks through.
    if (isPhoto && !source.photo.picture) mesh.renderOrder = 8
    mesh.onBeforeRender = renderer => {
      layer.multisample.value = (renderer.getRenderTarget()?.samples ?? 0) > 1
    }
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      ...options,
      depthPacking: THREE.RGBADepthPacking
    })
    configureSurface(material, layer, isPhoto, grid, true)
    configureSurface(mesh.customDepthMaterial, layer, isPhoto, grid, false)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    root.add(mesh)
    return { ...layer, mesh }
  })
  let background = null
  if (isPhoto && source.photo.background && !source.photo.alpha) {
    const { color, width, height } = source.photo
    const original = textureFrom(color, width, height, true)
    try {
      background = filters.inpaint(original, layers[0].data)
    } finally {
      original.dispose()
    }
  }
  // Multiple cropped edges cannot meet on distant rails. Inset the
  // original aspect instead, with the focal point still on the crease.
  const inset =
    isPhoto &&
    !source.photo.picture &&
    !!(edge.value.x * edge.value.y || edge.value.w * (edge.value.x + edge.value.y))
  function pose(state, t, portrait = false, physical = false) {
    const [border, , rear] = chassis(state.angle)(span * (portrait ? 0.806 : 1), 0)
    placement.value.set(1, 0, 0)
    lip.value = 1.95 * (physical ? lipScale : 1)
    jamb.value.set(border + 0.017, rear - 0.012)
    if (source.photo?.picture) {
      wrap.value.set(
        span * (portrait ? 0.806 : 1),
        ((180 - state.angle) * Math.PI) / 360,
        aspect,
        state.scale
      )
      const box = pictureWindow(aspect)
      layout.value.set(state.x, state.y + box.y, state.breakout, box.height)
    }
    const lift = Math.cos(t)
    const travel = 0.5 + 0.5 * lift
    const amplitude = (name === 'silk' ? 2.85 : isPhoto ? 1.19 : 1.95) * state.relief
    const push = state.breakout
    for (const { mesh } of items) {
      for (const m of [mesh.material, mesh.customDepthMaterial]) {
        m.displacementScale = amplitude
        m.displacementBias = -amplitude * 0.5
      }
      mesh.material.normalScale?.setScalar(0.67 * state.relief)
    }
    const fish = name === 'silk'
    const framing = fish && !physical ? 0.85 : 1
    const focus = source.photo?.focus ?? [0, 0, 1]
    const size =
      (fish ? framing : 0.99) *
      (inset ? 0.785 : isPhoto && !source.photo.picture && aspect < 0.83 ? 1.073 : 1) *
      state.scale *
      focus[2] *
      (fish ? (portrait ? 0.995 + 0.039 * travel : 0.868 + 0.157 * travel) : 0.955 + 0.065 * travel)
    items.forEach(({ mesh }) => mesh.position.set(-w * focus[0], -h * focus[1], 0))
    // Keep the fin projection and shadow depth when making room for the signs.
    root.scale.set(size, size, size / framing)
    const hover = inset ? 0.035 : 0.1
    root.position.set(
      state.x + (fish ? (portrait ? 0.215 : 0.345) : 0.08) * Math.sin(t),
      state.y +
        (fish
          ? (physical ? -0.53 : -0.67) - 0.26 * travel
          : inset
            ? -0.25
            : -0.33 - 0.255 * edge.value.z + 0.16 * edge.value.w) +
        hover * Math.sin(t + 0.35),
      -1.02 +
        push *
          (fish
            ? portrait
              ? 1.24 + 1.225 * travel
              : 0.61 + 1.86 * travel
            : isPhoto
              ? inset
                ? 0.58 + 0.39 * travel
                : 1.08 + 1.27 * travel
              : 1.17 + 0.84 * travel)
    )
    root.rotation.set(
      0.06 * Math.cos(t),
      (fish ? 0.12 : 0.19) * Math.sin(t + 0.4) + (isPhoto ? (0.35 * state.yaw * Math.PI) / 180 : 0),
      (fish ? 0.068 : 0.01) + 0.065 * Math.sin(t - 0.9)
    )
    if (fish) {
      root.updateMatrixWorld()
      mouth.set(2.16, -0.024, 0.415 * amplitude).applyMatrix4(root.matrixWorld)
    }
  }
  function dispose() {
    for (const { mesh, depth, surface } of items) {
      mesh.material.dispose()
      mesh.customDepthMaterial.dispose()
      depth.dispose()
      surface.dispose()
    }
    background?.dispose()
    geo.dispose()
    releaseSource(source)
  }
  return {
    root,
    pose,
    dispose,
    background,
    source,
    water,
    grid,
    eye: eye.value,
    jamb: jamb.value,
    placement: placement.value,
    mouth
  }
}
