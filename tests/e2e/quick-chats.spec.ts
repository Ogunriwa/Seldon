import { test, expect, type FileChooser } from '@playwright/test';

test.describe('Quick Chats Lifecycle (Sidebar Accordion, ChatHeader Rename & Delete)', () => {
  test('creates a quick chat via API, renames it inline via ChatHeader, verifies sidebar sync, and deletes it cleanly', async ({
    page,
    request,
  }) => {
    // 1. Seed a standalone quick chat via POST /api/conversations
    const createRes = await request.post('/api/conversations', {
      data: {
        firstMessage: 'arogundade@MacBook ~ % E2E Quick Chat Initial',
        model: 'gemma4:e4b',
      },
    });
    expect(createRes.ok()).toBe(true);
    const created = await createRes.json();
    const convId: string = created.id;

    try {
      // 2. Navigate to the Quick Chat page at desktop viewport so sidebar is open
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/c/${convId}`, { waitUntil: 'networkidle' });

      // Verify deriveInitialTitle stripped the terminal prompt prefix
      const headerButton = page.locator('header button[aria-haspopup="menu"]');
      await expect(headerButton).toContainText('E2E Quick Chat Initial');

      // 3. Open the top-left ChevronDown menu and click Rename
      await headerButton.click();
      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();
      await menu.getByRole('menuitem', { name: 'Rename' }).click();

      // 4. Type the new title into the inline input and press Enter
      const renameInput = page.getByRole('textbox', { name: 'Rename chat title' });
      await expect(renameInput).toBeVisible();
      await renameInput.fill('E2E Renamed Quick Chat');
      await renameInput.press('Enter');

      // Verify header button immediately updates to the new title
      await expect(headerButton).toContainText('E2E Renamed Quick Chat');

      // 5. Expand the Sidebar "Chats" accordion and verify the renamed chat appears
      const chatsAccordionBtn = page.locator('aside').getByRole('button', { name: 'Chats' });
      await chatsAccordionBtn.click();
      await expect(page.locator('aside').getByText('E2E Renamed Quick Chat')).toBeVisible();

      // 6. Open the top-left ChevronDown menu and delete the chat via the confirmation modal
      await headerButton.click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();

      const deleteDialog = page.getByRole('dialog');
      await expect(deleteDialog.getByText('Delete chat?')).toBeVisible();
      await deleteDialog.getByRole('button', { name: 'Delete' }).click();

      // Verify navigation back to '/' and that the chat is gone from SQLite
      await expect(page).toHaveURL('http://localhost:3000/');
      const checkRes = await request.get(`/api/conversations/${convId}`);
      expect(checkRes.status()).toBe(404);
    } finally {
      // Defensive cleanup in case an assertion failed mid-test
      await request.delete(`/api/conversations/${convId}`).catch(() => {});
    }
  });

  test('requires confirmation before deleting a chat from the /c list (CS-8)', async ({
    page,
    request,
  }) => {
    const createRes = await request.post('/api/conversations', {
      data: {
        firstMessage: 'E2E List Delete Chat',
        model: 'gemma4:e4b',
      },
    });
    expect(createRes.ok()).toBe(true);
    const created = await createRes.json();
    const convId: string = created.id;

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/c', { waitUntil: 'networkidle' });

      const row = page.locator('div.group', { hasText: 'E2E List Delete Chat' });
      await expect(row).toBeVisible();

      // 1. Clicking the trash icon opens the confirmation dialog instead of deleting
      await row.hover();
      await row.getByTitle('Delete Chat').click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Delete chat?')).toBeVisible();
      await expect(dialog.getByText(/E2E List Delete Chat/)).toBeVisible();

      // 2. Cancel keeps the chat in the list and in SQLite
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();
      await expect(row).toBeVisible();
      expect((await request.get(`/api/conversations/${convId}`)).status()).toBe(200);

      // 3. Confirming deletes the chat from the list and from SQLite
      await row.hover();
      await row.getByTitle('Delete Chat').click();
      await expect(dialog.getByText('Delete chat?')).toBeVisible();
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

      await expect(dialog).toBeHidden();
      await expect(row).toHaveCount(0);
      expect((await request.get(`/api/conversations/${convId}`)).status()).toBe(404);
    } finally {
      await request.delete(`/api/conversations/${convId}`).catch(() => {});
    }
  });

  test('the /c list rows and delete button are usable from the keyboard (A-9)', async ({ page, request }) => {
    const createRes = await request.post('/api/conversations', {
      data: { firstMessage: 'E2E Keyboard Delete Chat', model: 'gemma4:e4b' },
    });
    expect(createRes.ok()).toBe(true);
    const convId: string = (await createRes.json()).id;

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/c', { waitUntil: 'networkidle' });
      const deleteBtn = page.getByRole('button', { name: 'Delete E2E Keyboard Delete Chat' });
      await expect(deleteBtn).toHaveCSS('opacity', '0'); // hidden until hover or focus

      // Tab through the page (no mouse) until the delete button has focus
      let focused = false;
      for (let i = 0; i < 60 && !focused; i++) {
        await page.keyboard.press('Tab');
        focused = await deleteBtn.evaluate((el) => el === document.activeElement);
      }
      expect(focused).toBe(true);
      await expect(deleteBtn).toHaveCSS('opacity', '1');

      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Delete chat?')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();

      // The row itself is a real link: reach it with Shift+Tab and open it with Enter
      const rowLink = page.getByRole('link', { name: 'E2E Keyboard Delete Chat' });
      let linkFocused = false;
      for (let i = 0; i < 10 && !linkFocused; i++) {
        await page.keyboard.press('Shift+Tab');
        linkFocused = await rowLink.evaluate((el) => el === document.activeElement);
      }
      expect(linkFocused).toBe(true);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/c/${convId}$`));
    } finally {
      await request.delete(`/api/conversations/${convId}`).catch(() => {});
    }
  });

  test('chat composer rejects oversized files and shows the server reason when an upload fails (A-4)', async ({
    page,
    request,
  }) => {
    const createRes = await request.post('/api/conversations', {
      data: { firstMessage: 'E2E Composer Upload Guard', model: 'gemma4:e4b' },
    });
    expect(createRes.ok()).toBe(true);
    const convId: string = (await createRes.json()).id;

    try {
      await page.route('**/api/models', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ models: ['gemma4:e4b'] }),
        }),
      );
      let chatCalled = false;
      await page.route('**/api/chat', (route) => {
        chatCalled = true;
        return route.abort();
      });

      await page.goto(`/c/${convId}`);
      const composer = page.getByPlaceholder('Write a Message');
      await expect(composer).toBeEnabled();
      // Pick files the way a user does: click the visible Attach button and
      // answer the file chooser it opens. (Other pages' composers can stay
      // mounted in the background, so a bare input[type=file] is ambiguous.)
      const attach = page.getByRole('button', { name: 'Attach files' }).filter({ visible: true });
      const pickFiles = async (files: Parameters<FileChooser['setFiles']>[0]) => {
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), attach.click()]);
        await chooser.setFiles(files);
      };

      // 1. A file over 10 MB is turned away at selection and never staged
      await pickFiles({
        name: 'big.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.alloc(11 * 1024 * 1024),
      });
      await expect(
        page.getByRole('alert').filter({ hasText: '"big.pdf" (11.0 MB) exceeds the 10 MB limit' }),
      ).toBeVisible();
      await expect(page.getByText('big.pdf', { exact: true })).toHaveCount(0);

      // 2. A failed upload shows the server's reason (not a generic message),
      //    keeps the typed text, and never sends the message
      const serverReason = 'Upload too large (77.0 MB). Maximum is 5 files of 10 MB each.';
      await page.route('**/api/upload', (route) =>
        route.fulfill({
          status: 413,
          contentType: 'application/json',
          body: JSON.stringify({ error: serverReason }),
        }),
      );
      await pickFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('hello'),
      });
      await composer.fill('Summarize these notes');
      await composer.press('Enter');

      await expect(page.getByRole('alert').filter({ hasText: serverReason })).toBeVisible();
      await expect(composer).toHaveValue('Summarize these notes');
      expect(chatCalled).toBe(false);
    } finally {
      await request.delete(`/api/conversations/${convId}`).catch(() => {});
    }
  });
});
