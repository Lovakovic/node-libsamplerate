// node time.js <build dir> [seconds]   Microseconds for a chunk of 20 ms.
const path = require('path'), { SampleRate } = require(path.resolve(process.argv[2]));
const secs = +process.argv[3] || 0.15;
const out = {};
(async () => {
for (const [name, o] of Object.entries({
    'ZOH 8>16 mono': { type: 3, channels: 1, fromRate: 8000, toRate: 16000 }, 'LIN 8>16 mono': { type: 4, channels: 1, fromRate: 8000, toRate: 16000 },
    'LIN 24>8 mono': { type: 4, channels: 1, fromRate: 24000, toRate: 8000 }, 'ZOH 48>44.1 st': { type: 3, channels: 2, fromRate: 48000, toRate: 44100 }, 'LIN 48>44.1 st': { type: 4, channels: 2, fromRate: 48000, toRate: 44100 },
    'FAST 8>16 mono': { type: 2, channels: 1, fromRate: 8000, toRate: 16000 }, 'FAST 48>8 st': { type: 2, channels: 2, fromRate: 48000, toRate: 8000 }, 'MED 8>16 mono': { type: 1, channels: 1, fromRate: 8000, toRate: 16000 }
})) {
    const s = new SampleRate({ fromDepth: 16, toDepth: 16, ...o }); let n = 0; s.on('data', (d) => { n += d.length; });
    const b = Buffer.alloc(o.fromRate / 50 * o.channels * 2); for (let i = 0; i < b.length; i++) b[i] = i * 7;
    for (let i = 0; i < 3000; i++) s.write(b);
    let k = 0; const t = process.hrtime.bigint(); let e;
    do { for (let i = 0; i < 200; i++) s.write(b); k += 200; await new Promise(setImmediate); e = Number(process.hrtime.bigint() - t); } while (e < secs * 1e9);
    out[name] = e / k / 1000; s.destroy();
}
// a whole life of a stream: new, 5 chunks, end, close
    for (const type of [2, 4]) {
        const t = process.hrtime.bigint(); const n = 1500;
        for (let i = 0; i < n; i++) await new Promise((r) => { const s = new SampleRate({ type, channels: 1, fromRate: 8000, toRate: 16000, fromDepth: 16, toDepth: 16 }); s.on('data', () => {}).on('close', r); for (let j = 0; j < 5; j++) s.write(Buffer.alloc(320)); s.end(); });
        out['life type ' + type] = Number(process.hrtime.bigint() - t) / n / 1000;
    }
    console.log(JSON.stringify(out));
})();
