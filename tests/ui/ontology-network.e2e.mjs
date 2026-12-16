import { expect, test } from '@playwright/test';

test('uses the ontology link as a vertex and selects its source', async ({
  page,
}) => {
  await page.goto('/packages/ui-components/examples/lino-network.html');
  await page.getByLabel('Sample').selectOption('ontology.lino');
  const view = page.locator('lino-network');
  await expect(view).toHaveAttribute('identity', 'structural');
  const ends = await view.evaluate(async (element) => {
    await element.ready;
    const edge = element.network.links.get('Extends');
    element.select('Extends');
    return [edge.source, edge.target];
  });
  expect(ends).toEqual(['Type', 'Extends']);
  await expect(page.locator('#selection')).toHaveText(
    'Extends · line 2, column 1'
  );
  await expect(view.locator('mark')).toHaveText('Extends');
});
