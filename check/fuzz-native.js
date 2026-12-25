// node --expose-gc fuzz-native.js <build dir> <seconds> <seed>
// 0 channels are left out: both versions of the native class then divide by zero,
// and only the check in index.ts keeps the new one from it. Calls the methods of the native class in random order. An error message that is
// not in `known` ends the run, and so does a report of the sanitizers.
const path = require('path');
const dir = path.resolve(process.argv[2]);
const seconds = +process.argv[3] || 10;
let seed = +process.argv[4] || 1;
const { SampleRateStream } = require(path.join(dir, 'build/Release/libsamplerate.node'));
const isNew = 'flush' in SampleRateStream.prototype;

function rnd() { // mulberry32
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (n) => Math.floor(rnd() * n);
const pick = (a) => a[int(a.length)];
const known = [/^SRC_STATE pointer is NULL/, /ratio outside/, /^Channel count must be/, /^Bad converter/,
    /^SINC_BEST_QUALITY is not/, /^A number was expected/, /^Malloc failed/];
const errors = {}, calls = {};
const rates = [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 96000, 1, 255, 256, 44100.5, 1 / 3];

function attempt(name, fn) {
    calls[name] = (calls[name] || 0) + 1;
    try { return fn(); } catch (e) {
        if (!known.some((k) => k.test(e.message))) throw e;
        errors[name + ': ' + e.message] = (errors[name + ': ' + e.message] || 0) + 1;
    }
}
function chunk(c) {
    const frame = c.channels * (c.fromDepth == 16 ? 2 : 4);
    let bytes = pick([0, 1, int(frame), frame, frame * int(5), frame * int(2000), int(9000),
        frame * Math.round(Math.max(c.fromRate, 1) / 50)]);
    const limit = Math.max(1, Math.floor(300000 / Math.max(1, c.ratio))) * frame; // bounds the output
    bytes = Math.min(bytes, limit, 1 << 20);
    const offset = int(9);
    const buf = Buffer.allocUnsafeSlow(bytes + offset).subarray(offset);
    const kind = int(3);
    for (let i = 0; i < bytes; i++) buf[i] = kind == 0 ? 0 : kind == 1 ? 0xff ^ (i & 1 ? 0x80 : 0) : int(256);
    return buf;
}
function make() {
    const bad = rnd() < 0.15;
    const c = { type: pick([1, 1, 2, 2, 3, 4]), channels: pick([1, 1, 2, 2, 2, 3, 4, 6, 8]),
        fromRate: pick(rates), toRate: pick(rates), fromDepth: pick([16, 24, 32]), toDepth: pick([16, 24, 32]) };
    if (bad) {
        const k = pick(Object.keys(c));
        c[k] = k == 'channels' ? pick([129, 100000, 'a']) : k == 'type' ? pick([0, 5, 99, -1, null]) :
            k.endsWith('Rate') ? pick([0, NaN, -1, Infinity, '8000', undefined]) : pick(['16', null]);
    }
    c.ratio = c.toRate / c.fromRate;
    const s = attempt('new', () => new SampleRateStream(c));
    // NaN gets past the check of libsamplerate, and the old version did not look for it
    if (s && !isNew && !(Math.trunc(c.toRate) / Math.trunc(c.fromRate) >= 1 / 256 && Math.trunc(c.toRate) / Math.trunc(c.fromRate) <= 256)) { s.setRatio(1); c.ratio = 1; }
    if (s) live.push({ s, c });
}
const live = [];
const stop = Date.now() + seconds * 1000;
let ops = 0;
while (Date.now() < stop) {
    for (let k = 0; k < 200; k++, ops++) {
        if (live.length < 3 || (live.length < 12 && rnd() < 0.02)) { make(); continue; }
        const i = int(live.length), { s, c } = live[i], r = rnd();
        if (r < 0.80) {
            const b = attempt('transform', () => s.transform(chunk(c)));
            if (b && b.length) { b[0] ^= 1; b[b.length - 1] ^= 1; }
        } else if (r < 0.88) {
            const ratio = pick([1 / 256, 256, 1, 0.5, 2, 6, 1 / 6, rnd() * 3, 0, NaN, Infinity, -1, 256.0001]);
            attempt('setRatio', () => { s.setRatio(ratio); c.ratio = ratio; });
            if (!isNew && !(c.ratio >= 1 / 256 && c.ratio <= 256)) { s.setRatio(1); c.ratio = 1; }
        } else if (r < 0.92 && isNew) {
            attempt('flush', () => s.flush());
        } else if (r < 0.96) {
            attempt('reset', () => s.reset());
        } else if (r < 0.98 && isNew) {
            attempt('destroy', () => s.destroy());
            if (rnd() < 0.9) live.splice(i, 1);
        } else {
            live.splice(i, 1); // left to the garbage collector
        }
    }
    if (rnd() < 0.05) global.gc?.();
}
console.log(JSON.stringify({ dir: path.basename(dir), seconds, ops, calls, errors }));
