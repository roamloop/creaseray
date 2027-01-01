// Auxiliary passes all run on the same WebGL2 context as the stage. Red in
// the authored maps is inverse depth, green is coverage. Color is linear here.
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
const vertexShader = /* glsl */ `
varying vec2 st;
void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }`
const blur = /* glsl */ `
uniform sampler2D src;
uniform vec2 dir;
void main(){
  vec2 c=texture2D(src,st).rg;
  float z=0., sum=0.;
  for(int i=-4; i<=4; ++i){
    float k=float(i);
    vec2 v=texture2D(src,st+dir*k).rg;
    float delta=abs(v.x-c.x);
    float w=exp(-.16*k*k - delta*delta*185.) * (1.-.97*abs(v.y-c.y));
    sum+=w; z+=v.x*w;
  }
  gl_FragColor=vec4(z/sum,c.y,0.,1.);
}`
const sobel = /* glsl */ `
uniform sampler2D src;
uniform vec2 pixel;
float z(vec2 xy){ return texture2D(src,st+xy*pixel).r; }
void main(){
  float h=z(vec2(0.)),l=z(vec2(-1,0)),r=z(vec2(1,0));
  float t=z(vec2(0,1)),b=z(vec2(0,-1));
  float tl=z(vec2(-1,1)),tr=z(vec2(1,1)),bl=z(vec2(-1,-1)),br=z(vec2(1,-1));
  vec2 grad=vec2(tr+2.*r+br-tl-2.*l-bl,tl+2.*t+tr-bl-2.*b-br);
  vec3 n=normalize(vec3(-grad*10.,1.));
  float cavity=max(0.,(l+r+t+b)*.25-h)*21.;
  cavity+=max(0.,(z(vec2(-5,0))+z(vec2(5,0))+z(vec2(0,5))+z(vec2(0,-5)))*.25-h)*8.;
  // One texture shared by AO (.r) and tangent-space normals (.gba).
  gl_FragColor=vec4(1.-min(.82,cavity),n*.5+.5);
}`
const seed = /* glsl */ `
uniform sampler2D rgb,mask;
uniform vec2 stepPx;
void main(){
  // Dilate the hole, not the cutout color. This excludes fringe pixels
  // before the background pyramid propagates a single sample.
  float a=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
    a=max(a,texture2D(mask,st+vec2(i,j)*stepPx).g);
  // Reject the footprint of fine partially covered hairs too. The
  // original colour texture is reserved for the background pyramid.
  a=max(a,textureLod(mask,st,3.).g);
  float known=1.-smoothstep(.005,.124,a);
  gl_FragColor=vec4(texture2D(rgb,st).rgb*known,known);
}`
const reduce = /* glsl */ `
uniform sampler2D src;
uniform vec2 delta;
void main(){
  vec2 d=delta;
  vec4 v=texture2D(src,st+d)+texture2D(src,st-d)
        +texture2D(src,st+d*vec2(-1.,1.))+texture2D(src,st+d*vec2(1.,-1.));
  gl_FragColor=v/max(1.,v.a);
}`
const expand = /* glsl */ `
uniform sampler2D src,coarse;
void main(){
  vec4 known=texture2D(src,st);
  gl_FragColor=known+(1.-known.a)*texture2D(coarse,st);
}`

