import { test as bunTest } from 'bun:test';

const makeTest = bunTest => (name, fn) => bunTest(name, async () => {
    const cleanups = [];
    const restores = [];
    const t = {
        after(callback) {
            cleanups.push(callback);
        },
        mock: {
            method(object, key, implementation) {
                const original = object[key];
                let calls = 0;
                object[key] = function (...args) {
                    calls += 1;
                    return implementation.apply(this, args);
                };
                restores.push(() => {
                    object[key] = original;
                });
                return { mock: { callCount: () => calls } };
            },
        },
    };
    try {
        return await fn(t);
    } finally {
        for (const cleanup of cleanups.reverse()) await cleanup();
        for (const restore of restores.reverse()) restore();
    }
});

export const test = makeTest(bunTest);
test.skipIf = condition => condition ? (name, fn) => bunTest.skip(name, fn) : makeTest(bunTest);
