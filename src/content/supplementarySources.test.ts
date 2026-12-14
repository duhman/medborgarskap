import { describe, expect, it } from 'vitest'
import { allChapters } from './chapters/all'
import { validateQuestion } from './types'

const byId = new Map(allChapters.flatMap((chapter) => chapter.questions).map((question) => [question.id, question]))

describe('supplementary official sources', () => {
  it('keeps current-rule qualifications separate from the Sverige i fokus evidence', () => {
    for (const id of ['k4-q9', 'k4-q10', 'k4-q11', 'k5-q5', 'k8-q21', 'k8-q22', 'k9-q4']) {
      const question = byId.get(id)
      expect(question, id).toBeDefined()
      expect(question!.source.quote, id).toBeTruthy()
      expect(question!.source.supplementarySources, id).toHaveLength(1)
      expect(validateQuestion(question!), id).toEqual([])
    }
  })

  it('states the municipality, age and citizenship rules for municipal voting', () => {
    const otherForeignCitizen = byId.get('k4-q9')!
    expect(otherForeignCitizen.explanationSv).toContain('folkbokförd i kommunen')
    expect(otherForeignCitizen.explanationSv).toContain('fyllt 18 år')
    expect(otherForeignCitizen.source.supplementarySources?.[0].quote).toContain('tre år i följd före valdagen')

    const FinnishCitizen = byId.get('k4-q10')!
    expect(FinnishCitizen.explanationSv).toContain('fyllt 18 år')
    expect(FinnishCitizen.explanationSv).toContain('Treårsregeln gäller inte Mikko')
    expect(FinnishCitizen.source.supplementarySources?.[0].quote).toContain('annan unionsmedborgare')
  })

  it('keeps the constitutional-referendum and climate-law qualifications explicit', () => {
    const referendum = byId.get('k4-q11')!
    expect(referendum.explanationSv).toContain('vilande grundlagsförslag')
    expect(referendum.source.supplementarySources?.[0].quote).toContain('Förslaget är förkastat')

    const climate = byId.get('k1-q35')!
    expect(climate.prompt).toContain('långsiktiga klimatmål')
    expect(climate.explanationSv).toContain('Klimatlagen styr regeringens klimatpolitiska arbete')
    expect(climate.source.supplementarySources).toHaveLength(2)
    expect(climate.source.supplementarySources?.[0].quote).toContain('klimatpolitiska arbete ska utgå')
    expect(climate.source.supplementarySources?.[1].quote).toContain('inte ha några nettoutsläpp')
  })

  it('does not turn the historical PDF wording into a guarantee of asylum', () => {
    const question = byId.get('k7-q10')!
    expect(question.options.find((option) => option.id === question.correctOptionId)?.text).toBe('Att söka asyl i ett annat land')
    expect(question.explanationSv).toContain('söka och åtnjuta asyl')
    expect(question.source.quote).toContain('söka asyl')
    expect(question.source.supplementarySources).toBeUndefined()
  })

  it('keeps the IAF transition between the income rule and older benefit periods', () => {
    const question = byId.get('k8-q21')!
    expect(question.explanationSv).toContain('För beslut från och med den 1 oktober 2025')
    expect(question.explanationSv).toContain('ersättningsperioder som började före datumet')
    expect(question.source.supplementarySources?.[0].quote).toContain('tidigare regelverket')
  })
})
