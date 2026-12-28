import { mock } from 'bun:test';
import { fileURLToPath } from 'node:url';

const processor = fileURLToPath(new URL('../../src/shared/ui/sound/processor.ts', import.meta.url)) + '?worker&url';
mock.module(processor, () => ({ default: 'test-worklet.js' }));

try {
    const pdfWorker = Bun.resolveSync('pdfjs-dist/build/pdf.worker.mjs', fileURLToPath(new URL('../../src', import.meta.url))) + '?url';
    mock.module(pdfWorker, () => ({ default: 'pdf.worker.mjs' }));
} catch {
    // The PDF worker only exists when the frontend dependencies are installed.
}
