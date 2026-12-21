import { chapterMetaList } from '../content/chapters/meta'

export const DEFAULT_SITE_DESCRIPTION =
  'Gratis, fristående studiehjälp till medborgarskapsprovet. Kapitel och övningar baserade på UHR:s Sverige i fokus.'

const META_DESCRIPTION_MAX = 160

const staticPageDescriptions: Record<string, string> = {
  '/404': 'Adressen finns inte. Välj ett kapitel eller börja från startsidan.',
  '/behover-jag':
    'Svar på om du behöver medborgarskapsprov, med länkar till UHR och Migrationsverket.',
  '/kapitel': 'Alla kapitel i UHR:s Sverige i fokus, med ljud och studietips per kapitel.',
  '/studieplan':
    'Gratis studieplan inför medborgarskapsprovet: alla 13 kapitel i Sverige i fokus vecka för vecka, med repetition på slutet.',
  '/provfragor': 'UHR:s exempel på provfrågor, samlade för egen övning utan inloggning.',
  '/ovning/blandat':
    'Gratis blandade övningsfrågor till medborgarskapsprovet, slumpade från alla 13 kapitel i Sverige i fokus.',
  '/ovning/mina-fel': 'Öva på frågorna du svarat fel på. Sparas bara i din webbläsare.',
  '/ovning/smart':
    'Träna smart inför medborgarskapsprovet: dina fel och frågor att repetera kommer först, och du ser hur redo du är per kapitel.',
  '/ovning/prov':
    'Gratis provsimulering inför medborgarskapsprovet: frågor från alla 13 kapitel utan facit förrän du lämnar in, med valfri klocka och resultat per kapitel.',
  '/ovning/sparade': 'Frågor du har sparat under övningarna, samlade för att öva igen. Sparas bara i din webbläsare.',
  '/vanliga-fragor':
    'Svar om medborgarskapsprovet: datum, anmälan och avgift, exempelfrågor och krav. Uppgifter om provet är länkade till UHR och Migrationsverket.',
  '/om': 'Om Medborgarskap, källor och hur sidan hänger ihop med UHR:s officiella material.',
  '/integritet': 'Integritetspolicy för Medborgarskap: vad som sparas i webbläsaren och besöksstatistik som bara skickas om du säger ja.',
  '/villkor': 'Användarvillkor för Medborgarskap, fristående studiehjälp till medborgarskapsprovet.',
}

function chapterBySlug(slug: string) {
  return chapterMetaList.find((c) => c.slug === slug) ?? null
}

export function truncateMetaDescription(text: string, max = META_DESCRIPTION_MAX): string {
  const normalized = text.trim().replace(/\s+/g, ' ')
  if (normalized.length <= max) return normalized
  const slice = normalized.slice(0, max - 1)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace > 80 ? lastSpace : max - 1
  return `${slice.slice(0, cut).trim()}…`
}

/** Meta description for `<meta name="description">` and share tags on each route. */
export function getDocumentDescription(pathname: string): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname

  if (path in staticPageDescriptions) {
    return staticPageDescriptions[path]
  }

  const chapterMatch = path.match(/^\/kapitel\/([^/]+)$/)
  if (chapterMatch) {
    const chapter = chapterBySlug(chapterMatch[1])
    if (!chapter) {
      return 'Kapitlet hittades inte. Gå tillbaka till kapitelöversikten på Medborgarskap.'
    }
    return truncateMetaDescription(chapter.intro)
  }

  const quizMatch = path.match(/^\/ovning\/([^/]+)$/)
  if (quizMatch) {
    const chapter = chapterBySlug(quizMatch[1])
    if (!chapter) {
      return 'Övningen hittades inte. Välj ett kapitel från kapitelöversikten.'
    }
    return truncateMetaDescription(
      `Gratis övningsfrågor till medborgarskapsprovet, kapitel ${chapter.number}: ${chapter.title}. Med förklaring och citat ur UHR:s Sverige i fokus.`,
    )
  }

  return DEFAULT_SITE_DESCRIPTION
}
