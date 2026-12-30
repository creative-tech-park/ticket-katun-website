import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { API, deviceToken, eventBySlug, gateLogin, loginOwner, manualEntry } from './helpers'

/**
 * Seller activates a printed ticket; gate admits it once, rejects the copy as ALREADY USED,
 * says NOT ACTIVATED for an unsold ticket and INVALID for a fake code; the owner reverts the check-in.
 */
test('seller activation, gate check-in, copies, fakes and owner override', async ({ page, request, browser }) => {
  const ev = await eventBySlug(request, 'artcell-live-dhaka-2026')
  // Two unsold VIP printed tickets (VIP has no seller ranges in the demo data).
  const codes = await (await request.get(`${API}/api/v1/dev/e2e-codes?event=${ev.id}&type=VIP&n=2`)).json()
  const [sell, unsold] = codes.data as Array<{ serial: number; code: string }>

  // Seller (PWA, manual entry because there is no camera in CI).
  await gateLogin(page, '01710000003', 'sell', 'Artcell Live Dhaka 2026')
  await manualEntry(page, sell!.serial, sell!.code)
  await expect(page.getByText('Ready to sell')).toBeVisible()
  await fitsSmallPhone(page)
  await page.getByLabel('Customer phone').fill('01712345678')
  await page.getByRole('button', { name: 'Confirm sale & activate' }).click()
  await expect(page.getByText('Activated', { exact: true })).toBeVisible()

  // Gate staff.
  const gate = await browser.newPage()
  await gateLogin(gate, '01720000003', 'gate', 'Artcell Live Dhaka 2026', 'Gate 2 – VIP')
  await manualEntry(gate, sell!.serial, sell!.code)
  await expect(gate.getByText('VALID', { exact: true })).toBeVisible()
  await gate.getByRole('button', { name: 'VALID — Approve' }).click()
  await expect(gate.getByText('ENTERED', { exact: true })).toBeVisible()
  await gate.getByRole('button', { name: 'Tap to scan next' }).click()

  await manualEntry(gate, sell!.serial, sell!.code)
  await expect(gate.getByText('ALREADY USED')).toBeVisible()
  await gate.getByRole('button', { name: 'Tap to scan next' }).click()

  await manualEntry(gate, unsold!.serial, unsold!.code)
  await expect(gate.getByText(/NOT ACTIVATED/)).toBeVisible()
  await gate.getByRole('button', { name: 'Tap to scan next' }).click()

  await manualEntry(gate, sell!.serial, 'ZZZZ-ZZZZ')
  await expect(gate.getByText('INVALID / FAKE')).toBeVisible()

  // Owner override.
  await loginOwner(page)
  await page.goto(`/organizer/events/${ev.id}?tab=manage`)
  await page.getByLabel('Serial', { exact: true }).fill(String(sell!.serial))
  await page.getByRole('button', { name: 'Search' }).click()
  await page.getByRole('cell', { name: new RegExp(String(sell!.serial)) }).first().click()
  await page.getByLabel('Reason').fill('Guest stepped out to the car park')
  await page.getByRole('button', { name: 'Revert check-in' }).click()
  await expect(page.getByText(/Check-in reverted/)).toBeVisible()
})

/** A sale with the seller's own number: the ticket has no customer, like one activated in bulk. */
async function sellWithoutCustomer(request: APIRequestContext, n: number) {
  const ev = await eventBySlug(request, 'artcell-live-dhaka-2026')
  const codes = (await (await request.get(`${API}/api/v1/dev/e2e-codes?event=${ev.id}&type=VIP&n=${n}`)).json()).data as Array<{ serial: number; code: string; path: string }>
  const headers = { Authorization: 'Bearer ' + (await deviceToken(request, '01710000003', 'sell')), Accept: 'application/json' }
  for (const c of codes) {
    const found = await (await request.post(API + '/api/v1/seller/scan', { headers, data: { event_id: ev.id, serial: c.serial, manual_code: c.code } })).json()
    const sold = await request.post(API + '/api/v1/seller/activate', { headers, data: { ticket_id: found.ticket.id, buyer_phone: '01710000003', sale_method: 'cash' } })
    expect((await sold.json()).result).toBe('activated')
  }
  return codes
}
/** What the guest types in the box on the ticket page. */
async function typeOnTicketPage(request: APIRequestContext, path: string, phone: string) {
  const r = await request.post(`${API}/api/v1/public/verify/${path.split('/').pop()}/phone`, { headers: { Accept: 'application/json', 'X-TK-Device': 'e2e-device-' + phone }, data: { phone } })
  expect(r.ok()).toBe(true)
}

