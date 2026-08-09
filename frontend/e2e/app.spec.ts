import { expect, test } from '@playwright/test'

// Block the service worker: on first load it takes control and calls
// window.location.reload() (see src/main.tsx), which races the test.
test.use({ serviceWorkers: 'block' })

test('renders today dashboard shell', async ({ page }) => {
  // The app gates on auth: without a token it renders the login page, not the
  // Today dashboard. Seed a token before any page script runs.
  await page.addInitScript(() => {
    window.localStorage.setItem('token', 'e2e-test-token')
  })

  // Keep the test hermetic under `npm run preview` (no backend/proxy): stub the
  // API calls the dashboard fires on mount so it renders the static shell.
  await page.route('**/api/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ cards: [], local_day: '2024-01-01', content: '' }),
    })
  })

  await page.goto('/')
  await expect(page.getByText('今天有')).toBeVisible()
  await expect(page.getByText('此刻,你感觉——')).toBeVisible()
})