export function makeFilters(renderer) {
  const quad = new FullScreenQuad()
  const materials = new Map()
  const half =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  function target(w, h, float = false) {
    return new THREE.WebGLRenderTarget(w, h, {
      depthBuffer: false,
      stencilBuffer: false,
      type: float && half ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    })
  }
  function pass(shader, values, destination) {
    let m = materials.get(shader)
    if (!m) {
      const uniforms = Object.fromEntries(Object.keys(values).map(k => [k, { value: null }]))
      m = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: 'varying vec2 st;\n' + shader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false
      })
      materials.set(shader, m)
    }
    for (const [k, v] of Object.entries(values)) m.uniforms[k].value = v
    quad.material = m
    renderer.setRenderTarget(destination)
    quad.render(renderer)
    for (const name of Object.keys(values)) m.uniforms[name].value = null
    return destination
  }
  function relief(data, mobile) {
    const { width, height } = data.image
    const s = Math.min(1, (mobile ? 512 : 896) / Math.max(width, height))
    const w = Math.max(2, Math.round(width * s)),
      h = Math.max(2, Math.round(height * s))
    const prev = renderer.getRenderTarget()
    const ping = pass(blur, { src: data, dir: new THREE.Vector2(1 / w, 0) }, target(w, h, true))
    const depth = pass(blur, { src: ping.texture, dir: new THREE.Vector2(0, 1 / h) }, target(w, h, true))
    const surface = pass(
      sobel,
      { src: depth.texture, pixel: new THREE.Vector2(1 / w, 1 / h) },
      target(w, h)
    )
    renderer.setRenderTarget(prev)
    ping.dispose()
    return { depth, surface }
  }

  // Record only GPU time when the browser exposes a non-disjoint query.
  // Never block on readPixels or send timing data off the page.
  function measureGPU() {
    const gl = renderer.getContext(),
      ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!ext || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return () => {}
    const timer = gl.createQuery(),
      start = performance.now()
    if (!timer) return () => {}
    gl.beginQuery(ext.TIME_ELAPSED_EXT, timer)
    return () => {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      function collect() {
        if (gl.isContextLost()) return
        if (gl.getParameter(ext.GPU_DISJOINT_EXT) || performance.now() - start > 10000) {
          gl.deleteQuery(timer)
          return
        }
        if (!gl.getQueryParameter(timer, gl.QUERY_RESULT_AVAILABLE)) {
          requestAnimationFrame(collect)
          return
        }
        const duration = gl.getQueryParameter(timer, gl.QUERY_RESULT) / 1e6
        gl.deleteQuery(timer)
        if (duration > 0) performance.measure('creaseray-inpaint-gpu', { start, duration })
      }
      requestAnimationFrame(collect)
    }
  }

  // Four bilinear samples reduce up to 4x4 cells. Keep separate read and
  // write targets at each scale so the pull never samples its destination.
  // Reuse the transient pyramid on the next import or backdrop toggle.
  const pool = []
  function pooled(index, w, h) {
    if (!pool[index]) pool[index] = target(w, h)
    else pool[index].setSize(w, h)
    return pool[index]
  }
  function inpaint(rgb, mask) {
    const prev = renderer.getRenderTarget()
    const { width, height } = rgb.image
    let w = Math.max(2, Math.round(width * 0.5)),
      h = Math.max(2, Math.round(height * 0.5))
    let index = 0
    const output = target(w, h)
    output.texture.generateMipmaps = true
    output.texture.minFilter = THREE.LinearMipmapLinearFilter
    const end = measureGPU()
    try {
      const levels = [
        pass(seed, { rgb, mask, stepPx: new THREE.Vector2(1.55 / w, 1.55 / h) }, pooled(index++, w, h))
      ]
      while (w > 1 || h > 1) {
        w = Math.ceil(w / 4)
        h = Math.ceil(h / 4)
        const delta = new THREE.Vector2(0.25 / w, 0.25 / h)
        levels.push(pass(reduce, { src: levels.at(-1).texture, delta }, pooled(index++, w, h)))
      }
      let coarse = levels.pop()
      while (levels.length) {
        const fine = levels.pop()
        const dest = levels.length ? pooled(index++, fine.width, fine.height) : output
        coarse = pass(expand, { src: fine.texture, coarse: coarse.texture }, dest)
      }
      return output
    } catch (error) {
      output.dispose()
      throw error
    } finally {
      end()
      renderer.setRenderTarget(prev)
    }
  }
  return {
    relief,
    inpaint,
    dispose() {
      quad.dispose()
      pool.forEach(t => t.dispose())
      materials.forEach(m => m.dispose())
    }
  }
}
