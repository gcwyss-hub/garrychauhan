// The permission the customer signs. The page shows it and the PDF prints it from here, so they can never say different things.
// BC's Business Practices and Consumer Protection Act, section 107: a credit report needs the person's consent, shown prominently
// and in clear words in the application, and it has to be possible to prove it. So: bold, right above the signature, in the same file.
import { config } from '../config.js'
const { legal, number } = config.dealer
export const SIGN_TITLE = 'Permission to check my credit'
export const SIGN_TEXT = [
  { t: `I give ${legal} (Dealer #${number}), and the lenders it sends my application to, permission to get my credit report from Equifax and TransUnion. They use it to see if I can get a car loan, and on what terms.`, bold: true },
  { t: 'They can use my answers, my papers and the report for this loan, share them with each other, and give my details to Equifax and TransUnion to find my file.' },
  { t: `I can change my mind later by messaging ${config.name} at ${config.phone}.` },
  { t: 'What I wrote is true. Signing or typing my initials here counts as my signature.' },
]
