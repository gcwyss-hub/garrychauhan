// Every page of the site, in menu order. extra: in the menu, but not in the top bar or the home page pictures. The menu, the "look around" pictures and the "next" links all come from here.
export const PAGES = [
  { id: 'find', menu: 'Find your car', tile: 'Find your car', line: 'Fill in one sentence. I take it from there.', img: 'tile-find', at: 42 },
  { id: 'buying', menu: 'How buying works', tile: 'How buying works', line: 'From your first message to the keys.', img: 'tile-buying', at: 12 },
  { id: 'first-car', menu: 'First car', tile: 'First car?', line: 'Or new in Canada. Start here.', img: 'tile-first', at: 9 },
  { id: 'trade-in', menu: 'Trade-ins', tile: 'Trading it in', line: 'What to do first, and what to skip.', img: 'tile-trade', at: 38 },
  { id: 'work', menu: 'My work', tile: 'My work', line: 'Edits, websites and random things.', img: 'tile-work', at: 42 },
  { id: 'play', menu: 'Play with the Jeep', tile: 'Play with it', line: 'Spin it, paint it, turn the sun down.', img: 'tile-play', at: 44 },
  { id: 'park', menu: 'Park it', tile: 'Park it', line: 'One spot, one Jeep. How fast are you?', img: 'tile-park', at: 50, extra: true },
  { id: 'credit', menu: 'Credit app', tile: 'Credit app', line: 'Fill it in and send it to me.', img: 'tile-first', at: 9, extra: true },
  { id: 'questions', menu: 'Questions', tile: 'Questions', line: 'Short answers, in plain words.', img: 'tile-questions', at: 9 },
]

// The parts of the Jeep on the home page, in the order they come forward, and where each one leads.
export const PARTS = [
  { id: 'find', name: 'Find your car', line: 'Fill in one sentence. I take it from there.', go: 'Open the door' },
  { id: 'buying', name: 'How buying works', line: 'From your first message to the keys.', go: 'Look under the hood' },
  { id: 'first-car', name: 'First car?', line: 'Or new in Canada. Start here.', go: 'Take a seat' },
  { id: 'trade-in', name: 'Trading it in', line: 'What to do first, and what to skip.', go: 'See the steps' },
  { id: 'work', name: 'My work', line: 'Edits, websites and random things.', go: 'Take a look' },
  { id: 'park', name: 'Park it', line: 'One spot, one Jeep. How fast are you?', go: 'Take the wheel' },
]
