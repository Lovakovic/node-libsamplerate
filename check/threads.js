// node threads.js <build dir> <processes for each mode>   Loads, converts and ends in
// worker threads. Every process is one run; its exit code and signal are counted.
//   one     5 workers one after the other      ten   10 at once, to their end
//   term    10 at once, terminate() at a random moment, twice
//   wexit   process.exit() in a worker, from inside a conversion
//   exit    process.exit() of the process, while it and 6 workers convert
const { Worker, isMainThread, workerData } = require('worker_threads');
const path = require('path');
const work = (dir, endless, exitAt) => new Promise((res) => {
    const { SampleRate } = require(dir); let n = 0; const crypto = require('crypto').createHash('md5');
    const all = [];
    for (let k = 0; k < 4; k++) all.push(new Promise((r) => {
        const s = new SampleRate({ type: 1 + k, channels: 2, fromRate: 8000, toRate: 48000, fromDepth: 16, toDepth: 16 });
        s.on('data', (d) => { crypto.update(d); if (exitAt && ++n == exitAt) process.exit(7); }).on('end', r);
        let i = 0;
        (function next() {
            for (let j = 0; j < 5; j++) s.write(Buffer.alloc(endless && Math.random() < 0.2 ? 64000 : 640, i));
            if (endless && Math.random() < 0.3) { new SampleRate({ type: 1, channels: 2, fromRate: 8000, toRate: 8000, fromDepth: 16, toDepth: 16 }).destroy(); try { new SampleRate({ type: 9, channels: 2, fromRate: 8000, toRate: 8000, fromDepth: 16, toDepth: 16 }); } catch { /* wanted */ } try { s.setRatio('x'); } catch { /* wanted */ } }
            if (endless || ++i < 10) setImmediate(next); else s.end();
        })();
    }));
    Promise.all(all).then(() => res(crypto.digest('hex')));
});
if (!isMainThread) {
    work(workerData.dir, workerData.endless, workerData.exitAt).then((h) => require('worker_threads').parentPort.postMessage(h));
} else if (process.argv[4]) {
    const dir = path.resolve(process.argv[2]), mode = process.argv[4], hashes = new Set();
    const start = (o) => new Promise((r) => { const w = new Worker(__filename, { workerData: { dir, ...o }, stdout: true }); w.on('message', (h) => hashes.add(h)); w.on('error', (e) => { console.error('worker error', e.message); process.exitCode = 3; }); w.on('exit', r); if (o.kill) setTimeout(() => w.terminate(), 20 + Math.random() * 120); });
    const many = (n, o) => Promise.all(Array.from({ length: n }, () => start(o())));
    (async () => {
        if (Math.random() < 0.5) require(dir);
        if (mode == 'one') for (let i = 0; i < 5; i++) await start({});
        if (mode == 'ten') await many(10, () => ({}));
        if (mode == 'term') for (let i = 0; i < 2; i++) await many(10, () => ({ endless: true, kill: true }));
        if (mode == 'wexit') await many(6, () => ({ endless: true, exitAt: 1 + Math.floor(Math.random() * 60) }));
        if (mode == 'exit') { many(6, () => ({ endless: true })); work(dir, true); setTimeout(() => process.exit(0), 40 + Math.random() * 120); return; }
        if (mode != 'one' && mode != 'ten') hashes.clear();
        hashes.add(await work(dir)); // the process still converts, and right
        if (hashes.size != 1) process.exitCode = 4;
    })();
} else {
    const { spawn } = require('child_process'), N = +process.argv[3], res = {}, jobs = [];
    for (const m of ['one', 'ten', 'term', 'wexit', 'exit']) for (let i = 0; i < N; i++) jobs.push(m);
    const run = async () => {
        for (let m; (m = jobs.pop());) await new Promise((r) => {
            const c = spawn(process.execPath, [__filename, process.argv[2], '0', m], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
            c.stderr.on('data', (d) => err += d);
            const t = setTimeout(() => { c.hung = true; c.kill('SIGKILL'); }, 20000);
            c.on('close', (code, sig) => { clearTimeout(t); const k = c.hung ? 'HUNG' : sig || (code ? 'exit ' + code : 'ok'); (res[m] ||= {})[k] = (res[m][k] || 0) + 1; r(); });
        });
    };
    Promise.all([run(), run(), run()]).then(() => console.log(process.version, path.basename(process.argv[2]), JSON.stringify(res)));
}
