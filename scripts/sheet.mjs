import sharp from 'sharp'
import { fixture } from './studio-kit.mjs'
// The right image is a direct read of the studio's WebGL framebuffer.
// Only layout and resizing occur here. The photos are unretouched.
export async function beforeAfter(screen) {
  const w = 1480,
    h = 584
  const captions =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1480 584">
 <rect width="1480" height="584" fill="#101218"/>
 <g fill="#f3f4f6" font-family="sans-serif" font-size="25" font-weight="500">
 <text x="28" y="51">Original photo</text>
 <text x="728" y="51">Corner relief</text>
 </g>
 <g stroke="#dcfc89" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" fill="none">
   <path d="M680 318h27m-11 -11 11 11-11 11"/></g>
 </svg>`)
  const left = await sharp(fixture).resize(632, 474).png().toBuffer()
  const right = await sharp(screen).resize(726, 474).png().toBuffer()
  await sharp(captions)
    .composite([
      { input: left, left: 28, top: 82 },
      { input: right, left: 728, top: 82 }
    ])
    .png()
    .toFile('proof/before-after.png')
}

// Fix the timeline and camera. Only the two named sliders move here.
export async function reliefStudy(recessed, raised) {
  const plate = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1520" height="578">
   <rect width="1520" height="578" fill="#101218"/>
   <g fill="#f3f4f6" font-family="sans-serif" font-size="23" font-weight="500">
   <text x="28" y="48">Relief 0%  ·  Breakout 0%</text>
   <text x="772" y="48">Relief 100%  ·  Breakout 100%</text>
   </g>
   <g fill="#c3c6d0" font-family="sans-serif" font-size="19" text-anchor="end">
   <text x="748" y="48">+18°   /   0.00 s</text>
   <text x="1492" y="48">+18°   /   0.00 s</text>
   </g>
 </svg>`)
  const sample = bytes => sharp(bytes).resize(720, 470).png().toBuffer()
  await sharp(plate)
    .composite([
      { input: await sample(recessed), top: 80, left: 28 },
      { input: await sample(raised), top: 80, left: 772 }
    ])
    .png()
    .toFile('proof/relief-study.png')
}
