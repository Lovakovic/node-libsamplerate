const { Interpolation } = require('../index.js');
const assert = require('assert');
const { spawnSync } = require('child_process');

// Runs a script in a process that can not get more than 8 GB of address space
function runWithLimit(script) {
    return spawnSync('sh', ['-c', 'ulimit -v 8000000 && exec "$0" -e "$1"', process.execPath, script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
}

describe('SampleRate allocation tests', function () {

    before(function () {
        if (process.platform !== 'linux' || runWithLimit('').status !== 0)
            this.skip();
    });

    // The output takes more than 8 GB as float. For 4 channels the number of samples does not fit in 32 bits.
    for (let [channels, length] of [[1, 16777214], [4, 33554432]]) {
        it(`should give an error when there is not enough memory, ${channels} channels`, function () {
            this.timeout(20000);
            let opts = {
                type: Interpolation.LINEAR,
                channels: channels,
                fromRate: 100,
                fromDepth: 16,
                toRate: 25600,
                toDepth: 16
            };
            let result = runWithLimit(`
                const { SampleRate } = require('./index.js');
                const resample = new SampleRate(${JSON.stringify(opts)});
                const print = (err) => console.log(err.message);
                resample.on('error', print);
                try {
                    resample.write(Buffer.alloc(${length}));
                } catch (err) {
                    print(err);
                }`);
            assert.strictEqual(result.signal, null, result.stderr);
            assert.strictEqual(result.status, 0, result.stderr);
            assert.strictEqual(result.stdout.trim(), 'std::bad_alloc');
        });
    }
});
