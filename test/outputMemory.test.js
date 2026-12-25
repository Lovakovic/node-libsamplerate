const { Interpolation } = require('../index.js');
const assert = require('assert');
const { spawnSync } = require('child_process');

const opts = {
    type: Interpolation.ZERO_ORDER_HOLD,
    channels: 1,
    fromRate: 48000,
    fromDepth: 16,
    toRate: 48000,
    toDepth: 16
};

describe('SampleRate output memory tests', function () {

    it('should not take much more memory than the output needs', function () {
        this.timeout(20000);
        // Holds the output of 20000 chunks of 20 ms, in a process of its own to have a clean measure
        let script = `
            const { SampleRate } = require('./index.js');
            const resample = new SampleRate(${JSON.stringify(opts)});
            const input = Buffer.alloc(1920, 1);
            const convert = (chunks) => {
                let output = [];
                for (let i = 0; i < chunks; i++) {
                    resample.write(input);
                    output.push(resample.read());
                }
                return output;
            };
            convert(2000);
            gc();
            const before = process.memoryUsage.rss();
            const output = convert(20000);
            gc();
            const bytes = output.reduce((sum, data) => sum + data.length, 0);
            console.log((process.memoryUsage.rss() - before) / bytes);`;
        let result = spawnSync(process.execPath, ['--expose-gc', '-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
        assert.strictEqual(result.status, 0, result.stderr);
        let ratio = Number(result.stdout);
        assert(ratio < 1.8, `takes ${ratio.toFixed(1)} times the size of the output`);
    });

    it('should free the output without waiting for the event loop', function () {
        this.timeout(20000);
        let script = `
            const { SampleRate } = require('./index.js');
            const resample = new SampleRate(${JSON.stringify(opts)});
            const input = Buffer.alloc(1920, 1);
            const before = process.memoryUsage.rss();
            for (let i = 0; i < 100000; i++) {
                resample.write(input);
                resample.read();
            }
            console.log((process.memoryUsage.rss() - before) / 1048576);`;
        let result = spawnSync(process.execPath, ['-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
        assert.strictEqual(result.status, 0, result.stderr);
        // The output is 183 MB
        assert(Number(result.stdout) < 200, `memory grows by ${Math.round(result.stdout)} MB`);
    });
});
