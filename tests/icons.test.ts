// Validates SVG path syntax, bounds, and exact morph command-structure parity
// across every static icon and every morphing pair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    STATIC_ICONS,
    STATIC_ICON_NAMES,
    MORPH_PAIRS,
    MORPH_PAIR_NAMES,
} from '../src/components/UI/icons/paths.ts';

interface ParsedCommand {
    cmd: string;
    args: number[];
}

const EXPECTED_ARITY: Record<string, number> = {
    M: 2, m: 2,
    L: 2, l: 2,
    H: 1, h: 1,
    V: 1, v: 1,
    C: 6, c: 6,
    S: 4, s: 4,
    Q: 4, q: 4,
    T: 2, t: 2,
    A: 7, a: 7,
    Z: 0, z: 0,
};

function parsePath(d: string): ParsedCommand[] {
    const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    assert.ok(tokens && tokens.length > 0, `empty or invalid path: "${d}"`);

    const commands: ParsedCommand[] = [];
    let current: ParsedCommand | null = null;

    for (const token of tokens) {
        if (/^[a-zA-Z]$/.test(token)) {
            assert.ok(token in EXPECTED_ARITY, `unknown SVG path command "${token}" in "${d}"`);
            current = { cmd: token, args: [] };
            commands.push(current);
        } else {
            assert.ok(current !== null, `number "${token}" appeared before any command in "${d}"`);
            const value = Number(token);
            assert.ok(Number.isFinite(value), `non-finite coordinate "${token}" in "${d}"`);
            current.args.push(value);
        }
    }

    for (const { cmd, args } of commands) {
        const arity = EXPECTED_ARITY[cmd];
        if (arity === 0) {
            assert.equal(args.length, 0, `command ${cmd} should take 0 args in "${d}"`);
        } else {
            assert.ok(
                args.length > 0 && args.length % arity === 0,
                `command ${cmd} expected multiple of ${arity} args, got ${args.length} in "${d}"`,
            );
        }
    }

    return commands;
}

function assertCoordsInCanvas(commands: ParsedCommand[], label: string, min = 1, max = 23) {
    for (const { cmd, args } of commands) {
        if (cmd === 'A' || cmd === 'a') {
            // rx, ry, rotation, largeArc, sweep, x, y — check endpoint x, y
            for (let i = 0; i < args.length; i += 7) {
                const x = args[i + 5];
                const y = args[i + 6];
                assert.ok(x >= min && x <= max, `${label}: arc x=${x} outside [${min}, ${max}]`);
                assert.ok(y >= min && y <= max, `${label}: arc y=${y} outside [${min}, ${max}]`);
            }
        } else {
            for (const v of args) {
                assert.ok(v >= min && v <= max, `${label}: coord ${v} outside [${min}, ${max}]`);
            }
        }
    }
}

test('all 21 required static icons exist with valid paths inside the 24x24 canvas', () => {
    const required = [
        'plus', 'minus', 'locate', 'map-pin', 'ruler', 'check', 'chevron-down',
        'copy', 'external-link', 'trash', 'flag', 'capital', 'city', 'town',
        'village', 'landmark', 'street', 'district', 'continent', 'ocean', 'spinner',
    ];
    assert.deepEqual([...STATIC_ICON_NAMES].sort(), [...required].sort());

    for (const name of STATIC_ICON_NAMES) {
        const paths = STATIC_ICONS[name];
        assert.ok(paths.length > 0, `static icon "${name}" has no paths`);
        for (let i = 0; i < paths.length; i++) {
            const parsed = parsePath(paths[i].d);
            assertCoordsInCanvas(parsed, `static:${name}[${i}]`);
        }
    }
});

test('all 7 morph pairs exist and every stroke has identical command letters and parameter counts in A and B', () => {
    const required = [
        'search-close', 'menu-close', 'languages-close', 'globe-map',
        'eye-toggle', 'maximize-minimize', 'copy-check',
    ];
    assert.deepEqual([...MORPH_PAIR_NAMES].sort(), [...required].sort());

    for (const pair of MORPH_PAIR_NAMES) {
        const strokes = MORPH_PAIRS[pair];
        assert.ok(strokes.length > 0, `morph pair "${pair}" has no strokes`);

        for (const stroke of strokes) {
            const parsedA = parsePath(stroke.a.d);
            const parsedB = parsePath(stroke.b.d);

            assert.deepEqual(
                parsedA.map(c => c.cmd),
                parsedB.map(c => c.cmd),
                `morph "${pair}.${stroke.id}": command letters differ between state A and state B`,
            );
            assert.deepEqual(
                parsedA.map(c => c.args.length),
                parsedB.map(c => c.args.length),
                `morph "${pair}.${stroke.id}": argument counts differ between state A and state B`,
            );

            // Arc commands have binary flags that break under linear string interpolation or spring overshoot.
            for (const { cmd } of parsedA) {
                assert.notEqual(cmd.toUpperCase(), 'A', `morph "${pair}.${stroke.id}" must not use arc commands`);
            }

            assertCoordsInCanvas(parsedA, `morph:${pair}.${stroke.id}:a`);
            assertCoordsInCanvas(parsedB, `morph:${pair}.${stroke.id}:b`);

            // Interpolate at 25%, 50%, 75% and slight spring overshoot (108% / -8%) and confirm bounded finite geometry
            for (const t of [-0.08, 0.25, 0.5, 0.75, 1.08]) {
                for (let ci = 0; ci < parsedA.length; ci++) {
                    for (let ai = 0; ai < parsedA[ci].args.length; ai++) {
                        const v = parsedA[ci].args[ai] + (parsedB[ci].args[ai] - parsedA[ci].args[ai]) * t;
                        assert.ok(Number.isFinite(v), `non-finite interpolated coord in ${pair}.${stroke.id} at t=${t}`);
                        assert.ok(v >= 0 && v <= 24, `interpolated coord ${v} leaves 24x24 viewport in ${pair}.${stroke.id} at t=${t}`);
                    }
                }
            }
        }
    }
});
