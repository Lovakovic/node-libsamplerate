// node limits.js <build dir> <case>   One case near the limits of int or 32 bits.
const path = require('path'), { SampleRate } = require(path.resolve(process.argv[2]));
const c = process.argv[3];
const run = (o, chunk, label) => {
    const s = new SampleRate({ type: 3, channels: 1, fromDepth: 16, toDepth: 16, ...o });
    let bytes = 0, bad = 0;
    s.on('data', (d) => { bytes += d.length; for (let i = 0; i < d.length; i += Math.max(1, Math.floor(d.length / 1e6)) * 2) if (d[i] != 1 && d[i] != 0) bad++; for (let i = 1; i < 11; i++) if (d[Math.floor(d.length * i / 11)] != 1) bad++; });
    s.on('error', (e) => console.log(path.basename(process.argv[2]), label, 'error event:', e.message));
    s.on('end', () => console.log(path.basename(process.argv[2]), label, 'end, bytes', bytes, 'wrong samples', bad, 'rss MB', Math.round(process.memoryUsage().rss / 1e6)));
    try { s.write(chunk); s.end(); } catch (e) { console.log(path.basename(process.argv[2]), label, 'write throws:', e.message); }
};
const M = 2 ** 20;
const cases = {
    'in-1.9G-samples': () => run({ fromRate: 256, toRate: 1 }, Buffer.alloc(3800 * M, 1), c),
    'in-2^31-samples': () => run({ fromRate: 256, toRate: 1 }, Buffer.alloc(4100 * M, 1), c),
    'out-2^31-samples': () => run({ fromRate: 1, toRate: 256 }, Buffer.alloc(17 * M, 1), c),
    'out-2^32-8ch': () => run({ channels: 8, fromRate: 1, toRate: 256, type: 4 }, Buffer.alloc(33 * M, 1), c),
    'out-50GB': () => run({ fromRate: 1, toRate: 256 }, Buffer.alloc(100 * M, 1), c),
    'ratio-256-1MB': () => run({ fromRate: 1, toRate: 256 }, Buffer.alloc(M, 1), c),
    'channels-max': () => run({ channels: 0x1fffffff, fromRate: 1, toRate: 1, type: 4 }, Buffer.alloc(1000, 1), c),
    'channels-1e6': () => run({ channels: 1e6, fromRate: 1, toRate: 1, type: 4 }, Buffer.alloc(10e6, 1), c)
};
cases[c]();
