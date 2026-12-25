// node --expose-gc fuzz-stream.js <build dir> <seconds> <seed>
// Random calls on SampleRate streams, also from inside their events. Checks for each
// stream: one 'end', 'close' and 'error' at most, nothing after 'end' or 'close',
// and how far the number of frames is from ratio * input when the ratio was constant.
const path = require('path');
const dir = path.resolve(process.argv[2]);
const seconds = +process.argv[3] || 10;
let seed = +process.argv[4] || 1;
const { SampleRate } = require(dir);
const isNew = '_flush' in SampleRate.prototype && Object.hasOwn(SampleRate.prototype, '_flush');
const assert = require('assert');
function rnd() {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (n) => Math.floor(rnd() * n), pick = (a) => a[int(a.length)];
const rates = [8000, 16000, 24000, 32000, 44100, 48000];
const count = { streams: 0, ended: 0, checked: 0, closed: 0, data: 0 }, errors = {};
let live = [];
const act = (t, inside) => {
    const { s, o } = t, r = rnd();
    if (r < 0.70) {
        if (s.writableEnded || s.destroyed) { if (rnd() < 0.9) return; }
        const frame = o.channels * o.fromDepth / 8;
        const n = pick([int(frame * 4), frame * o.fromRate / 50, frame * o.fromRate / 50, frame, 0, int(3000)]);
        const b = Buffer.alloc(n, int(256));
        if (!s.writableEnded && !s.destroyed) t.bytesIn += n;
        s.write(b);
    } else if (r < 0.75) s.end();
    else if (r < 0.77) { t.cut = true; s.destroy(rnd() < 0.3 ? new Error('mine') : undefined); }
    else if (r < 0.80) { t.cut = true; s.setRatio(pick([0.5, 1, 2, 1 / 6, 6])); }
    else if (r < 0.83) s.pause();
    else if (r < 0.90) s.resume();
    else if (r < 0.92) s.cork();
    else if (r < 0.95) s.uncork();
    else if (r < 0.96 && t.abort) { t.cut = true; t.abort.abort(); }
    else if (!inside && r < 0.99) { const c = s.read(pick([undefined, int(500)])); void c; }
};
function make() {
    const o = { type: pick([1, 2, 3, 4]), channels: pick([1, 1, 2, 2, 3]), fromRate: pick(rates), toRate: pick(rates),
        fromDepth: pick([16, 32]), toDepth: pick([16, 32]), highWaterMark: pick([1, 1000, 16384, 65536]) };
    const t = { o, bytesIn: 0, bytesOut: 0, end: 0, close: 0, error: 0 };
    if (isNew && rnd() < 0.2) { t.abort = new AbortController(); o.signal = t.abort.signal; if (rnd() < 0.2) { t.cut = true; t.abort.abort(); } }
    const s = t.s = new SampleRate(o);
    count.streams++;
    const inside = rnd() < 0.3 ? 0.1 : 0;
    s.on('data', (d) => {
        count.data++; t.bytesOut += d.length;
        assert(!t.end && !t.close, 'data after the end');
        if (rnd() < inside) act(t, true);
    });
    s.on('end', () => { t.end++; assert(t.end == 1); assert(!t.close); count.ended++; });
    s.on('finish', () => { if (rnd() < inside) act(t, true); });
    s.on('error', (e) => { t.cut = true; t.error++; assert(t.error == 1); errors[e.message] = (errors[e.message] || 0) + 1; });
    s.on('close', () => {
        t.close++; assert(t.close == 1); count.closed++;
        if (t.end && !t.cut && !t.error) {
            count.checked++;
            const fin = Math.floor(t.bytesIn / (o.channels * o.fromDepth / 8)), out = t.bytesOut / (o.channels * o.toDepth / 8);
            const want = fin * o.toRate / o.fromRate;
            const d = out - want;
            t.o.diff = d;
            max[o.type] = [Math.min(max[o.type]?.[0] ?? 0, d), Math.max(max[o.type]?.[1] ?? 0, d)];
        }
        live = live.filter((x) => x != t);
    });
    live.push(t);
}
const max = {};
const stop = Date.now() + seconds * 1000;
(function turn() {
    for (let k = 0; k < 40; k++) {
        if (live.length < 4 || (live.length < 30 && rnd() < 0.1)) make();
        else act(pick(live), false);
    }
    if (live.length >= 30) live.splice(int(30), 1)[0].cut = true; // abandoned
    if (rnd() < 0.01) global.gc?.();
    if (Date.now() < stop) setImmediate(turn);
    else console.log(JSON.stringify({ dir: path.basename(dir), seconds, ...count, frameDiffByType: max, errors }));
})();
