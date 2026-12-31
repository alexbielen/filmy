export const SHOOTING = 'Shooting Permit'
const LABELS: Record<string, string> = {
  [SHOOTING]: 'Filming',
  'Theater Load in and Load Outs': 'Theater',
  'Rigging Permit': 'Rigging',
  'DCAS Prep/Shoot/Wrap Permit': 'City property',
}
export const typeLabel = (type: string) => LABELS[type] ?? type

/** Only filming permits are "shoots"; any other mix is "permits". */
export const nounFor = (types: string[]) => (types.length === 1 && types[0] === SHOOTING ? 'shoot' : 'permit')
