import type { OfficialSource } from '../config/pathwaySources.js'

export type FaqEntry = {
  id: string
  question: string
  /** Svar i stycken. Samma text används i FAQPage JSON-LD, så håll den synlig och ordagrann. */
  answer: string[]
  sources: Array<OfficialSource | { publisher: 'Prova medborgarskap'; label: string; url: string; checkedAt: string }>
}

const CHECKED = '2026-12-14'

const UHR_OM = 'https://www.uhr.se/medborgarskapsprovet/om-medborgarskapsprovet/'
const UHR_MATERIAL = 'https://www.uhr.se/medborgarskapsprovet/utbildningsmaterial/'
const UHR_ANPASSNINGAR = 'https://www.uhr.se/medborgarskapsprovet/anpassningar/'
const UHR_REGISTRATION = 'https://www.uhr.se/medborgarskapsprovet/anmalan/'
const UHR_RESULT =
  'https://www.uhr.se/om-uhr/nyheter/2026-nyheter/resultaten-fran-medborgarskapsprovet-i-samhallskunskap-klara/'
const MV_VUXNA =
  'https://www.migrationsverket.se/du-vill-ansoka/svenskt-medborgarskap/medborgarskap-for-vuxna/medborgarskap-for-vuxna.html'

const uhrOm: OfficialSource = { publisher: 'UHR', label: 'Om medborgarskapsprovet', url: UHR_OM, checkedAt: '2026-12-21' }
const uhrExamples: OfficialSource = {
  publisher: 'UHR',
  label: 'Om medborgarskapsprovet: exempel på provfrågor',
  url: UHR_OM,
  checkedAt: '2026-12-21',
}
const uhrMaterial: OfficialSource = {
  publisher: 'UHR',
  label: 'Utbildningsmaterial',
  url: UHR_MATERIAL,
  checkedAt: CHECKED,
}
const uhrRegistration: OfficialSource = {
  publisher: 'UHR',
  label: 'Anmälan till medborgarskapsprovet',
  url: UHR_REGISTRATION,
  checkedAt: '2026-12-21',
}
const uhrResult: OfficialSource = {
  publisher: 'UHR',
  label: 'Resultaten från medborgarskapsprovet i samhällskunskap klara',
  url: UHR_RESULT,
  checkedAt: '2026-12-14',
}
const mvVuxna: OfficialSource = {
  publisher: 'Migrationsverket',
  label: 'Medborgarskap för vuxna',
  url: MV_VUXNA,
  checkedAt: '2026-12-14',
}

/**
 * Provregler återger myndighetskällorna; webbplatsens funktioner har egna källor.
 * Gissa aldrig: står det "kommer" hos UHR, skriv det.
 */
const siteSource = (path: string, label: string, checkedAt = '2026-10-28'): FaqEntry['sources'] => [
  { publisher: 'Prova medborgarskap', label, url: `https://provamedborgarskap.se${path}`, checkedAt },
]

