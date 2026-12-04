import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editDistanceWithin, looseMatch } from '../src/utils/searchMath.ts';

/** Unoptimized reference OSA distance (original searchWorker.ts implementation) */
function refEditDistance(a: string, b: string): number {
    let twoBack: number[] = [];
    let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= b.length; j++) {
            const same = a[i - 1] === b[j - 1];
            row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (same ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], twoBack[j - 2] + 1);
        }
        twoBack = previous;
        previous = row;
    }
    return previous[b.length];
}

function refLooseMatch(query: string, target: string, maxDist: number): boolean {
    if (query.length < 4) return false;
    if (target.includes(query)) return true;
    return [0, 1, -1].some(extra => refEditDistance(query, target.slice(0, query.length + extra)) <= maxDist);
}

test('editDistanceWithin matches reference OSA exhaustively on 3-letter alphabet strings up to length 4', () => {
    const strings: string[] = [''];
    const gen = (prefix: string, maxLen: number) => {
        if (prefix.length === maxLen) return;
        for (const ch of 'abc') {
            const next = prefix + ch;
            strings.push(next);
            gen(next, maxLen);
        }
    };
    gen('', 4);

    for (const maxDist of [1, 2]) {
        for (const a of strings) {
            for (const b of strings) {
                const ref = refEditDistance(a, b);
                const fast = editDistanceWithin(a, b, b.length, maxDist);
                assert.equal(fast <= maxDist, ref <= maxDist, `a=${a} b=${b} max=${maxDist}: fast=${fast} ref=${ref}`);
                if (ref <= maxDist) assert.equal(fast, ref, `exact mismatch a=${a} b=${b}: fast=${fast} ref=${ref}`);
            }
        }
    }
});

test('looseMatch matches reference on typos, swaps, insertions, deletions, and Cyrillic', () => {
    const cases: [string, string, number][] = [
        ['plovdv', 'plovdiv', 1],
        ['bucharestt', 'bucharest', 2],
        ['sofiya', 'sofia', 1],
        ['sfia', 'sofia', 1],
        ['soifa', 'sofia', 1],
        ['prais', 'paris', 1],
        ['софя', 'софия', 1],
        ['rim', 'grimsby', 1],
        ['abcdef', 'abc', 1],
        ['abcd', 'wxyz', 2],
        ['varn', 'varna', 1],
        ['newyork', 'new york', 1],
    ];
    for (const [q, t, d] of cases) {
        assert.equal(looseMatch(q, t, d), refLooseMatch(q, t, d), `q=${q} t=${t} d=${d}`);
    }
});
