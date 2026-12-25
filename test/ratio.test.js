const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');
const { spawnSync } = require('child_process');

function getOptions(opts) {
    return Object.assign({}, helper.defaultOpts, { channels: 1, highWaterMark: 1 << 24 }, opts);
}

describe('SampleRate ratio tests', function () {

    for (let rate of [0, -48000, NaN, undefined, null]) {
        it(`should throw error with ${rate} as sample rate`, function () {
            assert.throws(() => helper.getResampler(getOptions({ fromRate: rate })), /Invalid source sample rate/);
            assert.throws(() => helper.getResampler(getOptions({ toRate: rate })), /Invalid target sample rate/);
            assert.throws(() => helper.getResampler(getOptions({ fromRate: rate, toRate: rate })), Error);
        });
    }

    it('should throw error with sample rates that are too far apart', function () {
        for (let [fromRate, toRate] of [[100, 25700], [25700, 100], [Infinity, 8000], [8000, Infinity], [Infinity, Infinity]])
            assert.throws(() => helper.getResampler(getOptions({ fromRate: fromRate, toRate: toRate })), /SRC ratio outside/);
        for (let [fromRate, toRate] of [[100, 25600], [25600, 100]])
            helper.getResampler(getOptions({ fromRate: fromRate, toRate: toRate })).destroy();
    });

    it('should not cut fractions off sample rates', function () {
        let resample = helper.getResampler(getOptions({ fromRate: 44.1, toRate: 48 }));
        resample.write(Buffer.alloc(44100 * 2));
        let frames = resample.read().length / 2;
        resample.destroy();
        assert(Math.abs(frames - 48000) <= 1, `got ${frames} frames, expected 48000`);
    });

    for (let ratio of [0, -1, NaN, Infinity, -Infinity, 256.1, 1 / 256.1]) {
        it(`should throw error with ${ratio} as new ratio and keep the last one`, function () {
            let resample = helper.getResampler(getOptions({ fromRate: 8000, toRate: 16000 }));
            assert.throws(() => resample.setRatio(ratio), /SRC ratio outside/);
            resample.write(Buffer.alloc(320));
            assert.strictEqual(resample.read().length, 640);
            resample.destroy();
        });
    }

    for (let [ratio, type] of [['NaN', Interpolation.SINC_FASTEST], ['-1', Interpolation.LINEAR]]) {
        it(`should not block or end the process with ${ratio} as new ratio`, function () {
            this.timeout(10000);
            // Runs in a process of its own, because the fault does not return or ends the process
            let script = `
                const { SampleRate } = require('./index.js');
                const resample = new SampleRate(${JSON.stringify(getOptions({ type: type }))});
                resample.on('error', () => {});
                try {
                    resample.setRatio(${ratio});
                } catch {
                    console.log('error');
                }
                resample.write(Buffer.alloc(320));
                console.log('done');`;
            let result = spawnSync(process.execPath, ['-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL' });
            assert.strictEqual(result.signal, null, result.stderr);
            assert.strictEqual(result.stdout.trim(), 'error\ndone');
        });
    }
});
