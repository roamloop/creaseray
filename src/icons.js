const paths = {
  still: 'M3 5h18v14H3zM3 16l6-6 8 9m-2-4 3-3 3 3M16 8a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0',
  letter: 'M4 5h16v14H4zM12 5v2m0 4v2m0 4v2',
  stripLoop: 'M2 6h20v12H2zM10 9l5 3-5 3Z',
  project: 'M3 6V4h12l6 6v10H3zM7 4v6h7V4M7 20v-6h10v6',
  measure: 'm3 16 13-13 5 5-13 13ZM7 12l3 3m0-6 2 2m1-5 3 3',
  refine: 'M15 4a3 3 0 0 1 4 4l-7 8-4-4ZM8 13c-5 0-1 5-6 7 6 2 10 0 10-4',
  plus: 'M12 4v16M4 12h16',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  export: 'M12 3v12m-5-5 5 5 5-5M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  play: 'M6 4.7A1.2 1.2 0 0 1 7.83 3.68L20 11a1.17 1.17 0 0 1 0 2L7.83 20.32A1.2 1.2 0 0 1 6 19.3Z',
  pause: 'M6 4h4v16H6zm8 0h4v16h-4z',
  close: 'm6 6 12 12M18 6 6 18',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  right: 'm9 5 7 7-7 7',
  reset: 'M3 10a9 9 0 1 1 2 8m-2-8h6m-6 0V4',
  frame: 'M9 4H6a2 2 0 0 0-2 2v3m16 0V6a2 2 0 0 0-2-2h-3M4 15v3a2 2 0 0 0 2 2h3m6 0h3a2 2 0 0 0 2-2v-3',
  fit: 'M12 2.8 21 8v9l-9 5-9-5V8zm0 9.9L3 8m9 4.7L21 8m-9 4.7V22',
  vertical: 'M8 2h8q1.5 0 1.5 1.5v17q0 1.5-1.5 1.5H8q-1.5 0-1.5-1.5v-17Q6.5 2 8 2Z',
  wide: 'M3 6h18q1.5 0 1.5 1.5v9Q22.5 18 21 18H3q-1.5 0-1.5-1.5v-9Q1.5 6 3 6Z',
  stage: 'M3 21V6l8-3v18M1 21h22M14 9l7-2v14M6 9h1m-1 4h1m-1 4h1m9-5h1m-1 4h1',
  sliders:
    'M3 7h3m5 0h10M8.5 4.5a2.5 2.5 0 1 0 .001 5.001A2.5 2.5 0 0 0 8.5 4.5ZM3 17h10m5 0h3m-5.5-2.5a2.5 2.5 0 1 0 .001 5.001A2.5 2.5 0 0 0 15.5 14.5Z',
  orbit: 'm6 10-4 2 3 3m-3-3c0 3 5 5 10 5s10-2 10-5-5-5-10-5m0-4v4m0 10v4',
  yes: 'm4 12 5 5L20 6',
  fold: 'M2 6l10-3 10 3v15l-10-3-10 3zM12 3v3m0 3v3m0 3v3',
  strip: 'M2 6h20v12H2Zm10 0v12M5 9h1m-1 3h1m-1 3h1m12-6h1m-1 3h1m-1 3h1',
  gif: 'M7 6h14v12H7zM3 8v8m9-6 4 2-4 2z',
  rig: 'M9 4H7a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h2M15 4h2a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-2',
  image: 'M3 5h18v14H3Zm0 10 5-5 6 6 3-3 4 4M15 9h1',
  globe:
    'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0Zm-19 0h19M12 2.5c5 4.5 5 14.5 0 19-5-4.5-5-14.5 0-19Z'
}
export function icon(id) {
  const solid = id === 'play' || id === 'pause'
  return `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="${solid ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${solid ? 0.7 : 1.75}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`
}
