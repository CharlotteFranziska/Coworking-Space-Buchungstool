import { expect, test } from '@playwright/test'

test('Kunde bucht einen Arbeitsplatz mit Equipment für eine Woche', async ({ page }) => {
  await page.goto('/?ansicht=liste')
  await expect(page.getByRole('heading', { name: 'Arbeitsplätze & Räume' })).toBeVisible()

  await page.getByLabel('Einheit').selectOption('week')
  const card = page.getByRole('article').filter({ hasText: 'Flex Desk 1' })
  await expect(card.getByText('Verfügbar')).toBeVisible()
  await card.getByRole('link', { name: 'Buchen' }).click()

  await expect(page.getByText('7 Tage', { exact: true })).toBeVisible()
  await page.getByLabel('Anzahl Headset').fill('1')
  await expect(page.getByText('Equipment: Headset')).toBeVisible()
  await page.getByRole('button', { name: 'Verbindlich buchen' }).click()
  await expect(page.getByRole('heading', { name: 'Buchung bestätigt' })).toBeVisible()

  await page.getByRole('link', { name: 'Zu meinen Buchungen' }).click()
  await expect(page.getByText('Flex Desk 1')).toBeVisible()
  await expect(page.getByText('Bestätigt')).toBeVisible()
  await expect(page.getByText('Equipment: Headset')).toBeVisible()
})

test('Kunde wählt im 3D-Plan einen Raum und bucht einen einzelnen Platz', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.plan-canvas canvas')).toBeVisible()

  await page.getByRole('button', { name: /Private Office 1/ }).click()
  const card = page.getByRole('article')
  await card.getByRole('link', { name: 'Ganzen Raum buchen' }).click()

  await page.getByLabel(/Einzelnen Platz/).check()
  await page.getByRole('button', { name: 'Platz 2', exact: true }).click()
  await page.getByRole('button', { name: 'Verbindlich buchen' }).click()
  await expect(page.getByText('Private Office 1, Platz 2')).toBeVisible()

  await page.getByRole('link', { name: 'Weitere Plätze ansehen' }).click()
  await expect(page.getByRole('button', { name: /Private Office 1/ })).toContainText('2 von 3 frei')
})
