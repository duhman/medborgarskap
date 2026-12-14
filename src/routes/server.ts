import type { Pages } from './paths'
import { BehoverJag } from '../pages/BehoverJag'
import { Home } from '../pages/Home'
import { Integritet } from '../pages/Integritet'
import { KapitelIndex } from '../pages/KapitelIndex'
import { KapitelStudy } from '../pages/KapitelStudy'
import { NotFound } from '../pages/NotFound'
import { Om } from '../pages/Om'
import { OvningBlandat } from '../pages/OvningBlandat'
import { OvningMinaFel } from '../pages/OvningMinaFel'
import { OvningProv } from '../pages/OvningProv'
import { OvningQuiz } from '../pages/OvningQuiz'
import { OvningSparade } from '../pages/OvningSparade'
import { OvningSmart } from '../pages/OvningSmart'
import { Provfragor } from '../pages/Provfragor'
import { Studieplan } from '../pages/Studieplan'
import { VanligaFragor } from '../pages/VanligaFragor'
import { Villkor } from '../pages/Villkor'

// Eager imports are confined to the prerender entry so the server never suspends.
export const serverPages = {
  Home,
  BehoverJag,
  KapitelIndex,
  KapitelStudy,
  OvningBlandat,
  OvningMinaFel,
  OvningSmart,
  OvningProv,
  OvningSparade,
  OvningQuiz,
  Provfragor,
  Studieplan,
  VanligaFragor,
  Om,
  Integritet,
  Villkor,
  NotFound,
} satisfies Pages
