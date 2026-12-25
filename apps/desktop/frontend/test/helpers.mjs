export const note = (id = 'note-1', text = '', media = []) => ({ id, title: id, updatedAt: 1, links: [],
    hasContent: text.trim().length > 0 || media.length > 0, hasText: text.trim().length > 0,
    document: { format: 'omega-document', version: 1, page: { width: 794, height: 1123 }, elements: [
        { id: 'text-' + id, type: 'text', x: 32, y: 32, width: 728, height: 44, text, alignment: 'left' }, ...media,
    ] } });
export const noteSummary = value => {
    const text = value.document?.elements.filter(element => element.type === 'text').map(element => element.text).join('\n') ?? '';
    return { id: value.id, title: value.title, updatedAt: value.updatedAt, links: value.links ?? [],
        hasContent: value.hasContent, hasText: value.hasText, studyContentCharacters: [...text].length,
        studyContentWords: text.split(/\p{White_Space}+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length,
        studyContentLines: text.split(/\r?\n/u).filter(line => !/^\p{White_Space}*$/u.test(line)).reduce((count, line) => count + Math.ceil([...line].length / 80), 0) };
};
export const deferred = () => {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
};
export const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise(resolve => setImmediate(resolve));
    for (let i = 0; i < 20; i++) await Promise.resolve();
};

export const mockDesktop = invoke => {
    let channel;
    return {
        onChannel: callback => { channel = callback; return () => {}; },
        onEvent: () => () => {},
        invoke: (command, args) => {
            const deserialize = value => {
                if (value?.__omegaChannel) return { onmessage: payload => channel(value.__omegaChannel, payload) };
                if (Array.isArray(value)) return value.map(deserialize);
                if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,item]) => [key,deserialize(item)]));
                return value;
            };
            return invoke(command, deserialize(args));
        },
    };
};
