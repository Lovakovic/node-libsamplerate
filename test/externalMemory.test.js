const { Interpolation } = require('../index.js');
const assert = require('assert');
const { spawnSync } = require('child_process');

const opts = {
    type: Interpolation.SINC_MEDIUM_QUALITY,
    channels: 2,
    fromRate: 8000,
    fromDepth: 16,
    toRate: 16000,
    toDepth: 16
};

describe('SampleRate external memory tests', function () {

    it('should free the converters of streams that are neither ended nor destroyed', function () {
        this.timeout(20000);
        // Runs in a process of its own to have a clean measure
        let script = `
            const { SampleRate } = require('./index.js');
            const tick = () => new Promise((resolve) => setImmediate(resolve));
            (async () => {
                const before = process.memoryUsage.rss();
                for (let i = 0; i < 20; i++) {
                    let streams = [];
                    for (let j = 0; j < 100; j++) {
                        let resample = new SampleRate(${JSON.stringify(opts)});
                        resample.resume();
                        resample.write(Buffer.alloc(640));
                        streams.push(resample);
                    }
                    // Streams that live for a while are only found by a full garbage collection
                    gc({ type: 'minor' });
                    gc({ type: 'minor' });
                    await tick();
                }
                console.log((process.memoryUsage.rss() - before) / 1048576);
            })();`;
        let result = spawnSync(process.execPath, ['--expose-gc', '-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
        assert.strictEqual(result.status, 0, result.stderr);
        // The converters of 2000 streams are 560 MB
        assert(Number(result.stdout) < 350, `memory grows by ${Math.round(result.stdout)} MB`);
    });
});
