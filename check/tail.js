// node tail.js <build dir>   What is in the end that `flush` adds?
// "added": output after end(). "peak": largest value there, the input has 0.5.
// "error": largest distance in the added part from the tone that goes on behind
// the end, and "before": the same in the 100 ms before it.
const path = require('path'), { SampleRate } = require(path.resolve(process.argv[2]));
function run(o, f) {
    const n = o.fromRate / 2, b = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) b.writeInt32LE(Math.round(f(i / o.fromRate, n - i) * 2147483647), i * 4);
    const s = new SampleRate({ channels: 1, fromDepth: 32, toDepth: 32, ...o }), out = []; let added = [], ending = false, sync = null;
    s.on('data', (d) => { out.push(d); if (ending) { added.push(d); sync = inside; } });
    let inside = false;
    for (let p = 0; p < b.length; p += 640) s.write(b.subarray(p, p + 640));
    return new Promise((r) => {
        s.on('end', () => {
            const a = Buffer.concat(out), m = a.length / 4, k = Buffer.concat(added).length / 4;
            const v = Array.from({ length: m }, (_, i) => a.readInt32LE(i * 4) / 2147483648);
            let peak = 0, err = 0, before = 0;
            for (let i = m - k; i < m; i++) { peak = Math.max(peak, Math.abs(v[i])); err = Math.max(err, Math.abs(v[i] - f(i / o.toRate, 1e9))); }
            for (let i = m - k - o.toRate / 10; i < m - k; i++) before = Math.max(before, Math.abs(v[i] - f(i / o.toRate, 1e9)));
            r({ k, ms: k / o.toRate * 1000, peak, err, before, last: v[m - 1], sync, m });
        });
        setImmediate(() => { ending = inside = true; s.end(); inside = false; });
    });
}
(async () => {
    const kinds = {
        silence: () => 0, '440 Hz, cut off': (t) => 0.5 * Math.cos(2 * Math.PI * 440 * t), 'constant 0.5, cut off': () => 0.5,
        '440 Hz, faded 5 ms': (t, left) => 0.5 * Math.cos(2 * Math.PI * 440 * t) * Math.min(1, left > 1e8 ? 1 : left / 40)
    };
    for (const type of [1, 2, 3, 4]) for (const [fromRate, toRate] of [[8000, 16000], [8000, 48000], [48000, 8000], [16000, 8000], [44100, 48000], [24000, 8000]]) for (const k in kinds) {
        const r = await run({ type, fromRate, toRate }, kinds[k]);
        if (process.argv[3] || k != 'silence' || r.peak) console.log(`type ${type} ${fromRate} > ${toRate} ${k.padEnd(22)} total ${r.m} added ${r.k} = ${r.ms.toFixed(2)} ms peak ${r.peak.toFixed(4)} error ${r.err.toFixed(4)} before ${r.before.toFixed(4)} last ${r.last.toFixed(4)} data inside end(): ${r.sync}`);
    }
})();
