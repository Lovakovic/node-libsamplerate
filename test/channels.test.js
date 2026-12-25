const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');
const { spawnSync } = require('child_process');

describe('SampleRate channels tests', function () {

    it('should not end the process when the number of channels is 0', function () {
        this.timeout(10000);
        // Runs in a process of its own, because the fault ends the process
        let script = `
            const { SampleRate } = require('./index.js');
            try {
                const resample = new SampleRate(${JSON.stringify(Object.assign({}, helper.defaultOpts, { channels: 0 }))});
                resample.write(Buffer.alloc(320));
            } catch (err) {
                console.log(err.message);
            }`;
        let result = spawnSync(process.execPath, ['-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
        assert.strictEqual(result.signal, null);
        assert.strictEqual(result.stdout.trim(), 'Invalid number of channels');
    });

    for (let channels of [0, -1, 1.5, 2 ** 30, 2 ** 32, NaN, Infinity, '2', null, undefined]) {
        it(`should throw error with ${typeof channels} ${channels} as channels`, function () {
            let opts = Object.assign({}, helper.defaultOpts, { channels: channels });
            assert.throws(() => helper.getResampler(opts), /Invalid number of channels/);
        });
    }

    it('should throw error with more channels than the converter takes', function () {
        let opts = Object.assign({}, helper.defaultOpts, { type: Interpolation.SINC_FASTEST });
        helper.getResampler(Object.assign({}, opts, { channels: 128 })).destroy();
        assert.throws(() => helper.getResampler(Object.assign({}, opts, { channels: 129 })), Error);
    });
});
