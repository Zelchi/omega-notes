import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { AiRequestError, describeAiFailure } from '../../src/features/chat-with-ai/model/error-detail.ts';
import { collectReferenceTitles } from '../../src/features/chat-with-ai/model/reference-titles.ts';

const provider = { errorKey: code => `key:${code}` };
const t = key => `t:${key}`;

test('provider failures map to the localized message and keep the sanitized detail', () => {
	assert.equal(describeAiFailure(new AiRequestError('AI_SAVE_FAILED'), t, provider), 't:saveFailed');
	assert.equal(describeAiFailure(new AiRequestError('AI_STORAGE_FAILED'), t, provider), 't:aiHistorySaveFailed');
	assert.equal(describeAiFailure(new AiRequestError('AI_HISTORY_READ_FAILED'), t, provider), 't:aiHistoryReadFailed');
	assert.equal(describeAiFailure(new AiRequestError('AI_CUSTOM'), t, provider), 't:key:AI_CUSTOM');
	assert.equal(describeAiFailure(new AiRequestError('AI_CUSTOM', 'boom'), t, provider), 't:key:AI_CUSTOM boom');
});

test('plain errors go through the provider error key', () => {
	assert.equal(describeAiFailure(new Error('plain'), t, provider), 't:key:plain');
});

test('Electron IPC rejections recover the backend error code', () => {
	assert.equal(describeAiFailure(new Error("Error invoking remote method 'omega:invoke': Error: AI_START_FAILED"), t, provider), 't:key:AI_START_FAILED');
	assert.equal(describeAiFailure(new Error("Error invoking remote method 'omega:invoke': Error: AI_NOT_FOUND"), t, provider), 't:key:AI_NOT_FOUND');
	assert.equal(describeAiFailure(new Error("Error invoking remote method 'omega:invoke': Error: AI_OPENCODE_TOOL_CALL_LEAK"), t, provider), 't:key:AI_OPENCODE_TOOL_CALL_LEAK');
	assert.equal(describeAiFailure(new Error('Error invoking remote method \'omega:invoke\': Error: {"code":"AI_CODEX_REQUEST_REJECTED","detail":"bad request"}'), t, provider), 't:key:AI_CODEX_REQUEST_REJECTED bad request');
});

test('reference titles collect note links and prefer resolved titles', () => {
	const texts = ['see [[alpha]] and [[beta|Beta]] plus https://example.com'];
	const previous = { alpha: 'old' };
	const resolveTitle = target => target === 'beta' ? 'Beta Note' : undefined;
	assert.deepEqual(collectReferenceTitles(texts, previous, resolveTitle), { alpha: 'old', beta: 'Beta Note' });
});
