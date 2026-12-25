// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChapterAudio } from './ChapterAudio'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | undefined
let root: Root | undefined

async function render() {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(createElement(ChapterAudio, { src: 'https://uhr.example/chapter.mp3', title: 'Landet Sverige' }))
  })
  return container
}

function audio(host: HTMLElement): HTMLAudioElement {
  return host.querySelector<HTMLAudioElement>('audio:not(noscript audio)')!
}

function setMediaValue(media: HTMLMediaElement, key: 'currentTime' | 'duration', value: number) {
  Object.defineProperty(media, key, { configurable: true, value, writable: true })
}

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  container = undefined
  root = undefined
  vi.restoreAllMocks()
})

describe('ChapterAudio', () => {
  it('does not request the recording before a person presses play', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    const host = await render()
    const media = audio(host)

    const rate = host.querySelector('select')!
    await act(async () => {
      rate.value = '0.75'
      rate.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(media.playbackRate).toBe(0.75)
    expect(media.preload).toBe('none')
    expect(play).not.toHaveBeenCalled()
    expect(host.querySelector<HTMLAnchorElement>('a[href="https://uhr.example/chapter.mp3"]')).not.toBeNull()
  })

  it('uses the audio element events for playing, pausing, duration and position', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    const host = await render()
    const media = audio(host)
    setMediaValue(media, 'duration', 125)
    setMediaValue(media, 'currentTime', 61)

    await act(async () => media.dispatchEvent(new Event('loadedmetadata')))
    await act(async () => media.dispatchEvent(new Event('timeupdate')))
    const range = host.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(range.disabled).toBe(false)
    expect(range.getAttribute('aria-valuetext')).toBe('1:01 av 2:05')

    await act(async () => host.querySelector<HTMLButtonElement>('button')?.click())
    expect(play).toHaveBeenCalledOnce()
    Object.defineProperty(media, 'paused', { configurable: true, value: false })
    await act(async () => media.dispatchEvent(new Event('play')))
    expect(host.querySelector('button')?.textContent).toBe('Pausa')

    await act(async () => host.querySelector<HTMLButtonElement>('button')?.click())
    expect(pause).toHaveBeenCalledOnce()
    await act(async () => media.dispatchEvent(new Event('pause')))
    expect(host.querySelector('button')?.textContent).toBe('Spela')
  })

  it('seeks through the real audio element and exposes native controls after a failure', async () => {
    const host = await render()
    const media = audio(host)
    setMediaValue(media, 'duration', 125)
    setMediaValue(media, 'currentTime', 0)
    await act(async () => media.dispatchEvent(new Event('durationchange')))

    const range = host.querySelector<HTMLInputElement>('input[type="range"]')!
    await act(async () => {
      range.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(range, '60')
      range.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(media.currentTime).toBe(60)
    expect(range.getAttribute('aria-valuetext')).toBe('1:00 av 2:05')

    await act(async () => media.dispatchEvent(new Event('error')))
    const fallback = host.querySelector<HTMLAudioElement>('.chapter-audio__fallback audio')!
    expect(fallback.controls).toBe(true)
    expect(host.textContent).toContain('Det gick inte att spela upp ljudet här')
  })
})
