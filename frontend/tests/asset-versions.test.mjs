// Browsers keep app.css and app.js without asking whether they changed, so a release that
// alters one must also alter its address, or returning visitors get the new page with old styles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url));

for (const name of ['app.css', 'app.js']) {
  test(`index.html asks for the current ${name}`, () => {
    const version = createHash('sha256').update(read(name)).digest('hex').slice(0, 8);
    assert.ok(read('index.html').includes(`"/${name}?v=${version}"`), `in index.html, use "/${name}?v=${version}"`);
  });
}
