import { lazy, type ComponentType } from 'react'
import { pageName, routes, type PageName, type Pages } from './paths'

type PageModule = Record<string, ComponentType>
const modules = import.meta.glob<PageModule>('../pages/*.tsx')
const pending = new Map<PageName, Promise<PageModule>>()

function load(name: PageName) {
  const request = pending.get(name)
  if (request) return request
  const module = modules[`../pages/${name}.tsx`]()
  pending.set(name, module)
  return module
}

export const browserPages = Object.fromEntries<ComponentType>(
  routes.map(({ id }) => [id, lazy(async () => ({ default: (await load(id))[id] }))]),
) as Pages

/** Start the same import the router uses, in parallel with chapter data. */
export function preloadRouteModule(pathname: string) {
  return load(pageName(pathname))
}
