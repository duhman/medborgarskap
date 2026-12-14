import { describe, expect, it } from 'vitest'
import { preloadRouteModule } from './load'

describe('preloadRouteModule', () => {
  it('loads the page module matching a direct chapter or quiz route', async () => {
    await expect(preloadRouteModule('/kapitel/landet-sverige')).resolves.toMatchObject({ KapitelStudy: expect.any(Function) })
    await expect(preloadRouteModule('/ovning/landet-sverige')).resolves.toMatchObject({ OvningQuiz: expect.any(Function) })
  })

  it('shares an in-flight module request with hydration', async () => {
    const first = preloadRouteModule('/kapitel')
    expect(preloadRouteModule('/kapitel')).toBe(first)
    await expect(first).resolves.toMatchObject({ KapitelIndex: expect.any(Function) })
  })

  it('keeps specialised exercise routes ahead of the chapter quiz matcher', async () => {
    await expect(preloadRouteModule('/ovning/sparade/')).resolves.toMatchObject({ OvningSparade: expect.any(Function) })
    await expect(preloadRouteModule('/ovning/mina-fel')).resolves.toMatchObject({ OvningMinaFel: expect.any(Function) })
  })

  it('loads the recovery page for an unknown route', async () => {
    await expect(preloadRouteModule('/saknas')).resolves.toMatchObject({ NotFound: expect.any(Function) })
  })
})
