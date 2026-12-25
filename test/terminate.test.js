const { Interpolation } = require('../index.js');
const assert = require('assert');
const { spawnSync } = require('child_process');

const opts = {
    type: Interpolation.SINC_MEDIUM_QUALITY,
    channels: 1,
    fromRate: 8000,
    fromDepth: 16,
    toRate: 16000,
    toDepth: 16
};

// Both take much longer than the time until the stop
const actions = {
    'converts': 'new SampleRate(opts).write(Buffer.alloc(1600000));',
    // LINEAR needs little memory for a converter
    'creates streams': `opts.type = ${Interpolation.LINEAR}; for (;;) new SampleRate(opts);`
};

describe('SampleRate terminate tests', function () {

    for (let [name, action] of Object.entries(actions)) {
        for (let stop of ['worker.terminate()', 'process.exit()']) {
            it(`should not end the process on ${stop} while a worker thread ${name}`, function () {
                this.timeout(20000);
                // Runs in a process of its own, because the fault ends the process
                let script = `
                    const { Worker } = require('worker_threads');
                    const code = \`
                        const { SampleRate } = require('./index.js');
                        const opts = ${JSON.stringify(opts)};
                        require('worker_threads').parentPort.postMessage('ready');
                        ${action}
                    \`;
                    const worker = new Worker(code, { eval: true });
                    worker.on('message', () => setTimeout(() => ${stop}, 20));`;
                let result = spawnSync(process.execPath, ['-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
                assert.strictEqual(result.signal, null, result.stderr);
                assert.strictEqual(result.status, 0, result.stderr);
            });
        }
    }
});
