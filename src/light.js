import * as THREE from 'three'
export const looks = {
  night: {
    sky: [0x050817, 0x343964],
    fog: 0x251e49,
    shell: 0x263040,
    trim: 0x445873,
    led: 0x71f4ff,
    room: 0x02688d,
    glass: 0x102138,
    light: 0xffdfc9,
    sun: 0xffede0,
    rim: 0x68deff,
    ground: 0x8ea1be,
    exposure: 1.0,
    sheen: 0.83,
    id: 0
  },
  dusk: {
    sky: [0x393d72, 0xffb998],
    fog: 0xad7480,
    shell: 0xb3a199,
    trim: 0x62515c,
    led: 0xffd8b2,
    room: 0x655d63,
    glass: 0x3a3243,
    light: 0xffe0b0,
    sun: 0xffceb2,
    rim: 0x83b1ff,
    ground: 0xdeb29e,
    exposure: 0.98,
    sheen: 0.38,
    id: 1
  },
  gallery: {
    sky: [0x8b9eae, 0xf2efe4],
    fog: 0xd3d2cc,
    shell: 0xd6d5cf,
    trim: 0x6f706d,
    led: 0xfdf4db,
    room: 0x969993,
    glass: 0x45505a,
    light: 0xfff6d3,
    sun: 0xfff4de,
    rim: 0xf7fcff,
    ground: 0xc2bcbc,
    exposure: 0.94,
    sheen: 0.18,
    id: 2
  }
}

export function createLight(scene, renderer) {
  const key = new THREE.DirectionalLight(0xffefe0, 0.38)
  const rim = new THREE.DirectionalLight(0x8ceeff, 0.34)
  const dome = new THREE.HemisphereLight(0xeaf3ff, 0x93a3ba, 1.16)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -7.2, right: 7.2, bottom: -5.4, top: 5.4, near: 0.2, far: 30 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00036
  key.shadow.normalBias = 0.008
  key.shadow.radius = 3.5
  key.target.position.set(0, 0, -0.54)
  rim.position.set(-3, 2, -5)
  scene.add(key, key.target, rim, dome)
  const gen = new THREE.PMREMGenerator(renderer)
  let env, plaza
  function stage(look) {
    plaza = look.id === 1
    key.color.set(look.sun)
    rim.color.set(look.rim)
    dome.groundColor.set(look.ground)
    dome.intensity = look.id === 0 ? 1.12 : look.id === 1 ? 1.75 : 2.05
    renderer.toneMappingExposure = look.exposure
    // Build a local environment from the sky, the cabinet and the light banks.
    // The curtain wall also samples the animated subject directly every frame.
    const studio = new THREE.Scene()
    studio.background = new THREE.Color(look.sky[1]).multiplyScalar(0.65)
    const plane = new THREE.PlaneGeometry(1, 1)
    function card(x, y, z, w, h, color, power) {
      const obj = new THREE.Mesh(
        plane,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).multiplyScalar(power),
          side: THREE.DoubleSide
        })
      )
      obj.position.set(x, y, z)
      obj.scale.set(w, h, 1)
      obj.lookAt(0, 0, 0)
      studio.add(obj)
    }
    card(0, 5, 0, 10, 9, look.sky[0], 1.75)
    card(1, 1, -4, 8, 3.5, look.led, 1.2)
    card(-4, 1, 0, 1, 7, look.led, 3.5)
    card(3, 2, 1, 1.25, 6, look.light, 2.75)
    card(0, -2, 4, 6, 0.65, look.id === 0 ? 0xbc2452 : look.sky[1], 1.8)
    card(0, 5, 4, 7, 0.38, look.light, 5)
    const next = gen.fromScene(studio, 0.025, 0.1, 30, { size: 64 })
    scene.environment = next.texture
    scene.environmentIntensity = 0.65
    env?.dispose()
    env = next
    plane.dispose()
    studio.children.forEach(o => o.material.dispose())
  }
  function animate(t, photo) {
    if (photo) key.position.set(1.61 * Math.cos(t) + 0.48 * Math.sin(t), 1.25 + 0.143 * Math.cos(t), 10.9)
    else if (plaza)
      key.position.set(-0.87 * Math.cos(t) + 0.23 * Math.sin(t), 0.54 + 0.17 * Math.cos(t), 10.85)
    else key.position.set(2.6 * Math.cos(t) + 0.81 * Math.sin(t), 1.89 + 0.32 * Math.cos(t), 9)
    key.intensity = 0.38 + 0.038 * Math.sin(t - 0.3)
    rim.intensity = 0.36 + 0.055 * Math.cos(t)
  }
  return {
    stage,
    animate,
    dispose() {
      env?.dispose()
      gen.dispose()
      key.shadow.dispose()
    }
  }
}
export const shadowFns = /* glsl */ `
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
  // The return and the sill are close receivers. On the recessed face
  // integrate a much wider light source, without a hard centre sample.
  float lightArea(float radius, float core){
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 p=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
      if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
      float theta=6.283*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      vec2 disk=vec2(cos(theta),sin(theta))*radius;
      float visibility=0.;
      for(int i=0;i<24;i++){
        vec2 off=disk*vec2(.75,1.)*sqrt((float(i)+.5)/24.);
        visibility+=texture2DCompare(directionalShadowMap[0],p.xy+off,p.z-.00043);
        disk=mat2(-.737369,.67549,-.67549,-.737369)*disk;
      }
      if(core==0.)return visibility/24.;
      return mix(visibility/24.,getShadowMask(),core);
    #else
      return 1.;
    #endif
  }
  float lightArea(float radius){return lightArea(radius,.09);}
`
export function illuminate(material, uniforms, fragment, setup = '') {
  // Reuse standard PBR, shadow samplers, light arrays and fog.
  const key = fragment + setup
  material.customProgramCacheKey = () => key
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'varying vec2 vPanel; varying vec3 vLocal;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvPanel=uv;vLocal=position;'
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', shadowFns)
      .replace('void main() {', 'varying vec2 vPanel; varying vec3 vLocal;\n' + setup + '\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        fragment + '\n#include <opaque_fragment>\ngl_FragColor.a=glow;'
      )
  }
  return material
}

