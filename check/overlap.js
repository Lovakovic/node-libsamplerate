// LD_PRELOAD=libjemalloc.so.2 node overlap.js <build dir> <streams> [20ms|random|ratio] [channels] [at a time]
// Counts streams that end with an 'error' event. 50 chunks for each stream.
//   20ms    chunks of 20 ms            random  chunks of random whole frames
//   ratio   chunks of 20 ms, setRatio to a smaller ratio every 10 chunks
const path = require('path'), { SampleRate } = require(path.resolve(process.argv[2]));
const N = +process.argv[3], mode = process.argv[4] || '20ms', channels = +process.argv[5] || 2, par = +process.argv[6] || 20;
let seed = 3; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
const rates = [8000, 16000, 24000, 32000, 44100, 48000], pick = (a) => a[Math.floor(rnd() * a.length)];
let started = 0, done = 0, chunks = 0; const errs = { 'in the middle': 0, 'at the end': 0 }, msg = {};
async function one() {
    while (started++ < N) {
        const fromRate = pick(rates), toRate = pick(rates);
        const s = new SampleRate({ type: pick([1, 2, 3, 4]), channels, fromRate, toRate, fromDepth: 16, toDepth: 16 });
        let ending = false; s.on('data', () => {});
        const closed = new Promise((r) => s.on('close', r));
        s.on('error', (e) => { errs[ending ? 'at the end' : 'in the middle']++; msg[e.message] = (msg[e.message] || 0) + 1; });
        for (let i = 0; i < 50 && !s.destroyed; i++, chunks++) {
            const f = mode == 'random' ? 1 + Math.floor(rnd() * 700) : fromRate / 50;
            if (mode == 'ratio' && i % 10 == 9) s.setRatio(Math.max(1 / 256, toRate / fromRate * (1 - i / 100)));
            s.write(Buffer.alloc(f * channels * 2, i));
            if (i % 10 == 0) await new Promise(setImmediate);
        }
        if (!s.destroyed) { ending = true; s.end(); }
        await closed; done++;
    }
}
Promise.all(Array.from({ length: par }, one)).then(() => console.log(path.basename(process.argv[2]), path.basename(process.env.LD_PRELOAD || 'glibc').padEnd(26), mode.padEnd(6), `channels ${channels}: streams ${done} chunks ${chunks} errors`, JSON.stringify(errs), JSON.stringify(msg)));
