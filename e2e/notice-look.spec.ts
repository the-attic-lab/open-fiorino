import { expect, type Page, test } from '@playwright/test';
import { contrasts } from './contrast.helpers';
import { signUp } from './helpers';

/** The four kinds of `ui-notice`: each its own background, border and icon, readable on the page and on a card. */

const KINDS = ['info', 'success', 'warning', 'error'] as const;

/** Copies of a real notice in every kind, with a link in the text, on the page and on a white card. */
async function allKinds(page: Page) {
  await signUp(page);
  await page.goto('/reports');
  const real = page.getByTestId('feature-off');
  await expect(real.getByRole('button')).toBeVisible();
  await real.evaluate((notice, kinds) => {
    const place = (name: string, background: string) => {
      const box = document.createElement('div');
      box.dataset['kinds'] = name;
      box.style.cssText = `display: grid; gap: 12px; padding: 16px; background: ${background}`;
      for (const kind of kinds) {
        const copy = notice.cloneNode(true) as HTMLElement;
        copy.className = kind;
        copy.removeAttribute('data-testid');
        const text = copy.querySelector('p')!;
        const link = document.createElement('a');
        link.href = '#';
        link.textContent = 'Więcej';
        text.append(' ', link);
        box.append(copy);
      }
      notice.after(box);
    };
    place('card', 'var(--card)');
    place('page', 'var(--bg)');
  }, KINDS);
}

test('every kind of message has its own background, border and icon', async ({ page }) => {
  await allKinds(page);
  const looks = await page.locator('[data-kinds=page] > ui-notice').evaluateAll((all) =>
    all.map((n) => {
      const s = getComputedStyle(n);
      return {
        background: s.backgroundColor,
        border: s.borderTopColor,
        width: s.borderTopWidth,
        icon: getComputedStyle(n.querySelector('.mark')!).color,
      };
    }),
  );
  for (const key of ['background', 'border', 'icon'] as const)
    expect(new Set(looks.map((l) => l[key])).size, key).toBe(4);
  expect(looks.every((l) => l.width === '1px')).toBe(true);
  const tokens = await page.evaluate((kinds) => {
    const probe = document.createElement('i');
    document.body.append(probe);
    const colours = kinds.map((k) => {
      probe.style.color = `var(--message-${k})`;
      return getComputedStyle(probe).color;
    });
    probe.remove();
    return colours;
  }, KINDS);
  expect(looks.map((l) => l.background)).toEqual(tokens);
});

test('text, links and the button keep 4.5:1 and icons 3:1 in every kind, on a card and on the page', async ({
  page,
  browser,
}) => {
  await allKinds(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 2000 });
    for (const place of ['card', 'page']) {
      const part = `[data-kinds=${place}]`;
      expect(
        await contrasts(browser, page, part, 'ui-notice p, ui-notice a, ui-notice button'),
        place,
      ).toEqual([]);
      expect(await contrasts(browser, page, part, 'ui-notice .mark', 3), place).toEqual([]);
    }
  }
});
