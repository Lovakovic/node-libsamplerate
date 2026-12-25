// node --expose-gc native.js <build dir> <external.node>   Life of the native object, step by step,
// and what V8 is told about its memory.
const path = require('path'), dir = path.resolve(process.argv[2]);
const { SampleRateStream: C } = require(path.join(dir, 'build/Release/libsamplerate.node'));
const told = require(path.resolve(process.argv[3]));
const isNew = 'flush' in C.prototype;
const crypto = require('crypto');
const o = { type: 2, channels: 2, fromRate: 8000, toRate: 48000, fromDepth: 16, toDepth: 16 };
const inp = crypto.createHash('sha512').update('x').digest(), big = Buffer.concat(Array.from({ length: 40 }, () => inp));
const t = (f) => { try { const r = f(); return r === undefined ? 'ok' : Buffer.isBuffer(r) ? r.length + ' bytes' : r; } catch (e) { return `throws "${e.message}"`; } };
const say = (k, v) => console.log(path.basename(dir), k.padEnd(44), v);
if (isNew) for (const type of [1, 2, 3, 4]) {
    const n = () => new C({ ...o, type });
    const ref = n(), all = Buffer.concat([ref.transform(big), ref.flush()]);
    let s = n(); const a = s.transform(big), f1 = s.flush(), f2 = s.flush(), after = s.transform(big), f3 = s.flush();
    say(`type ${type}: transform, flush, flush`, `${a.length} ${f1.length} ${f2.length}`);
    say(`type ${type}: then transform, flush`, `${after.length} ${f3.length}`);
    s.reset();
    say(`type ${type}: reset after flush is as new`, Buffer.concat([s.transform(big), s.flush()]).equals(all));
    s = n(); s.transform(big.subarray(0, 101)); s.reset();
    say(`type ${type}: reset with half a frame is as new`, Buffer.concat([s.transform(big), s.flush()]).equals(all));
    s = n(); s.setRatio(1); s.transform(big); s.setRatio(6); s.reset();
    say(`type ${type}: reset after setRatio is as new`, Buffer.concat([s.transform(big), s.flush()]).equals(all));
    s = n(); s.flush(); say(`type ${type}: flush without input, twice`, `${t(() => s.flush())}`);
    s.destroy();
    say(`type ${type}: after destroy: transform, flush, reset, setRatio, destroy`, [() => s.transform(big), () => s.flush(), () => s.reset(), () => s.setRatio(1), () => s.destroy()].map(t).join(', '));
}
const ext = () => { for (let i = 0; i < 6; i++) global.gc(); return told(); };
const settle = async () => { for (let i = 0; i < 5; i++) { global.gc(); await new Promise(setImmediate); } return ext(); };
(async () => {
    const start = await settle();
    let keep = Array.from({ length: 100 }, () => new C(o));
    say('external bytes for each of 100 converters', (ext() - start) / 100);
    if (isNew) { keep.forEach((s) => s.destroy()); say('  after destroy', (ext() - start)); keep.forEach((s) => s.destroy()); say('  after a second destroy', (ext() - start)); }
    keep = null; say('  after they are collected', (await settle()) - start);
    for (const bad of [{ type: 9 }, { type: 0 }, { channels: 0, type: 2 }, { channels: 200 }, { fromRate: 'x' }, { toRate: 0 }, { toDepth: undefined }, { type: 1, channels: 2, fromRate: 1, toRate: 1000 }]) {
        let msg; for (let i = 0; i < 2000; i++) msg = t(() => { new C({ ...o, ...bad }); return 'no error'; });
        say(`2000 constructors with ${JSON.stringify(bad)}`, `${msg}, external ${(await settle()) - start}`);
    }
    for (let i = 0; i < 2000; i++) new C(o);
    say('2000 dropped converters, collected', (await settle()) - start);
    say('rss MB', Math.round(process.memoryUsage().rss / 1e6));
})();
