// A Cloudflare Zero Trust team name is one DNS label; the team domain is that
// label under cloudflareaccess.com. Settings carry only the label, so a typo in
// a masked field cannot turn into a malformed issuer URL.
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** The Access issuer for a team name, or null when the name is not usable. */
export function accessIssuer(team: string | undefined) {
  const name = (team ?? '').trim().toLowerCase()
  return label.test(name) ? `https://${name}.cloudflareaccess.com` : null
}
