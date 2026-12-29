// Optional fixture generator. The committed files are all the app and tests need.
// This original illustration is animated procedurally. Audio is low-level wind noise.
import { Resvg } from '@resvg/resvg-js'
import { writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const width = 640,
  height = 360,
  fps = 24,
  duration = 6
const sin = Math.sin
function gradient(id, colors) {
  return `<linearGradient id="${id}" x2="0" y2="1">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
}
function balloon(x, y, s, a, b) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M-13 37L-7 56M13 37L7 56M0 37V56" stroke="#413238" fill="none" stroke-width="1.6"/>
    <path d="M-9 55H9L7 65H-7Z" fill="#543d39"/><path d="M-8 56H7V59H-8Z" fill="#daa450"/>
    <path d="M-13 46C-26 28 -53 5 -47 -22C-40 -72 40 -72 47 -22C53 5 26 28 13 46Z" fill="${a}"/>
    <path d="M-10 46 C-19 25 -43 -2 -29 -36 Q-20 -58 0 -59 Q20 -58 29 -36C43 -2 19 25 10 46Z" fill="#fff0bd"/>
    <path d="M-5 46C-9 25 -20 -10 -12 -43Q-8 -59 0 -59 Q8 -59 12 -43 C20 -10 9 25 5 46Z" fill="${a}"/>
    <path d="M0 -59Q39 -58 47 -22C53 5 26 28 13 46H0Z" fill="${b}" opacity=".26"/>
    <path d="M-16 40Q0 43 16 40L13 47H-13Z" fill="${b}"/>
  </g>`
}
function pines(x, y, scale, count, color) {
  return (
    `<g transform="translate(${x} ${y}) scale(${scale})" fill="${color}">` +
    Array.from(
      { length: count },
      (_, i) =>
        `<path transform="translate(${i * 15} ${sin(i * 0.58) * 8 - 12 * sin(i * 0.08)}) scale(${0.55 + 0.3 * sin(4 * i) + 0.1 * sin(i * 0.19)})" d="M0 -66L-10 -42H-6L-16 -24H-10L-22 0H-4V18H4V0H22L10 -24H16L6 -42H10Z"/>`,
    ).join('') +
    '</g>'
  )
}
function frame(t) {
  const birds = Array.from(
    { length: 5 },
    (_, i) =>
      `<path transform="translate(${56 + i * 18 + t * 16} ${89 - 10 * sin(i * 0.93) + 3 * sin(t + i)}) scale(${0.55 + 0.07 * i})" d="M-7 ${sin(t * 6 + i) * 3 - 2}Q-3 -2 0 2Q2 -2 7 ${sin(t * 6 + i) * 3 - 2}" fill="none" stroke="#345263" stroke-width="1.8"/>`,
  ).join('')
  const water = Array.from(
    { length: 42 },
    (_, i) =>
      `<path d="M${182 + sin(i * 37) * 32 + 6 * sin(i * 5 + t * 2)} ${235 + i * 2}h${7 + sin(i * 69) * 9 + i * 0.85}" stroke="#ffe7a1" stroke-width="1.8" stroke-linecap="round" opacity="${0.43 + 0.2 * sin(i * 4 + t * 1.8)}"/>`,
  ).join('')
  const ripple = Array.from(
    { length: 18 },
    (_, i) =>
      `<path d="M${34 + ((i * 139) % 550) + sin(t + i) * 10} ${243 + i * 5}h${14 + 8 * sin(i)}" stroke="#dbfff0" stroke-width="2" stroke-linecap="round" opacity=".53"/>`,
  ).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
 <defs>
 ${gradient('sky', ['#63c7cf', '#b7dfd9', '#ffe1ae', '#ffbb82'])}
 ${gradient('lake', ['#ffc680', '#6fc6bf', '#238997'])}
 ${gradient('peak', ['#536885', '#77a8af'])}
 <path id="cloud" d="M0 2 Q3 -5 16 -4Q24 -18 42 -12Q65 -44 86 -16Q105 -16 112 -6 Q139 -8 146 2Z"/>
 </defs>
 <rect width="640" height="240" fill="url(#sky)"/>
 <circle cx="197" cy="${132 - t * 2}" r="48" fill="#ffeab6" opacity=".37"/>
 <circle cx="197" cy="${132 - t * 2}" r="39" fill="#fff6cb"/>
 <g fill="#fff4d8" opacity=".88"><use xlink:href="#cloud" transform="translate(${-21 + t * 7} 66) scale(.95)"/><use xlink:href="#cloud" transform="translate(${235 + t * 3} 103) scale(.72)"/><use xlink:href="#cloud" transform="translate(${483 + t * 5} 58) scale(1.24)"/></g>
 ${birds}
 <path fill="#cea391" d="M0 199L60 138L125 182L172 156L198 172L268 131L302 160L363 130L414 173L540 137L640 147V238H0Z"/>
 <path fill="#efc39b" d="M198 172L268 131L252 151L266 148L232 186ZM126 181L172 156L157 177L148 175L154 192Z"/>
 ${balloon(328 + t * 6, 87 - sin(t * 0.65) * 10, 0.36, '#d97247', '#a33427')}
 <g transform="translate(${-t * 2} 0)">
 <path fill="url(#peak)" d="M-5 135L46 102L88 149L109 137L243 227L300 198L406 124L449 159L530 86L570 124L597 116L675 155V234H-5Z"/>
 <path fill="#ffdfb5" d="M-5 135L46 102L31 125L45 123L40 139L61 121L48 138L60 160L7 152ZM300 198L406 124L384 148L391 146L372 171L373 154L348 179ZM449 159L530 86L503 125L509 121L492 158L490 137L470 168Z"/>
 <path fill="#fff4dc" d="M391 135L406 124L429 144L409 136L410 145L401 137L384 148ZM502 111L530 86L554 109L538 104L533 113L529 101L507 120L515 106Z"/>
 <path fill="#327c86" d="M-5 176L54 159L114 181L152 183L254 226L292 215L358 210L475 171L522 164L608 134L664 168V237H-5Z"/>
 </g>
 <path d="M0 194L64 188L231 232H0ZM350 233L535 180L640 171V234Z" fill="#1a6270"/>
 <rect y="232" width="640" height="128" fill="url(#lake)"/>
 ${water}${ripple}
 <path fill="#216678" d="M0 213L49 230L131 247L18 253L0 257ZM640 208L459 233L406 242L550 247L640 265Z"/>
 ${balloon(430 - t * 17, 103 + 10 * sin(t * 0.85) - t * 3, 0.97, '#f36536', '#a23435')}
 <g transform="translate(${336 - t * 10} ${277 + 1.5 * sin(t * 3)})"><path d="M0 -3V-41L-23 -3Z" fill="#fff4d2"/><path d="M3 -32V-3H17Z" fill="#ff8d4d"/><path d="M-25 0H21L16 6H-17Z" fill="#274553"/><path d="M-19 9H20M-7 13H8" stroke="#fff6d0" stroke-width="1.4"/></g>
 <g transform="translate(${-7 * t} 0)">
 <path fill="#145365" d="M-10 248Q70 252 165 295L-10 311ZM460 282L700 217V320Z"/>
 ${pines(-15, 261, 0.75, 12, '#145365')}${pines(517, 256, 0.87, 20, '#145365')}
 <path fill="#123f50" d="M-10 266L68 270L202 333L302 342L350 360H-10ZM345 360L582 269L710 226V370Z"/>
 ${pines(-15, 316, 1.7, 7, '#123f50')}${pines(545, 303, 1.78, 9, '#123f50')}
 ${pines(-25, 352, 2.5, 5, '#0b3242')}${pines(622, 324, 2.8, 4, '#0b3242')}
 </g></svg>`
}
const ffmpeg = spawn(
  'ffmpeg',
  [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    width + 'x' + height,
    '-r',
    String(fps),
    '-i',
    'pipe:0',
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=color=pink:amplitude=0.042:seed=42:r=48000',
    '-t',
    String(duration),
    '-c:v',
    'libx264',
    '-threads',
    '2',
    '-preset',
    'slow',
    '-crf',
    '20',
    '-bf',
    '0',
    '-g',
    String(fps),
    '-keyint_min',
    String(fps),
    '-sc_threshold',
    '0',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '64k',
    '-movflags',
    '+faststart',
    'docs/sample-video.mp4',
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
const done = once(ffmpeg, 'exit')
for (let i = 0; i < duration * fps; i++) {
  const svg = frame(i / fps)
  if (i === 0) await writeFile('src/assets/video-poster.svg', svg.replaceAll(/(\d+\.\d{2})\d+/g, '$1'))
  if (!ffmpeg.stdin.write(new Resvg(svg).render().pixels)) await once(ffmpeg.stdin, 'drain')
}
ffmpeg.stdin.end()
if ((await done)[0] !== 0) throw Error('FFmpeg failed')
