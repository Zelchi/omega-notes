import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { canResolvePastedUrl, pastedUrl, resolvePastedLink } from '../../src/features/paste-url-link/model/pasted-link.ts';

test('pasted values are accepted only as a single external URL', () => {
	assert.equal(pastedUrl('https://example.com/page'), 'https://example.com/page');
	assert.equal(pastedUrl('www.example.com'), 'https://www.example.com');
	assert.equal(pastedUrl('not a url'), undefined);
	assert.equal(pastedUrl('ftp://example.com'), undefined);
	assert.equal(pastedUrl('https://exa mple.com'), undefined);
});

test('a URL can be resolved in prose but not inside links or code', () => {
	assert.equal(canResolvePastedUrl('hello world', { start: 5, end: 5 }), true);
	assert.equal(canResolvePastedUrl('a [[note]] b', { start: 4, end: 4 }), false);
	assert.equal(canResolvePastedUrl('a `code` b', { start: 3, end: 3 }), false);
});

test('resolving a pasted link fails gracefully without a desktop backend', async () => {
	assert.equal(await resolvePastedLink('https://example.com'), undefined);
});
