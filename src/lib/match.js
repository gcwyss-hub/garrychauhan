// "Find your car": one sentence with blanks. The answers become a message to Garry and a first idea of what to look at.
// Each choice: [id, words in the sentence]
export const BLANKS = {
  age: [['any', 'new or used'], ['new', 'new'], ['used', 'used']],
  kind: [['any', 'car, not sure which,'], ['small', 'small car'], ['suv', 'SUV'], ['truck', 'truck'], ['van', 'minivan'], ['ev', 'electric car']],
  use: [['work', 'getting to work'], ['family', 'my family'], ['first', 'my first car'], ['tow', 'work and towing'], ['snow', 'snow and mountains'], ['mix', 'a bit of everything']],
  seats: [['1', 'just me'], ['2', 'two of us'], ['5', 'up to five people'], ['7', 'six or more people']],
  care: [['cost', 'keeping the cost down'], ['fuel', 'spending less on fuel'], ['space', 'space'], ['grip', 'grip in rain and snow'], ['park', 'easy parking'], ['tech', 'good tech inside']],
  trade: [['no', "don't have"], ['yes', 'have'], ['owe', 'have, and still owe on,']],
  when: [['look', "I'm just looking for now"], ['week', "I'd like it this week"], ['month', "I'd like it this month"], ['later', "I'd like it in a few months"]],
}
// what the sentence says before anyone changes it
export const FIRST = { age: 'any', kind: 'any', use: 'work', seats: '2', care: 'cost', trade: 'no', when: 'look' }
export const words = (blank, id) => (BLANKS[blank].find(o => o[0] === id) || BLANKS[blank][0])[1]

export function needSentence(a) {
  const kind = a.kind === 'any' ? 'car' : words('kind', a.kind), age = words('age', a.age)
  const who = { 1: "It's just me.", 2: 'There are two of us.', 5: 'It has to fit up to five people.', 7: 'It has to fit six or more people.' }[a.seats]
  const trade = { no: "I don't have a car to trade in.", yes: 'I have a car to trade in.', owe: 'I have a car to trade in, and I still owe money on it.' }[a.trade]
  return [
    a.use === 'first' ? `I'm looking for a ${age} ${kind}. It would be my first car.` : `I'm looking for a ${age} ${kind} for ${words('use', a.use)}.`,
    a.kind === 'any' ? "I'm not sure which kind yet." : '', who,
    `What matters most is ${words('care', a.care)}.`, trade, `${words('when', a.when)}.`,
  ].filter(Boolean).join(' ')
}

// Where Garry would start looking. General advice only: no models, no prices, no stock.
export function firstIdea(a) {
  const out = []
  const kind = a.kind
  if (a.seats === '7' && !['van', 'suv'].includes(kind)) out.push(kind === 'any' ? 'Look at a minivan, or an SUV with three rows. Bring everyone and sit in the last row before you decide.' : 'With six or more people, you need three rows. That means a minivan or a bigger SUV. Bring everyone and try the last row.')
  else if (a.seats === '7') out.push(kind === 'van' ? 'A minivan is the easy answer for six or more. Bring everyone and sit in the last row before you decide.' : 'Make sure the SUV has three rows. Bring everyone and sit in the last row before you decide.')
  else if (a.use === 'tow' && kind !== 'truck') out.push("Look at a truck. Tell me what you tow and how heavy it is, and we'll start from that number.")
  else if (kind === 'truck') out.push(a.use === 'tow' ? "Tell me what you tow and how heavy it is. We'll start from that number, not from the look of the truck." : 'Trucks are long. Try parking one where you live before you fall in love with it.')
  else if (kind === 'ev') out.push('First question: can you charge at home? If yes, electric gets a lot easier. If not, look at where you would charge every week.')
  else if (kind === 'van') out.push(a.seats === '1' ? 'Bring the biggest things you carry, and load it once before you decide.' : 'Bring the car seats and the stroller, and load it once before you decide.')
  else if (a.use === 'family') out.push('Start with a mid-size SUV. Bring the car seats and the stroller, and see if they really fit.')
  else if (a.use === 'snow' || a.care === 'grip') out.push('Look for all-wheel drive, and keep some money for good winter tires. Most BC mountain highways require them from October, even with all-wheel drive.')
  else if (a.use === 'first' && a.age === 'new') out.push('Start simple. Pick a size you can park easily, then look at the options.')
  else if (a.use === 'first') out.push('Start simple. A clean history, even tire wear and a cold engine that sounds right matter more than the options list.')
  else if (a.care === 'park') out.push('Go short, with a good backup camera. Park it yourself on the test drive.')
  else if (a.care === 'fuel') out.push('Look at a small car or a hybrid first. Tell me how many kilometres you drive in a week.')
  else if (a.care === 'space') out.push('Look at a compact SUV. Bring the biggest thing you carry and put it in the trunk.')
  else if (a.care === 'tech') out.push('Pair your phone and use the screen while the car is parked. If it annoys you on day one, it will annoy you every day.')
  else out.push('A small car or a compact SUV covers most people. Drive one of each on the same day and you will know.')

  if ((a.use === 'snow' || a.care === 'grip') && !out[0].includes('winter tires')) out.push('For snow, look for all-wheel drive and plan for good winter tires.')
  else if (a.care === 'cost') out.push('Ask for the insurance cost before you pick. It changes from car to car.')
  else if (a.care === 'fuel' && kind !== 'ev' && !out[0].includes('hybrid')) out.push('Ask me about a hybrid version too.')

  if (a.age === 'any') out.push('New comes with the full factory warranty. Used usually costs less, but we check it properly first.')
  if (a.age === 'used') out.push(`Since it's used, we look at the tires, the brakes and ${kind === 'ev' ? 'the battery' : 'a cold start'} first.`)
  if (a.trade === 'owe') out.push('Bring your loan details, so we know exactly where you stand.')
  return out
}