export const faqEntries: FaqEntry[] = [
  {
    id: 'nasta-prov',
    question: 'När är nästa medborgarskapsprov?',
    answer: [
      'Enligt UHR planeras nästa prov i samhällskunskap under perioden april-maj 2027. Datum och plats är inte publicerade ännu.',
      'Anmälan är stängd. UHR har meddelat att information om när anmälan öppnar kommer.',
    ],
    sources: [uhrOm],
  },
  {
    id: 'anmalan',
    question: 'Hur anmäler jag mig till medborgarskapsprovet?',
    answer: [
      'Anmälan är stängd. UHR har inte publicerat när den öppnar inför nästa provtillfälle.',
      'Du kan bara anmäla dig om du har fått ett anvisningsbrev från Migrationsverket. När anmälan öppnar skapar du ett konto med BankID eller Freja eID. Om du saknar e-legitimation använder du ditt personnummer och den personliga kod som står i brevet, och anmäler dig där.',
    ],
    sources: [uhrOm, uhrRegistration],
  },
  {
    id: 'hur-ser-provet-ut',
    question: 'Hur ser medborgarskapsprovet ut?',
    answer: [
      'Provet är på svenska, skrivs på papper och består av flervalsfrågor med fyra svarsalternativ, där ett svar är rätt.',
      'Provet den 15 augusti 2026 var ett utprövningsprov. UHR fastställde då godkäntgränsen till 28 av 40 poäng. UHR har inte publicerat provtid, antal frågor, avgift eller godkäntgräns för nästa tillfälle.',
    ],
    sources: [uhrOm, uhrResult],
  },
  {
    id: 'vem-maste',
    question: 'Vem måste skriva medborgarskapsprovet?',
    answer: [
      'Kravet på kunskaper om det svenska samhället gäller dig som har fyllt 16 men ännu inte 67 år och ansöker om svenskt medborgarskap. Provet skrivs av den som inte kan visa kunskaperna på något annat sätt.',
      'Det är Migrationsverket som avgör vem som får skriva provet. Du kan bara anmäla dig om du har fått ett brev från Migrationsverket.',
      'Statslösa personer som är födda i Sverige och är under 21 år, och nordiska medborgare som har gjort en anmälan om svenskt medborgarskap, är undantagna från kunskapskraven. Du kan också bli undantagen om du har en funktionsnedsättning eller andra skäl som gör att du inte kan uppfylla kraven.',
    ],
    sources: [mvVuxna, uhrOm],
  },
  {
    id: 'visa-kunskaper-pa-annat-satt',
    question: 'Kan jag visa kunskaper om samhället utan att skriva provet?',
    answer: [
      'Ja. Migrationsverket godtar ett godkänt betyg i samhällskunskap eller grundläggande samhällsorienterande ämnen från årskurs 9 i grundskolan, från gymnasieskolan eller folkhögskolestudier på gymnasial nivå, eller från kommunal vuxenutbildning (Komvux).',
      'För Komvux räcker en kurs som minst motsvarar grundskolans årskurs 9. Migrationsverket räknar bland annat upp Grundläggande kurs i samhällsorienterande ämnen, Samhällskunskap - grundläggande nivå samt Samhällskunskap nivå 1a1, 1a2, 1b och 2.',
      'SFI räknas för kravet på kunskaper i svenska, inte för kravet på kunskaper om samhället.',
    ],
    sources: [mvVuxna],
  },
  {
    id: 'prov-i-svenska',
    question: 'Finns det ett prov i svenska också?',
    answer: [
      'Det finns för tillfället inget medborgarskapsprov i svenska. Migrationsverket skriver att det kommer att dröja några år innan ett sådant finns på plats. Kravet på kunskaper i svenska finns kvar.',
      'Tills vidare kan du visa kunskaperna på andra sätt, till exempel med godkänt betyg i den högsta kursen i SFI, godkänt betyg i svenska från Komvux eller godkänt resultat på Tisus.',
      'Under övergångsperioden godtas också ett annat kunskapsprov som visar funktionell nivå, till exempel Swedex. Nivån som krävs är B1 för läs- och hörförståelse och A2 för muntlig och skriftlig färdighet.',
      'Från och med 31 december 2026 kommer det inte längre vara möjligt att göra ett Swedex-test. Migrationsverkets aktuella sida anger ingen ersättare.',
    ],
    sources: [mvVuxna],
  },
  {
    id: 'andra-krav',
    question: 'Vilka andra krav finns för att bli svensk medborgare?',
    answer: [
      'Kunskapskraven är bara en del. Sedan 6 juni 2026 ska du som huvudregel ha bott i Sverige sammanhängande i minst åtta år. Du ska kunna styrka din identitet, kunna försörja dig (minst tre inkomstbasbelopp om året, 250 200 kronor före skatt för 2026) och ha levt ett skötsamt och hederligt liv.',
      'Du behöver också permanent uppehållstillstånd, uppehållsstatus, uppehållsrätt, uppehållskort eller medborgarskap i ett annat nordiskt land, men det finns undantag. Kortare hemvisttid gäller bland annat för nordiska medborgare och tidigare svenska medborgare (två år), vissa som bor med en svensk medborgare (sju år), personer under 21 år (sju år), statslösa (fem år) och personer med flyktingstatusförklaring (sju år). Läs vad som gäller just dig hos Migrationsverket innan du lägger tid på att plugga.',
    ],
    sources: [mvVuxna],
  },
  {
    id: 'vad-ska-jag-lasa',
    question: 'Vad ska jag läsa inför provet?',
    answer: [
      'UHR har tagit fram utbildningsmaterialet Sverige i fokus. Det är UHR:s material för att förbereda sig inför provet och finns gratis som PDF och ljudfiler.',
      'UHR står inte bakom övningsprov som andra har gjort, och det gäller också den här sidan. Våra övningsfrågor bygger på Sverige i fokus och visar var i materialet svaret står, men de är ett komplement till att läsa materialet.',
    ],
    sources: [uhrMaterial],
  },
  {
    id: 'exempelfragor',
    question: 'Var hittar jag UHR:s exempelfrågor och var kan jag öva gratis inför medborgarskapsprovet?',
    answer: [
      'UHR:s fem exempelfrågor finns samlade på vår sida UHR:s exempel på provfrågor. De är publicerade av UHR som exempel. UHR anger inte facit på webben.',
      'Du kan öva gratis med blandade övningsfrågor eller göra ett övningsprov här på sidan. Det är fristående studiehjälp, inte UHR:s officiella prov eller facit.',
    ],
    sources: [
      ...siteSource('/provfragor', 'UHR:s exempel på provfrågor', '2026-12-21'),
      ...siteSource('/ovning/blandat', 'Öva gratis med blandade frågor', '2026-12-21'),
      ...siteSource('/ovning/prov', 'Gör ett gratis övningsprov', '2026-12-21'),
      uhrExamples,
    ],
  },
  {
    id: 'kostnad',
    question: 'Vad kostar det?',
    answer: [
      'Att ansöka om svenskt medborgarskap kostar 2 900 kronor. UHR har ännu inte publicerat någon anmälningsavgift för provet.',
      'Övningarna på den här sidan är gratis, utan konto och utan reklam.',
    ],
    sources: [mvVuxna, uhrOm],
  },
  {
    id: 'trana-smart',
    question: 'Hur fungerar Träna smart och vyn över mina framsteg?',
    answer: [
      'Träna smart blandar nya frågor med frågor du har svarat fel på och frågor som är dags att repetera. Du väljer 10, 20 eller 40 frågor. När du svarar rätt flera gånger ökar tiden till nästa repetition.',
      'Översikten per kapitel bygger bara på dina svar här på webbplatsen. Den är studiehjälp, inte ett officiellt provresultat eller en garanti för att du klarar medborgarskapsprovet. Historiken sparas i din webbläsare. ChatGPT-integrationen kan inte läsa den.',
    ],
    sources: siteSource('/ovning/smart', 'Träna smart'),
  },
  {
    id: 'studieplan',
    question: 'Hur gör jag en studieplan inför medborgarskapsprovet?',
    answer: [
      'På sidan Studieplan kan du välja 4, 8, 12 eller 16 veckor. Planen fördelar de 13 kapitlen i Sverige i fokus vecka för vecka och lägger in repetition på slutet. Kapitel bockas av när du har övat dem här.',
      'Planens startdag och antal veckor sparas bara i din webbläsare. En plan fram till den planerade provperioden är inte ett bekräftat provdatum eller en anmälan till provet. ChatGPT-integrationen kan förklara funktionen men inte läsa eller ändra din plan.',
    ],
    sources: siteSource('/studieplan', 'Studieplan'),
  },
  {
    id: 'lyssna',
    question: 'Kan jag lyssna på frågor och lätt svenska?',
    answer: [
      'Ja, när din webbläsare har en svensk röst visas knappar för att läsa upp frågor, förklaringar, lätt svenska och ordkort. Uppläsningen använder webbläsarens talfunktion. Om knappen saknas behöver du en svensk röst på enheten. Tillgång utan internet beror på enhetens röst.',
      'Kapitelsidorna länkar också till UHR:s ljudfiler för Sverige i fokus. De är separata från webbplatsens uppläsning av övningstext. Webbplatsens övningsfrågor och lätt svenska är fristående studiehjälp, inte UHR:s officiella prov.',
    ],
    sources: [...siteSource('/kapitel/landet-sverige', 'Kapitel med ljud, lätt svenska och ordkort'), uhrMaterial],
  },
  {
    id: 'ordkort',
    question: 'Hur övar jag viktiga ord med ordkort?',
    answer: [
      'Öppna ett kapitel och välj Öva orden med kort. Se ett ord, tänk på betydelsen och visa sedan förklaringen. Svara om du kunde ordet. Ord du inte kunde kommer tillbaka i samma omgång.',
      'Ordkorten använder kapitlets ordlista. Den pågående omgången sparas inte när du lämnar sidan och påverkar inte historiken i Träna smart. Du kan lyssna på kortet om en svensk röst finns i webbläsaren.',
    ],
    sources: siteSource('/kapitel/landet-sverige#ordkort', 'Öva orden med kort'),
  },
  {
    id: 'anpassningar',
    question: 'Kan jag få hjälp eller anpassningar på provet?',
    answer: [
      'Ja. UHR kan erbjuda anpassning om en funktionsnedsättning eller andra personliga förhållanden gör att du behöver särskilt stöd för att genomföra provet. I de flesta fall behöver du visa behovet med ett intyg.',
      'UHR ser över vilka anpassningar som kan erbjudas för provet 2027. Uppdaterad information ska publiceras under våren 2027.',
    ],
    sources: [{ publisher: 'UHR', label: 'Anpassningar', url: UHR_ANPASSNINGAR, checkedAt: CHECKED }],
  },
]
