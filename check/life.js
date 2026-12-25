// node life.js <build dir> [scenario]   Order of the events for each way a stream
// can end. Without a scenario it runs all of them, each in its own process, so that
// a crash or an uncaught error is seen as what it is.
const path = require('path'), dir = path.resolve(process.argv[2]);
const { pipeline, Readable, Writable, finished } = require('stream');
const pp = require('stream/promises');
const { SampleRate } = require(dir);
const log = [], put = (x) => log.push(x);
const base = { type: 2, channels: 1, fromRate: 8000, toRate: 16000, fromDepth: 16, toDepth: 16 };
const c20 = () => Buffer.alloc(320, 1);
const make = (o = {}, listen = true, err = true) => {
    const s = new SampleRate({ ...base, ...o });
    if (listen) s.on('data', () => put('data'));
    for (const e of ['end', 'finish', 'close', 'prefinish']) s.on(e, () => put(e));
    if (err) s.on('error', (e) => put(`error(${e.code || e.message})`));
    return s;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const call = (name, f) => { try { const r = f(); put(`<${name}>`); return r; } catch (e) { put(`<${name} THROWS ${e.code || e.message}>`); } };
const source = (n = 5, fail) => { let i = 0; return new Readable({ read() { i++ < n ? this.push(c20()) : fail ? this.destroy(new Error('src')) : this.push(null); } }); };
const sink = (o = {}) => { let n = 0; return new Writable({ write(c, e, cb) { put('w'); n++; if (o.fail && n == o.fail) return cb(new Error('dst')); if (o.gone && n == o.gone) { this.destroy(); return cb(); } o.slow ? setTimeout(cb, 2) : cb(); }, highWaterMark: o.hwm, final(cb) { put('sinkfinal'); cb(); } }); };
const S = {
    'end, consumer': async () => { const s = make(); s.write(c20()); s.write(c20()); await wait(5); call('end', () => s.end()); },
    'end in the same turn': () => { const s = make(); s.write(c20()); s.write(c20()); call('end', () => s.end()); },
    'end with a chunk': async () => { const s = make(); s.write(c20()); await wait(5); call('end', () => s.end(c20())); },
    'end without input': () => { const s = make(); call('end', () => s.end()); },
    'end, LINEAR': async () => { const s = make({ type: 4 }); s.write(c20()); await wait(5); call('end', () => s.end()); },
    'end twice': async () => { const s = make(); s.write(c20()); await wait(5); call('end', () => s.end()); call('end', () => s.end()); },
    'end, nobody reads': async () => { const s = make({}, false); s.write(c20()); call('end', () => s.end()); await wait(10); put('|'); s.on('data', () => put('data')); },
    'end, paused, resumed': async () => { const s = make(); s.pause(); s.write(c20()); s.end(); await wait(10); put('|'); s.resume(); },
    'end, read() by hand': async () => { const s = make({}, false); s.on('readable', () => { let c; while ((c = s.read())) put('chunk'); }); s.write(c20()); await wait(5); s.end(); },
    'end, then destroy': async () => { const s = make(); s.write(c20()); await wait(5); s.end(); call('destroy', () => s.destroy()); },
    'end, nobody reads, destroy': async () => { const s = make({}, false); s.write(c20()); s.end(); await wait(5); call('destroy', () => s.destroy()); },
    'end, callback': async () => { const s = make(); s.write(c20(), () => put('cb-write')); await wait(5); s.end(() => put('cb-end')); },
    'destroy at once': () => { const s = make(); call('destroy', () => s.destroy()); },
    'destroy after data': async () => { const s = make(); s.write(c20()); await wait(5); call('destroy', () => s.destroy()); },
    'destroy(error)': async () => { const s = make(); s.write(c20()); await wait(5); s.destroy(new Error('mine')); },
    'destroy(error), no listener': async () => { const s = make({}, true, false); s.write(c20()); await wait(5); s.destroy(new Error('mine')); },
    'destroy twice': () => { const s = make(); s.write(c20()); s.destroy(); call('destroy', () => s.destroy()); },
    'destroy in data': () => { const s = make(); s.on('data', () => s.destroy()); for (let i = 0; i < 4; i++) s.write(c20(), (e) => put(`cb(${e ? e.code : ''})`)); },
    'destroy in the last data': async () => { const s = make(); s.write(c20()); await wait(5); s.on('data', () => s.destroy()); call('end', () => s.end()); },
    'destroy in finish': async () => { const s = make(); s.on('finish', () => s.destroy()); s.write(c20()); await wait(5); s.end(); },
    'destroy in end': async () => { const s = make(); s.on('end', () => s.destroy()); s.write(c20()); await wait(5); s.end(); },
    'write in data': async () => { const s = make(); let n = 0; s.on('data', () => { if (n++ < 3) s.write(c20()); }); s.write(c20()); await wait(5); s.end(); },
    'end in data': async () => { const s = make(); s.once('data', () => s.end()); s.write(c20()); },
    'write after end': async () => { const s = make(); s.write(c20()); s.end(); call('write', () => s.write(c20())); },
    'write after end, no listener': async () => { const s = make({}, true, false); s.write(c20()); s.end(); call('write', () => s.write(c20())); },
    'write after destroy': async () => { const s = make({}, true, false); s.destroy(); call('write', () => s.write(c20(), (e) => put(`cb(${e?.code})`))); await wait(5); call('write', () => s.write(c20())); },
    'end after destroy': async () => { const s = make({}, true, false); s.destroy(); await wait(5); call('end', () => s.end()); },
    'setRatio after destroy': async () => { const s = make(); s.destroy(); await wait(5); call('setRatio', () => s.setRatio(2)); },
    'pipeline': () => new Promise((r) => pipeline(source(), make({}, false), sink(), (e) => { put(`cb(${e || ''})`); r(); })),
    'pipeline, slow sink': () => new Promise((r) => pipeline(source(12), make({ highWaterMark: 700 }, false), sink({ slow: 1, hwm: 700 }), (e) => { put(`cb(${e || ''})`); r(); })),
    'pipeline, source fails': () => new Promise((r) => pipeline(source(2, true), make({}, false), sink(), (e) => { put(`cb(${e})`); r(); })),
    'pipeline, sink fails': () => new Promise((r) => pipeline(source(), make({}, false), sink({ fail: 2 }), (e) => { put(`cb(${e})`); r(); })),
    'pipeline, sink destroyed': () => new Promise((r) => pipeline(source(), make({}, false), sink({ gone: 2 }), (e) => { put(`cb(${e?.code})`); r(); })),
    'pipeline, aborted': async () => { const a = new AbortController(); const src = new Readable({ read() {} }); src.push(c20()); const p = pp.pipeline(src, make({}, false), sink(), { signal: a.signal }); setTimeout(() => a.abort(), 5); await p.catch((e) => put(`rejected(${e.code})`)); },
    'addAbortSignal': async () => { const a = new AbortController(); const s = require('stream').addAbortSignal(a.signal, make()); s.write(c20()); await wait(5); a.abort(); },
    'pipe, unpipe, end': async () => { const s = make({}, false), d = sink(); s.pipe(d); s.write(c20()); await wait(5); s.unpipe(d); s.write(c20()); s.end(); await wait(10); put('|'); s.resume(); },
    'pipe, sink ends first': async () => { const s = make({}, false), d = sink(); d.on('error', (e) => put(`sinkerror(${e.code})`)); s.pipe(d); s.write(c20()); await wait(5); d.end(); s.write(c20()); s.end(); },
    'sink closed before end()': async () => { const s = make(), d = sink(); d.on('error', (e) => put(`sinkerror(${e.code})`)); s.on('data', (c) => d.write(c)); s.write(c20()); await wait(5); d.end(); s.end(); },
    'sink closed right after end()': async () => { const s = make(), d = sink(); d.on('error', (e) => put(`sinkerror(${e.code})`)); s.on('data', (c) => d.write(c)); s.write(c20()); await wait(5); s.end(); d.end(); },
    'for await': async () => { const s = make({}, false); s.write(c20()); s.end(); for await (const c of s) put('chunk' + (c.length > 0 ? '' : 0)); put('loop over'); },
    'for await, break': async () => { const s = make({}, false); s.write(c20()); s.write(c20()); for await (const c of s) { void c; put('chunk'); break; } put('loop over'); },
    'for await, throw': async () => { const s = make({}, false); s.write(c20()); try { for await (const c of s) { void c; throw new Error('x'); } } catch { put('caught'); } },
    'finished()': async () => { const s = make(); finished(s, (e) => put(`finished(${e?.code || ''})`)); s.write(c20()); await wait(5); s.end(); },
    'finished(), destroy': async () => { const s = make(); finished(s, (e) => put(`finished(${e?.code || ''})`)); s.write(c20()); await wait(5); s.destroy(); },
    'data listener throws': async () => { const s = make(); s.on('data', () => { throw new Error('user'); }); await wait(1); call('write', () => s.write(c20())); },
    'last data listener throws': async () => { const s = make(); s.write(c20()); await wait(5); s.on('data', () => { throw new Error('user'); }); call('end', () => s.end()); },
    'last data listener throws, no error listener': async () => { const s = make({}, true, false); s.write(c20()); await wait(5); s.on('data', () => { throw new Error('user'); }); call('end', () => s.end()); },
    'empty chunk': async () => { const s = make(); s.write(Buffer.alloc(0)); s.write(c20()); await wait(5); s.end(); },
    'one byte': async () => { const s = make(); s.write(Buffer.alloc(1)); s.write(c20()); await wait(5); s.end(); },
    'bad ratio by setRatio(0)': async () => { const s = make({}, true, false); s.write(c20()); await wait(5); call('setRatio', () => s.setRatio(0)); call('write', () => s.write(c20())); await wait(5); s.end(); },
    'bad ratio by setRatio(0), LINEAR': async () => { const s = make({ type: 4 }, true, false); s.write(c20()); await wait(5); call('setRatio', () => s.setRatio(0)); call('write', () => s.write(c20())); await wait(5); s.end(); },
    'setRatio(0) as last call': async () => { const s = make({}, true, false); s.write(c20()); await wait(5); call('setRatio', () => s.setRatio(0)); s.end(); },
    'bad ratio by rates': async () => { const s = call('new', () => make({ toRate: 8000 * 300 }, true, false)); if (s) { call('write', () => s.write(c20())); await wait(5); s.end(); } },
    'rate 0, no input': async () => { const s = call('new', () => make({ toRate: 0 }, true, false)); if (s) s.end(); },
    'channels 1.5': async () => { const s = call('new', () => make({ channels: 1.5 }, true, false)); if (s) { s.write(c20()); s.end(); } },
    'channels 0': async () => { const s = call('new', () => make({ type: 4, channels: 0 }, true, false)); if (s) { s.write(c20()); s.end(); } },
    'write(null)': () => { const s = make({}, true, false); call('write', () => s.write(null)); },
    'write(number)': () => { const s = make({}, true, false); call('write', () => s.write(5)); },
    'write(string)': () => { const s = make({}, true, false); call('write', () => s.write('abcd')); },
    'signal': async () => { const a = new AbortController(); const s = call('new', () => make({ signal: a.signal })); if (s) { s.write(c20()); await wait(5); a.abort(); } },
    'signal, no listener': async () => { const a = new AbortController(); const s = call('new', () => make({ signal: a.signal }, true, false)); if (s) { s.write(c20()); await wait(5); a.abort(); } },
    'signal, aborted before': async () => { const s = call('new', () => make({ signal: AbortSignal.abort() })); if (s) call('write', () => s.write(c20())); },
    'signal, constructor throws, abort': async () => { const a = new AbortController(); call('new', () => make({ type: 9, signal: a.signal })); await wait(5); a.abort(); },
    'emitClose false': async () => { const s = call('new', () => make({ emitClose: false })); if (s) { s.write(c20()); await wait(5); s.end(); } },
    'autoDestroy false': async () => { const s = call('new', () => make({ autoDestroy: false })); if (s) { s.write(c20()); await wait(5); s.end(); } },
    'objectMode, write a string': async () => { const s = call('new', () => make({ writableObjectMode: true })); if (s) { for (let i = 0; i < 50; i++) call('write', () => s.write('some text')); s.end(); } },
    'objectMode, write an object': async () => { const s = call('new', () => make({ objectMode: true })); if (s) { for (let i = 0; i < 50; i++) call('write', () => s.write({ a: 1 })); s.end(); } },
    'decodeStrings false, string': async () => { const s = call('new', () => make({ decodeStrings: false })); if (s) { for (let i = 0; i < 50; i++) call('write', () => s.write('some text')); s.end(); } }
};
if (process.argv[3]) {
    process.on('uncaughtException', (e) => put(`UNCAUGHT(${e.code || e.message})`));
    process.on('exit', () => process._rawDebug('@' + log.join(' ').replace(/(\S+)( \1){2,}/g, (m, a) => `${a}*${m.split(' ').length}`)));
    Promise.resolve(S[process.argv[3]]()).then(() => wait(30)).then(() => process.exit(0), (e) => { put('REJECTED ' + e.message); process.exit(0); });
} else {
    const { spawnSync } = require('child_process');
    for (const k in S) {
        const r = spawnSync(process.execPath, [__filename, dir, k], { encoding: 'utf8', timeout: 5000 });
        const m = (r.stderr.match(/^@(.*)$/m) || [])[1] ?? 'no output';
        const words = r.stdout.trim() ? ' STDOUT' : '';
        console.log(`${k} :: ${m}${r.signal ? ` KILLED BY ${r.signal}` : r.status ? ` EXIT ${r.status}` : ''}${words}`);
    }
}
