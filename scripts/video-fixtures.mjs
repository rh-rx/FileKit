// Optional maintainer tool. FFmpeg 7 with libx264/libx265/libvpx and drawtext.
// A blue/red orientation chart, a frame counter, and a white patch synchronized
// to a brief non-musical test pulse every second at t = n + 0.5 s.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
mkdirSync('tests/media', { recursive: true })
const ff = (...args) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-filter_threads', '1', ...args], {
    cwd: 'tests/media',
    stdio: 'inherit',
  })
const image =
  "color=c=0xde382e:s=320x180:r=25:d=6,drawbox=x=160:y=0:w=160:h=180:color=0x2356d8:t=fill,drawbox=x=12:y=12:w=42:h=42:c=white:t=fill:enable='lt(mod(t+0.5,1),0.08)',drawtext=font=Sans:text=%{n}:fontsize=34:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2"
const pulse = "aevalsrc='if(lt(mod(t+0.5,1),0.04),0.18*sin(2*PI*900*t),0)':s=48000:d=6"
const picture = [
  '-c:v',
  'libx264',
  '-threads',
  '2',
  '-preset',
  'medium',
  '-crf',
  '22',
  '-sc_threshold',
  '0',
  '-pix_fmt',
  'yuv420p',
]
ff(
  '-f',
  'lavfi',
  '-i',
  image,
  '-f',
  'lavfi',
  '-i',
  pulse,
  ...picture,
  '-g',
  '50',
  '-keyint_min',
  '50',
  '-bf',
  '2',
  '-b_strategy',
  '0',
  '-c:a',
  'aac',
  '-b:a',
  '64k',
  '-movflags',
  '+faststart',
  'sync.mp4',
)
ff(
  '-display_rotation:v:0',
  '90',
  '-i',
  'sync.mp4',
  '-map',
  '0:v',
  '-map',
  '0:a',
  '-map',
  '0:a',
  '-c',
  'copy',
  'portrait.mov',
)
ff('-i', 'sync.mp4', '-map', '0:a', '-c', 'copy', 'audio.mp4')
ff(
  '-i',
  'sync.mp4',
  '-t',
  '2',
  '-c:v',
  'libvpx-vp9',
  '-threads',
  '2',
  '-b:v',
  '0',
  '-crf',
  '32',
  '-c:a',
  'libopus',
  '-b:a',
  '32k',
  'sample.webm',
)
ff(
  '-i',
  'sync.mp4',
  '-t',
  '1',
  '-c:v',
  'libx265',
  '-threads',
  '1',
  '-x265-params',
  'pools=none:log-level=error',
  '-tag:v',
  'hvc1',
  '-c:a',
  'copy',
  'hevc.mov',
)
ff(
  '-f',
  'lavfi',
  '-i',
  image,
  '-vf',
  "select='if(lt(t,3),1,not(mod(n,2)))'",
  '-fps_mode',
  'vfr',
  ...picture,
  '-g',
  '50',
  '-force_key_frames',
  '0,2,4',
  '-bf',
  '0',
  'vfr.mp4',
)
ff(
  '-f',
  'lavfi',
  '-i',
  'color=c=black:s=160x90:r=24:d=6',
  ...picture,
  '-g',
  '144',
  '-bf',
  '0',
  'black.mp4',
)
ff('-i', 'sync.mp4', '-map', '0:v', '-map', '0:v', '-c', 'copy', '-t', '1', 'two-videos.mp4')
ff(
  '-i',
  'sync.mp4',
  '-itsoffset',
  '0.25',
  '-i',
  'sync.mp4',
  '-map',
  '0:v',
  '-map',
  '1:a',
  '-c',
  'copy',
  'late-audio.mp4',
)
