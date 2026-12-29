/**
 * Turns the `callback` in a sign-in link into a page on this site, or null when it points anywhere else.
 * The session is already stored for this site, so a token is never added to the address.
 */
export const getSignInCallbackPath = (search: string, origin = window.location.origin): string | null => {
  const callback = new URLSearchParams(search).get('callback');
  if (!callback) return null;
  try {
    const url = new URL(callback, origin);
    if (url.origin !== origin || url.username || url.password) return null;
    // Coming back to the sign-in pages would loop.
    if (/^\/auth(\/|$)/i.test(url.pathname)) return null;
    // A path such as "//evil.example" would be read as another website.
    const path = `/${url.pathname.replace(/^\/+/, '')}`;
    return `${path}${url.search}${url.hash}`;
  } catch {
    return null;
  }
};
