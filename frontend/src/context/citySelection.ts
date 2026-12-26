// Profile data is the only persisted city for an authenticated user.
export function resolveSharedCity(profileCity: string | undefined, allCitiesSelected: boolean, guestCity: string): string {
  return allCitiesSelected ? 'All' : profileCity || guestCity;
}
