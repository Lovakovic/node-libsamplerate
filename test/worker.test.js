const assert = require('assert');
const { spawnSync } = require('child_process');

// Runs in a process of its own, because the fault ends the process or never lets it end
const script = `
const { Worker } = require('worker_threads');
const code = \`
    const { SampleRate } = require('./index.js');
    const resample = new SampleRate();
    resample.write(Buffer.alloc(3840));
\`;
const run = () => new Promise((resolve, reject) => {
    new Worker(code, { eval: true }).on('error', reject).on('exit', resolve);
});
(async () => {
    for (let i = 0; i < 30; i++)
        await run();
    console.log('done');
})();
`;

describe('SampleRate worker tests', function () {

    it('should load in one worker thread after another', function () {
        this.timeout(50000);
        let result = spawnSync(process.execPath, ['-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8', timeout: 40000, killSignal: 'SIGKILL' });
        assert.strictEqual(result.signal, null, result.stderr);
        assert.strictEqual(result.status, 0, result.stderr);
        assert.strictEqual(result.stdout.trim(), 'done');
    });
});
