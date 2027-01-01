/**
 * Ready zones, so a seller does not start with an empty page. Names only: the rider's prices are the seller's to fill in, and
 * every name can be changed. They follow how shops that deliver in these places group them, as read on 1 January 2027:
 * - Lagos: the zones of Shortcaike Beauty Store (Mainland A to E, Island A and B), and the three mainland zones of Lagos
 *   Logistics, which keep the Ikotun, Egbeda side and the Festac, Isolo side apart.
 * - Abuja: Veg Express (Central, Inner, Outer), and Denenu Adornment for the places farther out.
 * - Rivers: no rider or shop was found that publishes its zones. The places are the ones that Peng Logistics, Frozen Mart and
 *   Handcare Pharmacy deliver to, put together by the roads they share. Somebody who knows Port Harcourt should look at it.
 */
export const READY_ZONES: Record<string, string[]> = {
  Rivers: [
    'D-Line, Mile 1, Mile 3, Diobu, Borokiri',
    'GRA, Rumuola',
    'Trans Amadi, Peter Odili, Abuloma, Woji, Elelenwo',
    'Ada George, Rumuigbo, Mgbuoba, Ozuoba',
    'Rumuokoro, Eliozu, Rukpokwu, Eneka',
    'Choba, Alakahia, Rumuosi, Aluu',
    'Oyigbo, Iriebe',
    'Eleme, Onne',
    'Igwuruta, Omagwa, Isiokpo',
  ],
  Lagos: [
    'Ikeja, Ogba, Berger, Agege',
    'Yaba, Surulere, Gbagada, Maryland, Ojota',
    'Iyana Ipaja, Egbeda, Ikotun, Igando, Dopemu, Abule Egba',
    'Festac, Amuwo, Okota, Isolo',
    'Apapa, Trade Fair, Okoko, Ojo',
    'Victoria Island, Ikoyi, Marina, Lekki',
    'Ajah, Abraham Adesanya, Badore, Sangotedo',
    'Ikorodu',
    'Badagry',
    'Epe',
  ],
  'Abuja (FCT)': [
    'Wuse, Maitama, Garki, Asokoro, Utako, Jabi',
    'Gwarinpa, Life Camp, Katampe, Kado, Mabushi, Guzape, Durumi',
    'Kubwa, Dawaki',
    'Lugbe, Airport Road',
    'Apo, Lokogoma, Galadimawa',
    'Karu, Nyanya',
    'Kuje, Gwagwalada',
  ],
};
/** "Lekki, Ajah and VI" is three places with one price. */
export const placesOf = (area: string) => area.split(/,|\band\b|&/i).map((p) => p.trim()).filter(Boolean);
/** The ready zones a seller has not got yet, judged by the places in them. */
export const readyFor = (state: string, have: string[]) => {
  const taken = new Set(have.flatMap(placesOf).map((p) => p.toLowerCase()));
  return (READY_ZONES[state] ?? []).filter((z) => !placesOf(z).some((p) => taken.has(p.toLowerCase())));
};
