// node oddbyte.js <build dir>   100 chunks of 20 ms, one of them (the 11th) with a byte
// too many or too few. How many output chunks are wrong after it?
const path = require('path'), { SampleRate } = require(path.resolve(process.argv[2]));
const o = { type: 4, channels: 1, fromRate: 8000, toRate: 8000, fromDepth: 16, toDepth: 16 };
const chunk = (k) => { const b = Buffer.alloc(320); for (let i = 0; i < 160; i++) b.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * 200 * (k * 160 + i) / 8000)), i * 2); return b; };
for (const [name, change] of [['one byte more', (b) => Buffer.concat([b, Buffer.alloc(1)])], ['one byte less', (b) => b.subarray(0, 319)], ['a byte stream cut at 319', null]]) {
    const s = new SampleRate(o); let bad = 0, peak = 0, k = 0;
    const look = (d) => { let p = 0; for (let i = 0; i + 1 < d.length; i += 2) p = Math.max(p, Math.abs(d.readInt16LE(i))); if (p > 3300) bad++; peak = Math.max(peak, p); };
    s.on('data', look);
    if (change) for (; k < 100; k++) s.write(k == 10 ? change(chunk(k)) : chunk(k));
    else { const all = Buffer.concat(Array.from({ length: 100 }, (_, i) => chunk(i))); for (let p = 0; p < all.length; p += 319) s.write(all.subarray(p, p + 319)); }
    console.log(path.basename(process.argv[2]), name.padEnd(26), `input peak 3000, output chunks above 3300: ${bad} of 100, peak ${peak}`);
}
