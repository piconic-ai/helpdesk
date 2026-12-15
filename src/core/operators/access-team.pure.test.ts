import { expect, it } from 'vitest'
import { accessIssuer } from './access-team'

it.each([
  ['a team name', 'helpdesk', 'https://helpdesk.cloudflareaccess.com'],
  ['hyphens inside', 'my-team-1', 'https://my-team-1.cloudflareaccess.com'],
  ['one character', 'a', 'https://a.cloudflareaccess.com'],
  ['surrounding space', ' helpdesk\n', 'https://helpdesk.cloudflareaccess.com'],
  ['upper case', 'HelpDesk', 'https://helpdesk.cloudflareaccess.com'],
  [
    '63 characters',
    'a'.repeat(63),
    `https://${'a'.repeat(63)}.cloudflareaccess.com`,
  ],
])('F01-AC11: accepts %s', (_name, team, issuer) => {
  expect(accessIssuer(team)).toBe(issuer)
})

it.each([
  ['unset', undefined],
  ['empty', ''],
  ['blank', '   '],
  ['a full domain', 'helpdesk.cloudflareaccess.com'],
  ['a URL', 'https://helpdesk.cloudflareaccess.com'],
  ['a trailing slash', 'helpdesk/'],
  ['a path', 'helpdesk/path'],
  ['a port', 'helpdesk:8443'],
  ['credentials', 'user@evil.example'],
  ['a leading hyphen', '-helpdesk'],
  ['a trailing hyphen', 'helpdesk-'],
  ['an underscore', 'help_desk'],
  ['an inner space', 'help desk'],
  ['a non-ASCII letter', 'hélpdesk'],
  ['64 characters', 'a'.repeat(64)],
])('F01-AC11: rejects %s', (_name, team) => {
  expect(accessIssuer(team)).toBeNull()
})
