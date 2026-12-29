// Everything that can change about Garry's details lives here.
export const config = {
  name: 'Garry Chauhan',
  phone: '236-863-4207',
  phoneE164: '+12368634207',
  whatsapp: '12368634207', // Garry confirmed it is the same number as the phone
  instagram: 'garrychauhann',

  // Where Garry works right now. Change it here and the whole page follows.
  dealer: {
    name: 'Marine Chrysler',
    fullName: 'Marine Chrysler Dodge Jeep Ram',
    // The registered name and dealer number (BC's public dealer register). They have to be on anything that advertises cars.
    legal: 'Marine Chrysler Dodge Jeep Ltd.',
    number: '9121',
    street: '450 SE Marine Dr',
    city: 'Vancouver, BC V5X 4V2',
    maps: 'https://www.google.com/maps/search/?api=1&query=Marine+Chrysler+Dodge+Jeep+Ram+450+SE+Marine+Dr+Vancouver',
    // BC holidays, when the hours below may not be right. Add next year's dates each December.
    holidays: ['2027-01-01', '2027-02-15', '2027-03-26', '2027-05-24', '2027-07-01', '2027-08-02', '2027-09-06', '2027-09-30', '2027-10-11', '2027-11-11', '2027-12-25'],
    // Holidays when Garry said the dealership is open. The hours can still be shorter, so the page says to message first.
    openHolidays: ['2027-01-01'],
    // 0 = Sunday. Opening and closing hour, 24h clock, Vancouver time.
    hours: { 0: [11, 17], 1: [9, 20], 2: [9, 20], 3: [9, 20], 4: [9, 20], 5: [9, 18], 6: [9, 18] },
  },

  // Google Apps Script web app address (see SETUP.md). While this is empty, photos and
  // bookings go through the visitor's own WhatsApp, texts or share sheet.
  inboxUrl: '',

  siteUrl: 'https://gcwyss-hub.github.io/garrychauhan/',
}
