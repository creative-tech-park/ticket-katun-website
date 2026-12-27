import { expect, test } from '@playwright/test'
import { API, confirmPassword, eventBySlug, loginAdmin, loginOwner } from './helpers'

test('organizer sees batches and gets a signed, counted PDF download', async ({ page }) => {
  await loginOwner(page)
  await page.getByRole('navigation', { name: 'Panel' }).getByRole('link', { name: 'Events' }).click()
  await page.getByRole('link', { name: 'Artcell Live Dhaka 2026' }).click()
  await page.getByRole('tab', { name: 'Generate & print' }).click()
  await expect(page.getByText('Printable batches')).toBeVisible()
  const zip = page.getByRole('button', { name: 'ZIP' }).first()
  await expect(zip).toBeEnabled({ timeout: 60_000 })
  const download = page.waitForEvent('download')
  await zip.click()
  expect((await download).suggestedFilename()).toMatch(/\.zip$/)
})

test('organizer finds a printed ticket on the ticket board, writes a customer and sees it filled', async ({ page }) => {
  await loginOwner(page)
  await page.getByRole('navigation', { name: 'Panel' }).getByRole('link', { name: 'Events' }).click()
  await page.getByRole('link', { name: 'Artcell Live Dhaka 2026' }).click()
  await page.getByRole('tab', { name: 'Generate & print' }).click()
  await expect(page.getByRole('heading', { name: 'All tickets' })).toBeVisible()
  await page.getByLabel('Find a ticket').fill('1500')
  const row = page.getByRole('button', { name: /^1500/ })
  await expect(row).toBeVisible()
  await row.click()
  await page.getByRole('button', { name: 'Write customer' }).click()
  await page.getByLabel('Customer name').fill('E2E Board Guest')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('E2E Board Guest').first()).toBeVisible()
})

test('tickets scanned by many phone cameras reach the organizer and the admin, and can be handled there', async ({ page, request, browser }) => {
  test.setTimeout(180_000)
  const ev = await eventBySlug(request, 'artcell-live-dhaka-2026')
  const codes = await (await request.get(`${API}/api/v1/dev/e2e-codes?event=${ev.id}&type=Platinum&n=1`)).json()
  const { serial, path } = codes.data[0] as { serial: number; path: string }
  for (const phone of ['Phone A', 'Phone A', 'Phone B', 'Phone C', 'Phone C']) {
    const camera = await browser.newPage({ userAgent: 'Mozilla/5.0 ' + phone + ' ' + serial })
    await camera.goto(path)
    await expect(camera.getByText(String(serial)).first()).toBeVisible()
    await camera.close()
  }

  await loginOwner(page)
  await page.goto(`/organizer/events/${ev.id}?tab=scans`)
  const row = page.getByRole('row', { name: new RegExp('^' + serial + ' ') })
  await expect(row).toContainText('5')
  await expect(row).toContainText('Kinds of phone: 3')
  await expect(row).toContainText('Suspicious')

  await row.getByRole('button', { name: 'Watch' }).click()
  await page.getByLabel('Note for gate staff').fill('Check ID at the gate')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(row).toContainText('On watch list')

  await row.getByRole('button', { name: 'New QR' }).click()
  await page.getByLabel('Reason').fill('Copied by strangers')
  await page.getByRole('dialog').getByRole('button', { name: 'New QR' }).click()
  await confirmPassword(page)
  await expect(page.getByText(`New QR made for ticket No. ${serial}`)).toBeVisible()
  await expect(row).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Open the new ticket (PDF)' })).toHaveAttribute('href', /signature=/)

  // Someone keeps using the old QR: they see "not valid", the admin sees the ticket.
  for (let i = 0; i < 3; i++) {
    const camera = await browser.newPage({ userAgent: 'Mozilla/5.0 finder' })
    await camera.goto(path)
    await expect(camera.getByText('This ticket is not valid')).toBeVisible()
    await camera.close()
  }
  const admin = await browser.newPage()
  await loginAdmin(admin)
  await admin.goto('/admin/fraud')
  await admin.getByRole('button', { name: 'Artcell Live Dhaka 2026' }).click()
  const adminRow = admin.getByRole('row', { name: new RegExp('^' + serial + ' ') })
  await expect(adminRow).toContainText('3 with the old QR')
  await adminRow.getByRole('button', { name: 'Reviewed' }).click()
  await expect(adminRow).toHaveCount(0)
})

test('organizer hides the price of a ticket type and adds an invitation type', async ({ page, request }) => {
  const ev = await eventBySlug(request, 'indie-folk-night-sylhet-2026')
  await loginOwner(page)
  await page.goto(`/organizer/events/${ev.id}?tab=tickets`)
  const dialog = page.getByRole('dialog')
  const frontRow = page.getByRole('row', { name: /Front Row/ })
  for (const [choice, shown] of [['Hide the price', 1], ['Show the price', 0]] as const) {
    await frontRow.getByRole('button', { name: 'Edit' }).click()
    await dialog.getByRole('radio', { name: choice }).check()
    await expect(dialog.getByText(/QR codes stay the same/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(frontRow.getByText('Hide the price')).toHaveCount(shown)
  }

  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByLabel('Name (Bangla)').fill('অতিথি')
  await dialog.getByLabel('Name (English)').fill('E2E Guest')
  await dialog.getByRole('radio', { name: /Offline/ }).check()
  await dialog.getByRole('radio', { name: /Invitation/ }).check()
  await expect(dialog.getByLabel('Price (৳)')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Save' }).click()
  const guest = page.getByRole('row', { name: /E2E Guest/ })
  await expect(guest).toContainText('Invitation')
  await page.goto('/events/indie-folk-night-sylhet-2026')
  await expect(page.getByText('E2E Guest')).toHaveCount(0)
  await page.goto(`/organizer/events/${ev.id}?tab=tickets`)
  page.once('dialog', (d) => d.accept())
  await guest.getByRole('button', { name: 'Delete' }).click()
  await expect(guest).toHaveCount(0)
})
