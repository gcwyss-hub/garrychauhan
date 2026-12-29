// "First car, new here": tick what fits you, get the list to bring. The usual papers, not a promise from any lender.
export const SITUATIONS = [
  { id: 'permit', label: "I'm on a work permit" },
  { id: 'student', label: "I'm a student" },
  { id: 'nocredit', label: 'No credit yet' },
  { id: 'badcredit', label: 'My credit is not great' },
  { id: 'cosign', label: 'Someone will co-sign' },
  { id: 'newjob', label: 'I just started my job' },
  { id: 'own', label: 'I work for myself' },
  { id: 'trade', label: 'I have a car to trade in' },
]
export function bringList(ids = []) {
  const has = i => ids.includes(i), out = ["Your driver's licence", 'Something with your address on it', 'Your bank details for the payments']
  if (has('own')) out.push('Your last tax papers and recent bank statements')
  else if (has('newjob')) out.push('Your job letter, with your pay and start date', 'Any pay stubs you have so far')
  else out.push('Your two or three latest pay stubs')
  if (has('permit')) out.push('Your work permit, so we can see how long it runs')
  if (has('student')) out.push('Your study permit, if you have one, and your school letter')
  if (has('badcredit')) out.push('Proof of anything you already paid off')
  if (has('cosign')) out.push('Your co-signer, with their own licence and pay stubs')
  if (has('trade')) out.push('The car, both keys, the service records and your loan details')
  return out
}
export function knowList(ids = []) {
  const has = i => ids.includes(i), out = []
  if (has('permit')) out.push('Some lenders work with work permits. They usually want the loan to fit the time you have left on it.')
  if (has('student')) out.push('Income matters here. If you work part time, a co-signer can help.')
  if (has('nocredit')) out.push('No credit is not the same as bad credit. A smaller loan that you pay on time builds it.')
  if (has('badcredit')) out.push('A debt you paid off and one you still owe are not the same thing to a lender. Pay the open ones first if you can.')
  if (has('cosign')) out.push('Tell your co-signer the truth: one missed payment can hurt both of your scores.')
  if (has('newjob')) out.push('Some lenders want to see a few months at the job. Your letter helps.')
  if (has('own')) out.push('Lenders look at the income on your tax papers, not at what you make in a good month.')
  if (has('trade')) out.push("If you owe more than your car is worth, that gap doesn't disappear. Ask me about it before you pick the next one.")
  return out
}
export function situationSentence(ids = []) {
  const say = { permit: "I'm on a work permit", student: "I'm a student", nocredit: "I don't have credit in Canada yet", badcredit: 'my credit is not great', cosign: 'I have someone who can co-sign', newjob: 'I just started my job', own: 'I work for myself', trade: 'I have a car to trade in' }
  const s = SITUATIONS.filter(x => ids.includes(x.id)).map(x => say[x.id])
  if (!s.length) return ''
  const t = s.length === 1 ? s[0] : `${s.slice(0, -1).join(', ')} and ${s.at(-1)}`
  return t.charAt(0).toUpperCase() + t.slice(1) + '.'
}
