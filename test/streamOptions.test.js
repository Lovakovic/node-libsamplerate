const helper = require('./testHelpers');
const assert = require('assert');

describe('SampleRate stream options tests', function () {

    it('should accept the options of a Transform stream', function () {
        for (let opts of [{ autoDestroy: true }, { emitClose: false }, { decodeStrings: true }, { encoding: undefined }, { highWaterMark: 1000 }]) {
            let resample = helper.getResampler(Object.assign({}, helper.defaultOpts, opts));
            resample.write(Buffer.alloc(3840));
            assert(resample.read().length > 0);
            resample.destroy();
        }
    });

    it('should accept an abort signal', function (done) {
        let controller = new AbortController();
        let resample = helper.getResampler(Object.assign({}, helper.defaultOpts, { signal: controller.signal }));
        resample.on('error', (err) => {
            assert.strictEqual(err.name, 'AbortError');
            done();
        });
        controller.abort();
    });

    it('should accept a signal that is aborted already', function (done) {
        let resample = helper.getResampler(Object.assign({}, helper.defaultOpts, { signal: AbortSignal.abort() }));
        resample.on('error', (err) => {
            assert.strictEqual(err.name, 'AbortError');
            done();
        });
    });
});
