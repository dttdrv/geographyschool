import test from 'node:test';
import assert from 'node:assert/strict';
import { createTileCache } from '../src/components/Map/tileCache.ts';

const makeCache = (abortGraceMs = 15) => createTileCache<Uint8Array>({
    maxTiles: 4,
    maxBytes: 100,
    abortGraceMs,
    byteLength: data => data.byteLength,
    clone: data => data.slice(),
});

test('tileCache never delivers AbortError to a live waiter joining during abort unwind', async () => {
    const cache = makeCache(10);
    let calls = 0;
    let rejectFirst!: (err: Error) => void;

    const fetcher = (signal: AbortSignal) => {
        calls++;
        if (calls === 1) {
            return new Promise<{ data: Uint8Array }>((_, reject) => {
                rejectFirst = reject;
                // Simulate async abort unwind (like pmtiles / fetch finishing teardown on a later tick)
                signal.addEventListener('abort', () => {
                    setTimeout(() => reject(new DOMException('Aborted', 'AbortError')), 15);
                }, { once: true });
            });
        }
        return Promise.resolve({ data: new Uint8Array([7, 8, 9]) });
    };

    const ac1 = new AbortController();
    const p1 = cache.load('14/1/2', fetcher, { signal: ac1.signal });
    ac1.abort();
    await assert.rejects(p1, { name: 'AbortError' });

    // Wait past abortGraceMs (10ms) so controller.abort() has fired, while first promise hasn't rejected yet (15ms)
    await new Promise(r => setTimeout(r, 14));

    const ac2 = new AbortController();
    const res2 = await cache.load('14/1/2', fetcher, { signal: ac2.signal });
    assert.deepEqual([...res2.data], [7, 8, 9]);
    assert.equal(calls, 2);
    void rejectFirst;
});

test('tileCache retries if an upstream shared fetch throws AbortError while caller is still live', async () => {
    const cache = makeCache(10);
    let calls = 0;
    const fetcher = () => {
        calls++;
        if (calls === 1) return Promise.reject(new DOMException('Upstream aborted', 'AbortError'));
        return Promise.resolve({ data: new Uint8Array([42]) });
    };
    const ac = new AbortController();
    const res = await cache.load('14/3/4', fetcher, { signal: ac.signal });
    assert.deepEqual([...res.data], [42]);
    assert.equal(calls, 2);
});

test('tileCache reuses in-flight fetch within abort grace window and clones cached buffers', async () => {
    const cache = makeCache(40);
    let calls = 0;
    let resolveFetch!: (v: { data: Uint8Array }) => void;
    const fetcher = () => {
        calls++;
        return new Promise<{ data: Uint8Array }>(r => { resolveFetch = r; });
    };

    const ac1 = new AbortController();
    const p1 = cache.load('14/5/6', fetcher, { signal: ac1.signal });
    ac1.abort();
    await assert.rejects(p1, { name: 'AbortError' });

    // Waiter 2 arrives within grace window (5ms < 40ms)
    await new Promise(r => setTimeout(r, 5));
    const p2 = cache.load('14/5/6', fetcher);
    resolveFetch({ data: new Uint8Array([1, 2, 3]) });
    const res2 = await p2;
    assert.equal(calls, 1);
    assert.deepEqual([...res2.data], [1, 2, 3]);

    // Mutating returned buffer must not corrupt cache
    res2.data[0] = 99;
    const res3 = await cache.load('14/5/6', fetcher);
    assert.equal(calls, 1);
    assert.deepEqual([...res3.data], [1, 2, 3]);
});
