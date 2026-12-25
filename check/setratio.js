// node setratio.js <build dir>
// The input is a slow ramp, so the value of each output sample is the place in the
// input that it was taken from. The step between two samples must stay between
// 1 / old ratio and 1 / new ratio. "jump": a larger step, input is missing. "back":
// a smaller step, input comes twice. "tail": input frames missing at the end.
const path = require('path'), dir = path.resolve(process.argv[2]), { SampleRate } = require(dir);
const N = 24000, scale = 2147483647 * 0.9;
let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
const plans = {
    'constant 1': [1], 'down 2 > 0.5': [2, 0.5], 'up 0.5 > 2': [0.5, 2], 'down 6 > 1/6': [6, 1 / 6], 'up 1/6 > 6': [1 / 6, 6],
    'down 1 > 0.99': [1, 0.99], 'up 1 > 1.01': [1, 1.01], 'drift 0.1 %': Array.from({ length: 40 }, (_, i) => 1 + 0.001 * Math.sin(i)),
    'zigzag': Array.from({ length: 20 }, (_, i) => i % 2 ? 0.7 : 1.9)
};
const total = {};
(async () => {
    for (const type of [1, 2, 3, 4]) for (const channels of [1, 2]) for (const chunk of ['20ms', 'random', 'single']) for (const name in plans) {
        const ratios = plans[name];
        const s = new SampleRate({ type, channels, fromRate: 48000, toRate: 48000 * ratios[0], fromDepth: 32, toDepth: 32 });
        const out = []; s.on('data', (d) => out.push(d));
        const end = new Promise((r) => s.on('end', r));
        let k = 0;
        for (let p = 0; p < N;) {
            const n = Math.min(N - p, chunk == '20ms' ? 960 : chunk == 'random' ? 1 + Math.floor(rnd() * 700) : rnd() < 0.7 ? 1 : 200);
            const b = Buffer.alloc(n * channels * 4);
            for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) b.writeInt32LE(Math.round(((p + i) / N - 0.5) * scale), (i * channels + c) * 4);
            const want = Math.min(ratios.length - 1, Math.floor(p / N * ratios.length));
            if (want != k) s.setRatio(ratios[k = want]);
            s.write(b); p += n;
        }
        s.end(); await end;
        const o = Buffer.concat(out), m = o.length / 4 / channels, pos = new Float64Array(m);
        for (let i = 0; i < m; i++) pos[i] = (o.readInt32LE(i * channels * 4) / scale + 0.5) * N;
        const lo = 1 / Math.max(...ratios), hi = 1 / Math.min(...ratios);
        // The sinc converters see silence before the first and behind the last frame, and
        // LINEAR gives the first frame twice, also in one call. Leave those out.
        const edge = type < 3 ? 400 : 2, hold = type == 3 ? 1 : 0;
        let jump = 0, back = 0;
        for (let i = Math.ceil(edge * Math.max(...ratios)); i < m && pos[i - 1] < N - edge; i++) {
            const d = pos[i] - pos[i - 1];
            jump = Math.max(jump, d - hi - hold); back = Math.max(back, lo - d - hold);
        }
        const lost = N - (type < 3 ? NaN : pos[m - 1] + 1);
        const t = total[`type ${type} ${name}`] ||= { runs: 0, jump: 0, back: 0, bad: 0, tail: 0 };
        t.runs++; t.jump = Math.max(t.jump, jump); t.back = Math.max(t.back, back); t.tail = Math.max(t.tail, lost || 0);
        if (jump > 0.1 || back > 0.1) t.bad++;
    }
    let runs = 0, bad = 0;
    for (const k in total) { const t = total[k]; runs += t.runs; bad += t.bad; if (t.bad || process.argv[3]) console.log(path.basename(dir), k.padEnd(24), `runs ${t.runs} bad ${t.bad} jump ${t.jump.toFixed(3)} back ${t.back.toFixed(3)} tail ${t.tail.toFixed(2)}`); }
    console.log(path.basename(dir), 'runs', runs, 'with a jump or a repeat above 0.1 frame', bad);
})();
