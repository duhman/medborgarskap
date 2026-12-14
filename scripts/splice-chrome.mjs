/**
 * Preload with node --import when invoking the external Splice 84 gate.
 * Use its own Playwright instance, with the same Chrome policy as the app tests.
 */
import { createRequire } from 'node:module'
import { secureChromiumLaunchOptions } from './playwright-launch.mjs'

const { chromium } = createRequire(process.argv[1])('playwright')
const launch = chromium.launch.bind(chromium)
chromium.launch = (options = {}) => launch({ ...options, ...secureChromiumLaunchOptions() })
