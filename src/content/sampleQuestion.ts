import type { QuizQuestion } from './types.js'

// The homepage can show this chapter question without loading the rest of the book.
export const sampleQuestion: QuizQuestion = {
  id: 'k1-q3',
  prompt: 'Hur många län är Sverige indelat i?',
  options: [
    { id: 'A', text: '13' },
    { id: 'B', text: '25' },
    { id: 'C', text: '290' },
    { id: 'D', text: '21' },
  ],
  correctOptionId: 'D',
  explanationSv: 'Sverige är indelat i 21 län och 290 kommuner. Talet 25 gäller landskapen.',
  explanationEn: 'Sweden is divided into 21 counties and 290 municipalities. The number 25 refers to the provinces.',
  source: { chapter: 1, page: 6, quote: 'Sverige är också indelat i 21 län och 290 kommuner.' },
}
