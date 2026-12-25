const helper = require('./testHelpers');
const assert = require('assert');
const { pipeline, Readable } = require('stream');

describe('SampleRate error tests', function () {

    let resample;

    beforeEach(function () {
        // Object mode lets chunks through that the converter can not take
        resample = helper.getResampler(Object.assign({ objectMode: 1 }, helper.defaultOpts));
    });

    it('should fire error event and not throw', function (done) {
        resample.on('error', (err) => {
            assert(err instanceof Error);
            assert(resample.destroyed);
            done();
        });
        assert.doesNotThrow(() => resample.write({}));
    });

    it('should pass the error to the callback of write', function (done) {
        resample.on('error', () => {});
        resample.write({}, (err) => {
            assert(err instanceof Error);
            done();
        });
    });

    it('should end a pipeline with the error', function (done) {
        pipeline(Readable.from([Buffer.alloc(320), {}]), resample, helper.getNullstream(), (err) => {
            assert(err instanceof Error);
            done();
        });
    });

    it('should not catch errors of the consumer', function () {
        resample.on('data', () => { throw new Error('consumer'); });
        assert.throws(() => resample.write(Buffer.alloc(3840)), /consumer/);
        resample.destroy();
    });
});