// Formwork lines and tie holes share a scale across the interior and
// exterior. Use derivatives to keep small pits quiet while the camera moves.
export const concrete = /* glsl */ `
  float grit(vec2 v){
    vec3 a=fract(v.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float veins(vec2 p){
    vec2 i=floor(p),v=fract(p);v=v*v*(3.-2.*v);
    return mix(mix(grit(i),grit(i+vec2(1.,0.)),v.x),
               mix(grit(i+vec2(0.,1.)),grit(i+vec2(1.)),v.x),v.y);
  }
  float formed(vec2 p){
    vec2 sz=vec2(1.43,1.152),band=p/sz;
    vec2 tile=fract(band);
    vec2 mm=min(tile,1.-tile)*sz;
    float seam=min(mm.x,mm.y);
    float a=min(.028,max(fwidth(p.x),fwidth(p.y)));
    float groove=1.-smoothstep(.003,.009+a,seam);
    float lip=1.-smoothstep(.0,.009+a,abs(seam-.014));
    float r=length(mm-vec2(.194,.176));
    float tie=1.-smoothstep(.012,.019+a,r);
    float edge=1.-smoothstep(.0,.009+a,abs(r-.022));
    float grain=veins(p*78.)-.5;
    float stain=veins(p*vec2(13.8,2.54))-.5;
    float run=veins(p*vec2(2.38,1.1))-.5;
    float pinhole=smoothstep(.794,.91,grain+.5);
    return 1.+.094*(grit(floor(band))-.5)+.108*run+.078*stain+
            (.19*grain-.16*pinhole)*(1.-smoothstep(.006,.023,a))
            +.087*lip-.32*groove-.49*tie+.075*edge;
  }
`
export const ledShader =
  concrete +
  /* glsl */ `
  uniform float clockPhase,stageStyle,hasImage,surfaceMode,physical,water,photoShadow;
  uniform sampler2D plate,coverage;
  uniform mat4 worldToRelief;
  uniform vec2 reliefSize;
  uniform vec2 triads;
  uniform vec3 tint;
  // Triads are masked at pixel frequencies higher than the screen footprint.
  vec3 lattice(vec2 vUv){
    // 5 mm packages, 32 packages per display module. Preserve only
    // the seams that can actually be sampled at this camera distance.
    vec2 pitch=triads;
    vec2 footprint=fwidth(vUv)*pitch;
    vec2 point=fract(vUv*pitch);
    float lod=1.-smoothstep(.17,.58,max(footprint.x,footprint.y));
    float gap=smoothstep(.062,.156,min(point.y,1.-point.y))*smoothstep(.029,.086,min(point.x,1.-point.x));
    vec3 centre=vec3(.208,.50,.792);
    vec3 chip=1.-smoothstep(vec3(.079),vec3(.134),abs(point.xxx-centre));
    // Each colour die occupies about a fifth of a package. Separate its
    // light from the very dark resin, then integrate below Nyquist.
    vec3 rgb=mix(vec3(1.),chip*4.58+.013,1.-smoothstep(.115,.33,footprint.x));
    vec2 cells=vUv*pitch/32.;
    vec2 footprintModule=max(vec2(.0001),footprint/32.);
    vec2 edge=abs(fract(cells+.5)-.5);
    vec2 joint=(1.-smoothstep(vec2(.002),.009+.54*footprintModule,edge));
    joint*=1.-smoothstep(vec2(.11),vec2(.41),footprintModule);
    float seam=1.-.055*max(joint.x,joint.y);
    return seam*mix(vec3(1.),(rgb*gap+.0016)*1.43,lod);
  }
  float flow(vec2 p,float t){
    vec2 a=vec2(sin(p.y*.93+t),cos(p.x*.86-t));
    vec2 b=vec2(sin(dot(p,vec2(.58,1.36))-t),cos(dot(p,vec2(-1.31,.87))+t));
    vec2 c=p+a*.83+b*.32;
    float f=sin(c.x)+sin(c.y*1.26)+sin(c.x*.84+c.y*.92+t);
    return (.018/(.016+f*f));
  }
`
export const ledBody = /* glsl */ `
  vec2 p=vPanel;
  vec2 q=p*2.-1.;
  float ph=clockPhase;
  float topGlow=smoothstep(.06,1.,p.y);
  float seam=exp(-abs(q.x)*40.);
  vec2 r=vec2(13.*p.x,3.8*p.y);
  float lightpool=exp(-1.27*q.x*q.x-.95*(q.y-.17)*(q.y-.17));
  float rays=.6*sin(r.x*4.+q.y*2.+sin(r.x*3.+ph))+.25*cos(r.x*8.+q.y*3.+ph);
  vec3 c;
  if(stageStyle<.5){
    c=mix(vec3(.001,.023,.10),vec3(.003,.31,.58),topGlow);
    c+=vec3(.002,.185,.34)*lightpool+vec3(.06,.14,.17)*max(-.36,rays)*topGlow;
    c+=vec3(.07,.16,.22)*pow(topGlow,4.);
    c+=water*vec3(.035,.135,.155)*flow(r*2.35,ph)*(.09+.57*pow(abs(q.y),3.));
    c+=water*vec3(.011,.065,.08)*flow(r*4.3+1.,ph);
  }else if(stageStyle<1.5){
    vec2 slab=vec2(13.6*(p.x-.5)+.318,3.85*p.y+.327);
    c=mix(vec3(.047,.046,.073),vec3(.25,.249,.31),topGlow);
    float grazing=smoothstep(-.13,.12,q.y+q.x*1.48-.27);
    float wash=exp(-4.7*(1.-p.y));
    c+=vec3(.48,.209,.094)*grazing*(.23+.47*wash);
    c+=vec3(.34,.249,.193)*wash+.19*vec3(.43,.584,.79)*lightpool;
    c*=formed(slab);
  }else{
    c=mix(vec3(.25,.26,.25),vec3(.9,.9,.82),p.y);
    c+=.16*lightpool-.08*abs(q.x);
  }
  if(hasImage>.5){
    vec2 texSize=vec2(textureSize(plate,0));
    float coc=max(.0,log2(max(texSize.x,texSize.y)/175.));
    vec4 img=textureLod(plate,p*.94+.03,coc);
    vec4 distant=textureLod(plate,p*.94+.03,coc+1.72);
    img=mix(img,distant,.31);
    // Keep a trace of the original surroundings in the unmasked areas.
    // Desaturate the cabinet wash so it doesn't stain hair or foliage.
    float luma=dot(c,vec3(.2126,.7152,.0722));
    vec3 wash=mix(c,vec3(luma),.4);
    c=mix(wash,img.rgb*1.15+vec3(.012,.018,.025),img.a*.809);
  }
  float door=smoothstep(0.,.145,min(p.x,1.-p.x))*smoothstep(0.,.18,min(p.y,1.-p.y));
  c*=mix(.53,1.,door)*(1.-.12*seam)*(q.x>0.?1.:.81);
  if(surfaceMode>.5){
    float wash=smoothstep(.12,1.,p.y);
    c=mix(tint*.07,tint*.58+vec3(.08),wash);
    c+=tint*.16*water*flow(r*1.5,ph);
  }
  bool plaza=stageStyle>.5&&stageStyle<1.5;
  bool back=surfaceMode<.5;
  float radius=mix(plaza?.032:.025,.052,photoShadow);
  float visibility=back?lightArea(radius,0.):lightArea(.0052);
  if(plaza){
    if(surfaceMode>.5)c*=formed(vec2(13.6*p.x,1.54*p.y))*.77;
    // Broad occlusion near the subject complements the directional
    // shadow. The emitter is the moving mesh in the current scene.
    vec3 s=(worldToRelief*vec4(vLocal,1.)).xyz;
    vec2 st=s.xy/reliefSize+.5;
    float occ=textureLod(coverage,st,6.).g;
    float valid=step(max(abs(st.x-.5),abs(st.y-.5)),.5);
    c*=1.-occ*valid*mix(.31,.08,photoShadow)*exp(-abs(s.z)*.22)*(1.-physical);
  }
  vec3 dark=plaza?vec3(.108,.127,.179):vec3(.105,.17,.245);
  // The photographic backdrop already carries the original lighting.
  // A low-contrast penumbra avoids a second cutout behind the subject.
  if(back)dark=mix(dark,vec3(1.),plaza?.39:.27);
  dark=mix(dark,vec3(.784,.806,.842),photoShadow);
  c*=mix(dark,vec3(1.),visibility);
  outgoingLight=(c+outgoingLight*.076)*mix(lattice(p),vec3(1.),physical);
  // Broad optical bloom is for the blended display. Once the emitters
  // are resolved, the same blur would fill the black potting compound.
  vec2 footprint=fwidth(p)*triads;
  float glow=.66*mix(.014,1.,smoothstep(.145,.54,max(footprint.x,footprint.y)));
`
