// The facts shown one at a time in the Ingredients section.
// Numbers come from the wrapper artwork; change them there first, then here.

export type Beat = {
  big: string
  label: string
  text: string
}

export const BEATS: Beat[] = [
  {
    big: '300mg',
    label: 'Caffeine',
    text: "Three cups of coffee's worth of caffeine. Built to deliver a serious energy boost. One can a day is all you need.",
  },
  {
    big: '0g',
    label: 'Sugar',
    text: "All the sweetness, none of the sugar. Because energy doesn't need the extra baggage.",
  },
  {
    big: '10',
    label: 'Calories',
    text: 'Just 10 calories per can. Nothing unnecessary, just what you came for.',
  },
  {
    big: '4',
    label: 'B vitamins',
    text: 'B3, B5, B6 and B12. Essential vitamins that help your body convert food into energy.',
  },
  {
    big: 'Taurine',
    label: 'Ingredient',
    text: 'An amino acid naturally found in your body, meat and fish. A familiar ingredient in energy drinks.',
  },
]