import { use } from 'react'
import { loadChapter } from '../content/chapters/load'
import { chapterMetaList } from '../content/chapters/meta'
import type { QuizQuestion } from '../content/types'
import { chapterNumberOfId } from './review'

/** Load just the chapters behind the visitor's saved questions, in parallel. */
export function useQuestionsForIds(ids: string[]): QuizQuestion[] {
  const chapters = new Set(ids.map(chapterNumberOfId))
  const requests = chapterMetaList.filter((c) => chapters.has(c.number)).map((c) => loadChapter(c.slug))
  // While use() is suspended on the first request another one can already fail.
  // Handle those promises now. use() will still raise the error at the page boundary.
  for (const request of requests) void request.catch(() => undefined)
  const questions: QuizQuestion[] = []
  for (const request of requests) questions.push(...use(request).questions)
  return questions
}
