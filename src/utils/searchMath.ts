// Fast, allocation-free bounded Optimal String Alignment (Damerau-Levenshtein) edit distance
// and prefix typo matching for offline place search.

// below this a typo is no likelier than a coincidence ("rim" is inside "Grimsby")
const MIN_LOOSE_LENGTH = 4;

// Reusable DP rows: avoids allocating hundreds of thousands of short JS arrays per typo scan.
let rowCap = 64;
let twoBack = new Int32Array(rowCap);
let previous = new Int32Array(rowCap);
let current = new Int32Array(rowCap);

function ensureRowCapacity(needed: number): void {
    if (needed <= rowCap) return;
    rowCap = Math.max(needed, rowCap * 2);
    twoBack = new Int32Array(rowCap);
    previous = new Int32Array(rowCap);
    current = new Int32Array(rowCap);
}

/**
 * Optimal String Alignment edits (substitute, insert, delete, adjacent swap) turning `a` into
 * `b.slice(0, bLen)`. Returns a value > `maxDist` as soon as the distance is known to exceed it.
 */
export function editDistanceWithin(a: string, b: string, bLen: number, maxDist: number): number {
    const aLen = a.length;
    if (Math.abs(aLen - bLen) > maxDist) return maxDist + 1;
    if (aLen === 0) return bLen;
    if (bLen === 0) return aLen;

    ensureRowCapacity(bLen + 1);
    for (let j = 0; j <= bLen; j++) previous[j] = j;

    for (let i = 1; i <= aLen; i++) {
        const ca = a.charCodeAt(i - 1);
        const caPrev = i > 1 ? a.charCodeAt(i - 2) : -1;
        current[0] = i;
        let rowMin = i;

        for (let j = 1; j <= bLen; j++) {
            const cb = b.charCodeAt(j - 1);
            let cost = previous[j - 1] + (ca === cb ? 0 : 1);
            const del = previous[j] + 1;
            const ins = current[j - 1] + 1;
            if (del < cost) cost = del;
            if (ins < cost) cost = ins;
            if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && caPrev === cb) {
                const swap = twoBack[j - 2] + 1;
                if (swap < cost) cost = swap;
            }
            current[j] = cost;
            if (cost < rowMin) rowMin = cost;
        }

        // Only safe to bail early if no subsequent adjacent-transposition can rescue a row > maxDist.
        // A transposition uses twoBack[j - 2] + 1, so bail only when BOTH previous and current rows exceed maxDist.
        if (rowMin > maxDist) {
            let prevMin = maxDist + 1;
            for (let j = 0; j <= bLen; j++) {
                if (previous[j] < prevMin) prevMin = previous[j];
            }
            if (prevMin >= maxDist) return maxDist + 1;
        }

        const tmp = twoBack;
        twoBack = previous;
        previous = current;
        current = tmp;
    }
    return previous[bLen];
}

/** the query inside the lowercased name, or the start of the name typed with at most maxDist mistakes */
export function looseMatch(query: string, lowerTarget: string, maxDist: number): boolean {
    const qLen = query.length;
    if (qLen < MIN_LOOSE_LENGTH) return false;
    if (lowerTarget.includes(query)) return true;
    const tLen = lowerTarget.length;
    if (tLen + maxDist < qLen) return false;
    // a missing or extra letter makes the typed start one shorter or longer than the real one
    const len0 = Math.min(tLen, qLen);
    if (editDistanceWithin(query, lowerTarget, len0, maxDist) <= maxDist) return true;
    if (tLen > qLen && editDistanceWithin(query, lowerTarget, qLen + 1, maxDist) <= maxDist) return true;
    if (qLen > 1 && tLen >= qLen - 1 && editDistanceWithin(query, lowerTarget, qLen - 1, maxDist) <= maxDist) return true;
    return false;
}
