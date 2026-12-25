// node --expose-gc memory.js <build dir> <chunks|streams|dropped> [type] [streams] [chunks in each]
//   chunks    100,000 chunks through one stream       streams  5,000 streams, 100 at a
//   time, 50 chunks each, ended                       dropped  5,000, never ended
// "peak" is the highest rss without any forced collection, "end" the rss after one.
const path = require('path'), { SampleRate } = require(path.resolve(process.argv[2]));
const mode = process.argv[3], type = +process.argv[4] || 1, N = +process.argv[5] || 5000, C = +process.argv[6] || 50;
const o = { type, channels: 2, fromRate: 8000, toRate: 48000, fromDepth: 16, toDepth: 16 };
const rss = () => process.memoryUsage.rss() / 1e6, tick = () => new Promise(setImmediate), b = Buffer.alloc(640, 3);
let peak = 0; const marks = [];
(async () => {
    const start = rss(), s = new SampleRate(o); s.on('data', () => {}); s.write(b);
    if (mode == 'chunks') for (let i = 1; i <= 100000; i++) { s.write(b); if (i % 50 == 0) { await tick(); peak = Math.max(peak, rss()); } if (i % 20000 == 0) marks.push(Math.round(rss())); }
    else {
        let n = 0;
        await Promise.all(Array.from({ length: 100 }, async () => {
            while (n++ < N) {
                const x = new SampleRate(o); x.on('data', () => {});
                for (let i = 0; i < C; i++) { x.write(b); if (i % 5 == 0) await tick(); }
                if (mode == 'streams') await new Promise((r) => x.on('close', r).end());
                peak = Math.max(peak, rss()); if (n % (N / 5) == 0) marks.push(Math.round(rss()));
            }
        }));
    }
    for (let i = 0; i < 5; i++) { global.gc(); await tick(); }
    console.log(path.basename(process.argv[2]), mode.padEnd(8), 'type', type, 'start', Math.round(start), 'peak', Math.round(peak), 'on the way', marks.join(' '), 'end', Math.round(rss()), 'MB, seconds', process.uptime().toFixed(1));
})();
