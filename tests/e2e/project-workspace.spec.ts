import { test, expect } from '@playwright/test';

test.describe('Project Workspace Tabs & Memory Token Budget Guard', () => {
  test('navigates project tabs and disables Save with a red token counter when a memory exceeds the 4K token limit', async ({
    page,
    request,
  }) => {
    // 1. Seed a temporary test project via POST /api/projects
    const createRes = await request.post('/api/projects', {
      data: {
        name: 'E2E Verification Project',
        description: 'Automated Playwright verification workspace',
        instructions: 'Always respond concisely.',
      },
    });
    expect(createRes.ok()).toBe(true);
    const project = await createRes.json();
    const projectId: string = project.id;

    try {
      await page.goto(`/projects/${projectId}`);

      // Verify project header title renders
      await expect(page.getByRole('heading', { name: 'E2E Verification Project' })).toBeVisible();

      // 2. Navigate across Instructions, Library, and Memory tabs
      await page.getByRole('button', { name: 'Instructions' }).click();
      await expect(page.getByText('Always respond concisely.')).toBeVisible();

      await page.getByRole('button', { name: 'Library' }).click();

      await page.getByRole('button', { name: 'Memory' }).click();
      await expect(page.getByText('Project Memories')).toBeVisible();

      // 3. Click "Add Memory" and fill >16,500 chars (>4,096 tokens)
      await page.getByRole('button', { name: 'Add Memory' }).click();
      const textarea = page.getByPlaceholder('Record a project fact or decision...');
      await expect(textarea).toBeVisible();

      const oversizedContent = 'M'.repeat(17_200); // 4,300 tokens (> 4,096 limit)
      await textarea.fill(oversizedContent);

      // Verify live token counter turns red (text-red-500) and Save button is disabled
      const tokenCounter = page.getByText(/Token Count:\s*4\.3K\s*\/\s*4K/);
      await expect(tokenCounter).toBeVisible();
      await expect(tokenCounter).toHaveClass(/text-red-500/);

      const saveBtn = page.getByRole('button', { name: 'Save', exact: true });
      await expect(saveBtn).toBeDisabled();

      // 4. Replace with a valid concise memory and verify Save becomes enabled
      await textarea.fill('User prefers SQLite WAL mode for local concurrency.');
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();

      const memoryText = 'User prefers SQLite WAL mode for local concurrency.';
      await expect(page.getByText(memoryText)).toBeVisible();

      // 5. Deleting a memory requires confirmation (CS-8)
      const memoryCard = page.locator('div.group', { hasText: memoryText });
      await memoryCard.hover();
      await memoryCard.getByRole('button', { name: 'Delete memory' }).click();

      const deleteDialog = page.getByRole('dialog');
      await expect(deleteDialog.getByText('Delete memory?')).toBeVisible();
      await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();

      await expect(deleteDialog).toBeHidden();
      await expect(page.getByText(memoryText)).toHaveCount(0);
    } finally {
      // Always clean up the seeded project from SQLite
      await request.delete(`/api/projects/${projectId}`).catch(() => {});
    }
  });

  test('renames and deletes a project via the three-dot Project options menu', async ({
    page,
    request,
  }) => {
    const createRes = await request.post('/api/projects', {
      data: {
        name: 'Original Project Name',
        description: 'Testing inline rename and delete confirmation',
      },
    });
    expect(createRes.ok()).toBe(true);
    const project = await createRes.json();
    const projectId: string = project.id;

    try {
      await page.goto(`/projects/${projectId}`);
      await expect(page.getByRole('heading', { name: 'Original Project Name' })).toBeVisible();

      // 1. Click three-dot Project options menu -> Rename
      const optionsBtn = page.getByRole('button', { name: 'Project options' });
      await optionsBtn.click();

      const renameMenuItem = page.getByRole('menuitem', { name: 'Rename' });
      await expect(renameMenuItem).toBeVisible();
      await renameMenuItem.click();

      // 2. Edit inline title input and press Enter
      const renameInput = page.getByRole('textbox', { name: 'Rename project title' });
      await expect(renameInput).toBeVisible();
      await expect(renameInput).toHaveValue('Original Project Name');

      const patchPromise = page.waitForResponse(
        (res) => res.url().includes(`/api/projects/${projectId}`) && res.request().method() === 'PATCH'
      );
      await renameInput.fill('Renamed ML Workspace');
      await renameInput.press('Enter');
      const patchRes = await patchPromise;
      expect(patchRes.ok()).toBe(true);

      // Verify heading and breadcrumb reflect the new name
      await expect(page.getByRole('heading', { name: 'Renamed ML Workspace' })).toBeVisible();

      // 3. Click three-dot Project options menu -> Delete
      await optionsBtn.click();
      const deleteMenuItem = page.getByRole('menuitem', { name: 'Delete' });
      await expect(deleteMenuItem).toBeVisible();
      await deleteMenuItem.click();

      // 4. Verify Delete project? warning dialog and confirm deletion
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('Delete project?')).toBeVisible();
      await expect(dialog.getByText(/Renamed ML Workspace/)).toBeVisible();

      const deletePromise = page.waitForResponse(
        (res) => res.url().includes(`/api/projects/${projectId}`) && res.request().method() === 'DELETE'
      );
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
      const deleteRes = await deletePromise;
      expect(deleteRes.ok()).toBe(true);

      // Verify redirect to /projects
      await expect(page).toHaveURL(/\/projects$/);
    } finally {
      await request.delete(`/api/projects/${projectId}`).catch(() => {});
    }
  });

  test('rejects oversized files and removes the new thread when its upload fails (A-1)', async ({
    page,
    request,
  }) => {
    const createRes = await request.post('/api/projects', {
      data: { name: 'E2E Upload Guard Project' },
    });
    expect(createRes.ok()).toBe(true);
    const projectId: string = (await createRes.json()).id;

    try {
      await page.route('**/api/models', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ models: ['gemma4:e4b'] }),
        }),
      );

      await page.goto(`/projects/${projectId}`);
      // The workspace keeps more than one composer in the DOM; target the visible one.
      const form = page.locator('form').filter({ visible: true }).filter({ has: page.getByPlaceholder('Write a Message') });
      const composer = form.getByPlaceholder('Write a Message');
      await expect(composer).toBeEnabled();
      const fileInput = form.locator('input[type="file"]');

      // 1. A file over 10 MB is turned away at selection and never staged
      await fileInput.setInputFiles({
        name: 'big.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.alloc(11 * 1024 * 1024),
      });
      await expect(form.getByRole('alert')).toContainText('"big.pdf" (11.0 MB) exceeds the 10 MB limit');
      await expect(form.getByText('big.pdf', { exact: true })).toHaveCount(0);

      // 2. If the upload fails after the thread is created, the thread is deleted again
      await page.route('**/api/upload', (route) =>
        route.fulfill({
          status: 413,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Simulated upload failure' }),
        }),
      );
      await fileInput.setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('hello'),
      });
      await composer.fill('Summarize my notes');

      const cleanup = page.waitForRequest(
        (req) => req.method() === 'DELETE' && req.url().includes('/api/conversations/'),
      );
      await composer.press('Enter');
      await cleanup;

      await expect(form.getByRole('alert')).toContainText('Simulated upload failure');
      await expect(page).toHaveURL(new RegExp(`/projects/${projectId}$`));

      const threadsRes = await request.get(`/api/projects/${projectId}/threads`);
      expect((await threadsRes.json()).threads).toHaveLength(0);
    } finally {
      await request.delete(`/api/projects/${projectId}`).catch(() => {});
    }
  });

  test('keeps a long unbroken memory and the buttons inside the delete dialog', async ({ page, request }) => {
    const createRes = await request.post('/api/projects', { data: { name: 'E2E Dialog Wrap Project' } });
    expect(createRes.ok()).toBe(true);
    const projectId: string = (await createRes.json()).id;

    try {
      // No spaces, so the browser has no natural place to wrap it.
      const unbroken = 'hqefehquoefd;hqiefj' + 'x'.repeat(200);
      const memRes = await request.post(`/api/projects/${projectId}/memories`, { data: { content: unbroken } });
      expect(memRes.ok()).toBe(true);

      await page.goto(`/projects/${projectId}`);
      await page.getByRole('button', { name: 'Memory' }).click();
      const memoryCard = page.locator('div.group', { hasText: 'hqefehquoefd' });
      await memoryCard.hover();
      await memoryCard.getByRole('button', { name: 'Delete memory' }).click();

      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Delete memory?')).toBeVisible();

      const box = (await dialog.boundingBox())!;
      for (const target of [
        dialog.getByText(/hqefehquoefd/),
        dialog.getByRole('button', { name: 'Cancel' }),
        dialog.getByRole('button', { name: 'Delete', exact: true }),
      ]) {
        const b = (await target.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(box.x);
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
      }
    } finally {
      await request.delete(`/api/projects/${projectId}`).catch(() => {});
    }
  });
});
