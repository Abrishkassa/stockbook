/**
 * A full-document navigation is deliberate here: /api/session/expired is a route handler
 * that clears the httpOnly cookie and answers with a 303 to /login. A client-side
 * router.push would try to read that response as a React Server Component payload.
 */
export function expireSession(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/api/session/expired");
}
