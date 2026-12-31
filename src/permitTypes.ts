export const SHOOTING = 'Shooting Permit'

/** What each type covers, following the definitions in the city's dataset. */
const INFO: Record<string, { label: string; description: string }> = {
  [SHOOTING]: {
    label: 'Filming',
    description: 'Scheduled shoots for TV, movies, commercials, photography and more.',
  },
  'Theater Load in and Load Outs': {
    label: 'Theater',
    description: 'Parking for trucks moving sets and equipment in or out of a theater. No filming.',
  },
  'Rigging Permit': {
    label: 'Rigging',
    description: 'Setting up a location, such as dressing the set, before filming starts.',
  },
  'DCAS Prep/Shoot/Wrap Permit': {
    label: 'Filmed on City Property',
    description: 'Setup, filming or cleanup at a city-run building, such as a courthouse.',
  },
}
export const typeInfo = (type: string) => INFO[type] ?? { label: type, description: '' }

/** Only filming permits are "shoots"; any other mix is "permits". */
export const nounFor = (types: string[]) => (types.length === 1 && types[0] === SHOOTING ? 'shoot' : 'permit')
