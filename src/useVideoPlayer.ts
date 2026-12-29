import { computed, ref, onBeforeUnmount, type Ref, watch } from 'vue'
import { clockTime, roundTime, type VideoInfo, type Span } from './core/video/model'
import { notify, t } from './state'
import { videoText } from './videoText'

export function useVideoPlayer(
  info: Readonly<Ref<VideoInfo | undefined>>,
  silence: Readonly<Ref<boolean>>,
) {
  const player = ref<HTMLVideoElement>()
  const at = ref(0),
    playing = ref(false),
    soundOff = ref(false)
  const limit = ref<number>()
  const duration = computed(() => info.value?.duration ?? 0)
  const muted = computed(() => silence.value || soundOff.value || !info.value?.audio.length)
  const timeLabel = computed(() => clockTime(at.value) + ' / ' + clockTime(duration.value))
  let raf = 0
  function pause() {
    cancelAnimationFrame(raf)
    player.value?.pause()
    limit.value = undefined
    playing.value = false
  }
  function update() {
    const el = player.value
    if (!el) return
    if (limit.value !== undefined && el.currentTime >= limit.value) {
      const until = limit.value
      pause()
      seek(Math.max(0, until - 0.001))
    } else at.value = Math.min(duration.value, roundTime(el.currentTime))
  }
  function tick() {
    cancelAnimationFrame(raf)
    if (!playing.value) return
    update()
    if (playing.value) raf = requestAnimationFrame(tick)
  }
  function seek(time: number) {
    const el = player.value
    if (!el || !Number.isFinite(time) || !Number.isFinite(el.duration)) return
    pause()
    at.value = Math.max(0, Math.min(duration.value, time))
    el.currentTime = Math.min(at.value, Math.max(0, el.duration - 0.0001))
  }
  async function play(range?: Span) {
    const el = player.value
    if (!el) return
    if (playing.value && (!range || limit.value !== undefined)) return pause()
    pause()
    if (range) seek(range.start)
    else if (el.ended || at.value >= duration.value - 0.001) seek(0)
    limit.value = range?.end
    el.muted = muted.value
    try {
      await el.play()
      if (!el.paused && el === player.value) {
        playing.value = true
        tick()
      }
    } catch {
      if (!el.paused || el.error) notify(videoText('decode'))
      pause()
    }
  }
  function onPlaying() {
    playing.value = true
    tick()
  }
  function onPause() {
    if (!player.value?.paused) return
    pause()
    update()
  }
  function fullscreen() {
    const el = player.value as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | undefined
    if (!el) return
    if (el.requestFullscreen)
      el.requestFullscreen().catch(() => notify(t('无法进入全屏', 'Fullscreen unavailable')))
    else if (el.webkitEnterFullscreen) el.webkitEnterFullscreen()
    else notify(t('无法进入全屏', 'Fullscreen unavailable'))
  }
  watch(muted, (value) => {
    if (player.value) player.value.muted = value
  })
  onBeforeUnmount(pause)
  return {
    player,
    at,
    duration,
    playing,
    muted,
    soundOff,
    timeLabel,
    limit,
    play,
    pause,
    seek,
    update,
    onPause,
    onPlaying,
    fullscreen,
  }
}
