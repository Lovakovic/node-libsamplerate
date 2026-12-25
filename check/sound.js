// node sound.js <build dir> <path of direct> <type>
// Output of random chunks against one call of libsamplerate, for all pairs of rates,
// 1 and 2 channels, 16 and 32 bit in and out. Chunks are cut in whole frames
// ("frames"), at any byte ("bytes"), or are all of 20 ms ("20ms").
const path = require('path'), { execFileSync } = require('child_process');
const dir = path.resolve(process.argv[2]), direct = path.resolve(process.argv[3]), type = +process.argv[4];
const { SampleRate } = require(dir);
let seed = 42 + type;
const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
const rates = [8000, 16000, 24000, 32000, 44100, 48000];
function input(rate, ch, depth) { // two tones and noise, near full scale; no silence at either end
    const n = Math.floor(rate * 0.35) + Math.floor(rnd() * 50), size = depth / 8, b = Buffer.alloc(n * ch * size);
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
        const v = 0.5 * Math.cos(2 * Math.PI * (440 + 200 * c) * i / rate) + 0.3 * Math.sin(2 * Math.PI * 1900 * i / rate) + 0.15 * (rnd() * 2 - 1);
        size == 2 ? b.writeInt16LE(Math.round(v * 32767), (i * ch + c) * 2) : b.writeInt32LE(Math.round(v * 2147483647), (i * ch + c) * 4);
    }
    return b;
}
function convert(o, inp, mode) {
    return new Promise((res, rej) => {
        const s = new SampleRate(o), out = [];
        s.on('data', (d) => out.push(d)).on('error', rej).on('end', () => res(Buffer.concat(out)));
        const frame = o.channels * o.fromDepth / 8;
        for (let p = 0; p < inp.length;) {
            const n = mode == '20ms' ? frame * Math.round(o.fromRate / 50) : mode == 'frames' ? frame * (rnd() < 0.2 ? 1 : 1 + Math.floor(rnd() * 900)) : 1 + Math.floor(rnd() * 5000);
            s.write(inp.subarray(p, p += n));
        }
        s.end();
    });
}
(async () => {
    const r = {};
    for (const from of rates) for (const to of rates) for (const channels of [1, 2]) for (const fromDepth of [16, 32]) for (const toDepth of [16, 32]) {
        const inp = input(from, channels, fromDepth);
        const want = execFileSync(direct, [type, channels, from, to, fromDepth, toDepth].map(String), { input: inp, stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
        const T = toDepth == 16 ? Int16Array : Int32Array, scale = toDepth == 16 ? 1 / 32768 : 1 / 2147483648;
        const w = new T(want.buffer.slice(want.byteOffset, want.byteOffset + want.length));
        for (const mode of ['20ms', 'frames', 'bytes']) {
            const got = await convert({ type, channels, fromRate: from, toRate: to, fromDepth, toDepth }, inp, mode);
            const g = new T(got.buffer.slice(got.byteOffset, got.byteOffset + got.length));
            const k = r[mode] ||= { cases: 0, identical: 0, sameLength: 0, frames: [0, 0], maxDiffSame: 0, over1e4: 0 };
            k.cases++;
            const d = (g.length - w.length) / channels;
            k.frames = [Math.min(k.frames[0], d), Math.max(k.frames[1], d)];
            if (!d) k.sameLength++;
            if (got.equals(want)) k.identical++;
            let m = 0; for (let i = 0; i < Math.min(g.length, w.length); i++) m = Math.max(m, Math.abs(g[i] - w[i]) * scale);
            k.maxDiffSame = Math.max(k.maxDiffSame, m);
            if (m > 1e-4) k.over1e4++;
        }
    }
    for (const m in r) console.log(path.basename(dir), 'type', type, m.padEnd(6), JSON.stringify(r[m]));
})();
