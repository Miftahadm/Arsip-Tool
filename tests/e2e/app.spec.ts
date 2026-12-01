import { expect, test } from '@playwright/test';

test.describe('Cloud Local & OCR E2E Flows', () => {
  test('renders simple Indonesian overview dashboard with purpose and visual feature cards', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(
      page.getByText('Simpan, Rapikan, dan Cari Dokumen Penting Langsung dari Perangkat Anda')
    ).toBeVisible();
    await expect(page.getByText('Fitur yang Tersedia di Aplikasi Ini')).toBeVisible();
    await expect(page.getByText('Pindai & Luruskan Dokumen Miring')).toBeVisible();
  });

  test('allows saving a scanned document into the offline archive and searching OCR text', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Mulai Pindai Dokumen/i }).click();
    await expect(page.getByText('Perspective Scanner & OCR Studio')).toBeVisible();

    const textArea = page.locator('textarea');
    await textArea.fill('INVOICE NO: E2E-2026-991\nCLIENT: Nusantara Digital Archive');

    await page.getByRole('button', { name: /Save to Archive/i }).click();
    await expect(page.getByText('Document Archive & OCR Search')).toBeVisible();
    await expect(page.getByText('E2E-2026-991')).toBeVisible();

    const searchBox = page.getByPlaceholder(/Find text inside this document/i);
    await searchBox.fill('Nusantara');
    await expect(page.getByText('1 match in PDF text')).toBeVisible();
  });

  test('navigates to Admin console and supports passcode setup/login with 2011', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Admin', exact: true }).click();

    const claimHeading = page.getByText('Initialize Admin Passcode');
    const loginHeading = page.getByText('Central Admin Console');

    if (await claimHeading.isVisible()) {
      await page.locator('#admin-passcode-input').fill('2011');
      await page.locator('#admin-passcode-confirm').fill('2011');
      await page.getByRole('button', { name: /Save & Unlock Admin Console/i }).click();
    } else if (await loginHeading.isVisible()) {
      await page.locator('#admin-passcode-input').fill('2011');
      await page.getByRole('button', { name: /Unlock Admin Console/i }).click();
    }

    await expect(page.getByText('Admin UI & Asset Management')).toBeVisible();
  });
});
