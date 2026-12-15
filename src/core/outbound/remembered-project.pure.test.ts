import { describe, expect, it } from 'vitest'
import { rememberedProject } from './remembered-project'

const ids = ['desk', 'slide']

describe('rememberedProject', () => {
  it('F21 Given the newest recent project is writable when choosing the default then it is chosen', () => {
    expect(rememberedProject('["slide","desk"]', ids)).toBe('slide')
  })
  it('F21 Given the newest recent project is no longer writable when choosing the default then the next one is chosen', () => {
    expect(rememberedProject('["gone","desk"]', ids)).toBe('desk')
  })
  it.each([
    ['nothing stored', null],
    ['an empty list', '[]'],
    ['invalid JSON', '{'],
    ['an object', '{"0":"slide"}'],
    ['non-string entries', '[1,null,{"id":"slide"}]'],
    ['only unknown projects', '["gone"]'],
  ])(
    'F21 Given %s when choosing the default then no project is chosen',
    (_, stored) => {
      expect(rememberedProject(stored, ids)).toBe('')
    },
  )
})
