/** What each type covers, following the definitions in the city's dataset. */
const INFO: Record<string, { label: string; description: string }> = {
  'Shooting Permit': {
    label: 'Filming',
    description: 'TV, movies, commercials, photography and more.',
  },
  'Rigging Permit': {
    label: 'Rigging',
    description: 'Setting up a location before filming starts.',
  },
  'DCAS Prep/Shoot/Wrap Permit': {
    label: 'Filmed on City Property',
    description: 'Setup, filming or cleanup at a city building, such as a courthouse.',
  },
}
export const typeInfo = (type: string) => INFO[type] ?? { label: type, description: '' }
