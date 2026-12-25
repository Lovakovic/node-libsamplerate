const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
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

describe('SampleRate destroy tests', function () {

    for (let end of ['end', 'destroy']) {
        it(`should free the converter on ${end}`, function () {
            this.timeout(20000);
            // Runs in a process of its own to have a clean measure
            let script = `
                const { SampleRate } = require('./index.js');
                const tick = () => new Promise((resolve) => setImmediate(resolve));
                const run = async () => {
                    let streams = [];
                    for (let i = 0; i < 100; i++) {
                        let resample = new SampleRate(${JSON.stringify(opts)});
                        resample.resume();
                        resample.write(Buffer.alloc(640));
                        streams.push(resample);
                    }
                    // Streams that live for a while are only found by a full garbage collection
                    gc({ type: 'minor' });
                    gc({ type: 'minor' });
                    for (let resample of streams)
                        resample.${end}();
                    await tick();
                    await tick();
                };
                (async () => {
                    await run();
                    const before = process.memoryUsage.rss();
                    for (let i = 0; i < 10; i++)
                        await run();
                    console.log((process.memoryUsage.rss() - before) / 1048576);
                })();`;
            let result = spawnSync(process.execPath, ['--expose-gc', '-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
            assert.strictEqual(result.status, 0, result.stderr);
            // The converters of 1000 streams are 280 MB
            assert(Number(result.stdout) < 100, `memory grows by ${Math.round(result.stdout)} MB`);
        });
    }

    it('should not fail when used after destroy', function (done) {
        let resample = helper.getResampler(opts);
        let errors = [];
        resample.on('error', (err) => errors.push(err.code));
        resample.write(Buffer.alloc(640));
        resample.destroy();
        resample.destroy();
        resample.setRatio(0.5);
        resample.write(Buffer.alloc(640));
        resample.end();
        assert.throws(() => resample._samplerate.transform(Buffer.alloc(640)), Error);
        assert.throws(() => resample._samplerate.flush(), Error);
        setImmediate(() => {
            assert.deepStrictEqual(errors.filter((code) => code !== 'ERR_STREAM_DESTROYED'), []);
            done();
        });
    });

    it('should free the converter when the stream is created with an aborted signal', function (done) {
        let resample = helper.getResampler(Object.assign({}, opts, { signal: AbortSignal.abort() }));
        // Without a converter it can not convert
        assert.throws(() => resample._samplerate.transform(Buffer.alloc(640)), Error);
        resample.on('error', () => done());
    });

    it('should stop when a consumer destroys the stream', function (done) {
        let resample = helper.getResampler(opts);
        let chunks = 0;
        resample.on('data', () => {
            chunks++;
            resample.destroy();
        });
        resample.on('close', () => {
            assert.strictEqual(chunks, 1);
            done();
        });
        resample.cork();
        for (let i = 0; i < 10; i++)
            resample.write(Buffer.alloc(640));
        resample.uncork();
    });
});
