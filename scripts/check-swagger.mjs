import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv from 'ajv/dist/2020.js';
import formats from 'ajv-formats';

const origin = new URL(process.argv[2]).origin;
const contract = await readFile(process.env.CONTRACT || 'contracts/openapi.json');
const { paths } = await SwaggerParser.validate(JSON.parse(contract));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const external = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  const ui = origin + '/swagger-ui/index.html?url=https://example.invalid/spec&configUrl=https://example.invalid/config';
  const spec = origin + '/openapi.json';
  if (process.argv.includes('--disabled')) {
    for (const url of [ui, spec]) assert.equal((await page.request.get(url)).status(), 404);
    assert.equal((await page.request.get(origin + '/api/health')).status(), 200);
  } else {
    const loaded = page.waitForResponse(spec);
    await page.goto(ui);
    assert.deepEqual(await (await loaded).body(), contract);
    const operations = Object.entries(paths).flatMap(([path, item]) =>
      Object.keys(item).filter(m => /^(get|post|put|delete|patch|head|options|trace)$/.test(m))
        .map(m => m.toUpperCase() + ' ' + path));
    const blocks = page.locator('.opblock');
    await expect(blocks).toHaveCount(operations.length);
    const actual = await blocks.evaluateAll(items => items.map(el =>
      el.querySelector('.opblock-summary-method').textContent.trim() + ' ' +
      el.querySelector('.opblock-summary-path').getAttribute('data-path')));
    assert.deepEqual(actual.sort(), operations.sort());
    await expect(page.getByText(paths['/api/health'].get.summary, { exact: true })).toBeVisible();
    for (const path of ['/api/health', '/api/v1/users']) {
      const block = blocks.filter({ has: page.locator('[data-path="' + path + '"]') });
      await block.locator('.opblock-summary-control').click();
      await block.getByText('Try it out').click();
      const key = randomUUID();
      if (path.endsWith('users')) {
        await block.locator('tr[data-param-name="Idempotency-Key"] input').fill(key);
        if (process.env.SMARTPANTRY_TERMS_VERSION && paths[path].post.parameters.some(p => p.name === 'Terms-Version'))
          await block.locator('tr[data-param-name="Terms-Version"] input').fill(process.env.SMARTPANTRY_TERMS_VERSION);
        const body = paths[path].post.requestBody.content['application/json'].example;
        await block.locator('textarea').fill(JSON.stringify({ ...body, email: key + '@example.invalid' }));
      }
      const result = page.waitForResponse(origin + path);
      await block.getByText('Execute', { exact: true }).click();
      const response = await result;
      const operation = paths[path][response.request().method().toLowerCase()];
      assert.equal(response.status(), path.endsWith('users') ? 201 : 200);
      const schema = operation.responses[response.status()].content['application/json'].schema;
      assert.ok(formats(new Ajv()).validate(schema, await response.json()));
    }
    await page.route(spec, route => route.abort());
    await page.reload();
    await expect(page.getByText(/Failed to load API definition/)).toBeVisible();
    await expect(blocks).toHaveCount(0);
    assert.deepEqual(external, []);
  }
  console.log(origin, 'Swagger OK');
} finally {
  await browser.close();
}
