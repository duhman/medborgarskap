import { useEffect, useRef, useState } from 'react'
import { stopSpeaking, useSpeakingId } from '../lib/speech'

type Props = {
  src: string
  title: string
}

function finiteDuration(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? value : null
}

function clamp(value: number, maximum: number): number {
  return Math.min(Math.max(value, 0), maximum)
}

function formatTime(seconds: number | null): string {
  if (seconds === null) return '--:--'
  const wholeSeconds = Math.floor(seconds)
  const minutes = Math.floor(wholeSeconds / 60)
  return `${minutes}:${String(wholeSeconds % 60).padStart(2, '0')}`
}

/**
 * A deliberately small control surface for UHR's chapter recordings. The audio element remains
 * the source of truth: play, pause, duration and position only change in response to it.
 */
export function ChapterAudio({ src, title }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [duration, setDuration] = useState<number | null>(null)
  const [position, setPosition] = useState(0)
  const [error, setError] = useState(false)
  const speakingId = useSpeakingId()

  useEffect(() => {
    if (speakingId && audioRef.current && !audioRef.current.paused) audioRef.current.pause()
  }, [speakingId])

  const updateDuration = () => {
    const audio = audioRef.current
    if (!audio) return
    setDuration(finiteDuration(audio.duration))
  }

  const updatePosition = () => {
    const audio = audioRef.current
    if (!audio) return
    setPosition(audio.currentTime)
  }

  const togglePlayback = () => {
    const audio = audioRef.current
    if (!audio) return

    if (audio.paused) {
      // A chapter recording is clearer when it is not competing with device text-to-speech.
      stopSpeaking()
      setLoading(true)
      setError(false)
      void audio.play().catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setLoading(false)
        setError(true)
      })
      return
    }

    audio.pause()
  }

  const seek = (value: string) => {
    const audio = audioRef.current
    const nextDuration = duration
    if (!audio || nextDuration === null) return
    const nextPosition = clamp(Number(value), nextDuration)
    audio.currentTime = nextPosition
    setPosition(audio.currentTime)
  }

  const knownDuration = duration !== null
  const currentPosition = knownDuration ? clamp(position, duration) : 0
  const positionText = knownDuration ? `${formatTime(currentPosition)} av ${formatTime(duration)}` : formatTime(currentPosition)

  return (
    <div className="chapter-audio" aria-busy={loading || undefined}>
      <audio
        ref={audioRef}
        preload="none"
        src={src}
        onLoadedMetadata={updateDuration}
        onDurationChange={updateDuration}
        onTimeUpdate={updatePosition}
        onSeeking={updatePosition}
        onPlay={() => {
          setPlaying(true)
          setLoading(false)
        }}
        onPause={() => {
          setPlaying(false)
          setLoading(false)
        }}
        onWaiting={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setLoading(false)
          setPlaying(false)
          setError(true)
        }}
      >
        <a href={src}>Öppna ljudfilen (MP3)</a>
      </audio>

      <noscript>
        <audio controls preload="none" src={src}>
          <a href={src}>Öppna ljudfilen (MP3)</a>
        </audio>
      </noscript>

      {error ? (
        <div className="chapter-audio__fallback" role="alert">
          <p>Det gick inte att spela upp ljudet här. Prova webbläsarens spelare eller öppna MP3-filen.</p>
          <audio controls preload="none" src={src}>
            <a href={src}>Öppna ljudfilen (MP3)</a>
          </audio>
        </div>
      ) : (
        <div className="chapter-audio__controls" role="group" aria-label={`Spela ${title}`}>
          <button
            type="button"
            className="s84-button s84-button--secondary chapter-audio__toggle"
            aria-pressed={playing}
            onClick={togglePlayback}
          >
            {playing ? 'Pausa' : 'Spela'}
          </button>
          <div className="chapter-audio__timeline">
            <label htmlFor="chapter-audio-position" className="sr-only">
              Position
            </label>
            <input
              id="chapter-audio-position"
              className="s84-range s84-range--scale"
              type="range"
              min="0"
              max={duration ?? 0}
              value={currentPosition}
              disabled={!knownDuration}
              aria-valuetext={knownDuration ? positionText : 'Längden är inte tillgänglig ännu'}
              onChange={(event) => seek(event.currentTarget.value)}
            />
          </div>
          <output className="chapter-audio__time s84-meta s84-num" aria-live="off">
            {positionText}
          </output>
        </div>
      )}

      <div className="chapter-audio__tools">
        {!error && (
          <label className="chapter-audio__speed">
            Hastighet
            <select className="s84-field" defaultValue="1" onChange={(event) => {
              if (audioRef.current) audioRef.current.playbackRate = Number(event.currentTarget.value)
            }}>
              {[0.75, 1, 1.25, 1.5].map((rate) => (
                <option key={rate} value={rate}>{rate.toLocaleString('sv-SE')}×</option>
              ))}
            </select>
          </label>
        )}
        <a href={src} className="mb-link-quiet chapter-audio__open">Öppna ljudfilen (MP3)</a>
      </div>
      {loading && <p className="chapter-audio__status s84-meta" role="status">Laddar ljud…</p>}
    </div>
  )
}
