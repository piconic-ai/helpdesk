import { test, expect } from './harness.mjs'

test('F21-AC10 サイドバーで開いたプロジェクトが、新しい会話の初期値になる', async ({
  page,
  scene,
}) => {
  const project = page.locator('select[name="product"]')
  await page.goto(scene.origin + '/')
  await page.getByRole('button', { name: 'すべてのプロジェクト' }).click()
  await page.locator('a[href="/?product=slide"]').click()

  await page.goto(scene.origin + '/new')
  await expect(project).toHaveValue('slide')
  await expect(page.locator('.composer-addresses').first()).toContainText(
    'support@example.com',
  )

  // An explicit project in the address wins over the remembered one.
  await page.goto(scene.origin + '/new?product=desk')
  await expect(project).toHaveValue('desk')

  // The form submits what the form shows, not a stale server guess.
  await page.goto(scene.origin + '/new')
  await expect(project).toHaveValue('slide')
  await project.selectOption('desk')
  await expect(page.locator('.composer-addresses').first()).toContainText(
    'desk@example.com',
  )
})