/** On a small phone everything on the card, buttons included, is in view without scrolling. */
async function fitsSmallPhone(page: Page) {
  const before = page.viewportSize()!
  await page.setViewportSize({ width: 360, height: 560 })
  const hidden = () => page.getByRole('alertdialog').evaluate((c) => {
    const box = c.firstElementChild!
    return Math.max(box.scrollHeight - box.clientHeight, box.scrollWidth - box.clientWidth, Math.ceil(c.lastElementChild!.getBoundingClientRect().bottom - innerHeight))
  })
  await expect.poll(hidden).toBeLessThanOrEqual(0)
  await page.setViewportSize(before)
}

test('gate adds a missing customer number like a PIN, and the copy shows who entered', async ({ page, request }) => {
  const [tk] = await sellWithoutCustomer(request, 1)
  await gateLogin(page, '01720000003', 'gate', 'Artcell Live Dhaka 2026', 'Gate 2 – VIP')
  await manualEntry(page, tk!.serial, tk!.code)
  await expect(page.getByText('VALID', { exact: true })).toBeVisible()
  await expect(page.getByText('017*****003')).toHaveCount(0) // the seller's own number is not the customer's

  const box = page.getByLabel('Full phone number, 11 digits')
  await expect(box).toHaveAttribute('inputmode', 'numeric')
  await expect(box).toHaveCSS('opacity', '0')
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await expect(save).toBeDisabled()
  await box.pressSequentially('01712')
  await expect(page.getByText('*****', { exact: true })).toBeVisible()
  await box.pressSequentially('3456789') // a 12th digit is ignored
  await expect(page.getByText('***********', { exact: true })).toBeVisible()
  await expect(page.getByText('11/11')).toBeVisible()
  await save.click()
  await expect(page.getByText('Customer saved 017*****678')).toBeVisible()
  await page.getByRole('button', { name: 'VALID — Approve' }).click()
  await expect(page.getByText('ENTERED', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tap to scan next' }).click()

  await manualEntry(page, tk!.serial, tk!.code)
  const card = page.getByRole('alertdialog')
  await expect(card.getByText('ALREADY USED')).toBeVisible()
  await fitsSmallPhone(page)
  await expect(card.getByText('017*****678')).toBeVisible()
  await expect(card.getByText(/^Entered: .*\d{4}.*Gate 2 – VIP$/)).toBeVisible()
  await expect(card.getByText('Scanned with: Android')).toBeVisible()
  await expect(card.getByText(/^Activated: .*\d{4}/)).toBeVisible()
  await expect(card.getByText(/^Sold by .*, 01711-223346$/)).toBeVisible()
  await expect(card.getByLabel('Full phone number, 11 digits')).toHaveCount(0)
})

test('gate sees numbers typed on the ticket page, checks one in full, and can always just approve', async ({ page, request }) => {
  const [one, two] = await sellWithoutCustomer(request, 2)
  await typeOnTicketPage(request, one!.path, '01811111001')
  for (const p of ['01811111001', '01922222002']) await typeOnTicketPage(request, two!.path, p)

  await gateLogin(page, '01720000003', 'gate', 'Artcell Live Dhaka 2026', 'Gate 2 – VIP')
  await manualEntry(page, one!.serial, one!.code)
  await expect(page.getByText('018*****001')).toBeVisible()
  const box = page.getByLabel('Full phone number, 11 digits')
  await box.pressSequentially('01811111002')
  await expect(page.getByText('Does NOT match')).toBeVisible()
  await expect(box).not.toBeFocused() // the phone's keypad closes once all digits are in
  await fitsSmallPhone(page)
  await page.getByRole('button', { name: 'Clear the number' }).click()
  await box.pressSequentially('01211111001')
  await expect(page.getByText('Enter a valid Bangladeshi mobile number')).toBeVisible()
  await box.press('Backspace')
  await page.getByRole('button', { name: 'Clear the number' }).click()
  await box.pressSequentially('01811111001')
  await expect(page.getByText('Phone matches 018*****001')).toBeVisible()
  await page.getByRole('button', { name: 'VALID — Approve' }).click()
  await expect(page.getByText('ENTERED', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tap to scan next' }).click()

  await manualEntry(page, two!.serial, two!.code)
  await expect(page.getByText('018*****001')).toBeVisible()
  await expect(page.getByText('019*****002')).toBeVisible()
  await fitsSmallPhone(page)
  await page.getByRole('button', { name: 'VALID — Approve' }).click()
  await expect(page.getByText('ENTERED', { exact: true })).toBeVisible()
})
