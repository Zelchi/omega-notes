import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import {
	createAudioElement, createEmptyDocument, createImageElement, createTextElement, createVideoElement,
	documentText, noteMediaSource, MIN_AUDIO_WIDTH,
} from '../../src/entities/note/model/note-document.ts';

test('media sources prefer the stored id and fall back to the inline data URL', () => {
	assert.deepEqual(noteMediaSource({ type: 'image', id: 'e', x: 0, y: 0, width: 1, height: 1, imageId: 'img' }), { type: 'image', imageId: 'img' });
	assert.deepEqual(noteMediaSource({ type: 'image', id: 'e', x: 0, y: 0, width: 1, height: 1, dataUrl: 'data:image/png;base64,AA==' }), { type: 'image', dataUrl: 'data:image/png;base64,AA==' });
	assert.equal(noteMediaSource({ type: 'image', id: 'e', x: 0, y: 0, width: 1, height: 1 }), undefined);

	assert.deepEqual(noteMediaSource({ type: 'audio', id: 'e', x: 0, y: 0, width: 1, height: 1, volume: 1, extension: 'mp3', audioId: 'aud' }), { type: 'audio', audioId: 'aud', extension: 'mp3' });
	assert.deepEqual(noteMediaSource({ type: 'audio', id: 'e', x: 0, y: 0, width: 1, height: 1, volume: 1, extension: 'mp3', dataUrl: 'data:audio/mp3;base64,AA==' }), { type: 'audio', dataUrl: 'data:audio/mp3;base64,AA==', extension: 'mp3' });
	assert.equal(noteMediaSource({ type: 'audio', id: 'e', x: 0, y: 0, width: 1, height: 1, volume: 1, extension: 'mp3' }), undefined);

	assert.deepEqual(noteMediaSource({ type: 'video', id: 'e', x: 0, y: 0, width: 1, height: 1, extension: 'mp4', videoId: 'vid' }), { type: 'video', videoId: 'vid', extension: 'mp4' });
	assert.deepEqual(noteMediaSource({ type: 'video', id: 'e', x: 0, y: 0, width: 1, height: 1, extension: 'mp4', dataUrl: 'data:video/mp4;base64,AA==' }), { type: 'video', dataUrl: 'data:video/mp4;base64,AA==', extension: 'mp4' });
});

test('document text joins only the text elements with newlines', () => {
	const document = {
		format: 'omega-document',
		version: 1,
		page: { width: 1, height: 1 },
		elements: [
			{ type: 'text', id: 'a', x: 0, y: 0, width: 1, height: 1, text: 'one', alignment: 'left' },
			{ type: 'image', id: 'b', x: 0, y: 0, width: 1, height: 1, imageId: 'img' },
			{ type: 'text', id: 'c', x: 0, y: 0, width: 1, height: 1, text: 'two', alignment: 'left' },
		],
	};
	assert.equal(documentText(document), 'one\ntwo');
});

test('text element height grows with the number of lines', () => {
	assert.equal(createTextElement('').height, 45);
	assert.equal(createTextElement('a').height, 45);
	assert.equal(createTextElement('a\nb').height, 74);
});

test('media factories apply the default geometry and audio volume', () => {
	assert.equal(MIN_AUDIO_WIDTH, 340);
	const image = createImageElement({ imageId: 'img' });
	assert.equal(image.width, 360);
	assert.equal(image.height, 0);
	const audio = createAudioElement({ audioId: 'aud', extension: 'mp3' });
	assert.equal(audio.width, 360);
	assert.equal(audio.height, 54);
	assert.equal(audio.volume, 0.5);
	const video = createVideoElement({ dataUrl: 'data:video/mp4;base64,AA==', extension: 'mp4' });
	assert.equal(video.width, 360);
	assert.equal(video.height, 203);
});

test('an empty document has the default page and one empty text element', () => {
	const document = createEmptyDocument();
	assert.equal(document.format, 'omega-document');
	assert.equal(document.version, 1);
	assert.deepEqual(document.page, { width: 794, height: 1123 });
	assert.equal(document.elements.length, 1);
	assert.equal(document.elements[0].type, 'text');
	assert.equal(document.elements[0].text, '');
});
