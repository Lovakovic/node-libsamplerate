const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');
const sinon = require('sinon');



describe('SampleRate misc tests', function () {

    let resample;
    let gen;
    let nullStream;

    afterEach(function () {

    });

    it('should apply new ratio', function (done) {
        this.timeout(10000);
        let eventSpy = sinon.spy();
        let opts = JSON.parse(JSON.stringify(helper.defaultOpts));
        let genTotal = 0;
        let resampleTotal = 0;
        let ratio = 0.5;

        let doAssert = () => {
            let testRatio = resampleTotal / genTotal;
            assert.deepEqual(Number.parseFloat(ratio).toFixed(2), Number.parseFloat(testRatio).toFixed(2));
            assert(eventSpy.called, 'Event did not fire in 6000ms.');
            assert(eventSpy.calledOnce, 'Event fired more than once');
            resample.destroy();
            gen.destroy();
            nullStream.destroy();
            done();
        }

        resample = helper.getResampler(opts);
        gen = helper.getGenerator(opts);
        nullStream = helper.getNullstream();

        gen.on('end', () => {
            resample.end();
        });

        gen.on('data', (data) => {
            genTotal += data.length;
        });

        resample.on('pipe', () => {
            resample.setRatio(0.5);
        })

        resample.on('data', (data) => {
            resampleTotal += data.length;
        })

        nullStream.on('end', doAssert);

        resample.on('end', () => {
            eventSpy();
        });

        gen.pipe(resample).pipe(nullStream);
    });

    it('should size output for single frame input when downsampling below half', function (done) {
        let opts = JSON.parse(JSON.stringify(helper.defaultOpts));
        opts.type = Interpolation.SINC_FASTEST;
        opts.channels = 1;
        opts.fromRate = 48000;
        opts.toRate = 16000;
        resample = helper.getResampler(opts);
        let outFrames = 0;
        for (let i = 0; i < 3000; i++) {
            resample.write(Buffer.alloc(2));
            let out = resample.read();
            if (out)
                outFrames += out.length / 2;
        }
        assert(Math.abs(outFrames - 1000) < 50, `got ${outFrames} frames, expected about 1000`);
        resample.destroy();
        done();
    });

    it('should size output for irregular chunk sizes', function (done) {
        let chunks = [1, 3, 7, 13, 159, 321];
        for (let [fromRate, toRate, depth] of [[16000, 24000, 16], [24000, 16000, 16], [44100, 48000, 32], [16000, 24000, 32]]) {
            let opts = JSON.parse(JSON.stringify(helper.defaultOpts));
            opts.type = Interpolation.SINC_FASTEST;
            opts.channels = 1;
            opts.fromRate = fromRate;
            opts.toRate = toRate;
            opts.fromDepth = depth;
            opts.toDepth = depth;
            resample = helper.getResampler(opts);
            let inFrames = 0;
            let outFrames = 0;
            for (let i = 0; i < 2000; i++) {
                let frames = chunks[i % chunks.length];
                resample.write(Buffer.alloc(frames * depth / 8));
                inFrames += frames;
                let out = resample.read();
                if (out)
                    outFrames += out.length / (depth / 8);
            }
            let expected = inFrames * toRate / fromRate;
            assert(Math.abs(outFrames - expected) < 50, `${fromRate} -> ${toRate}: got ${outFrames} frames, expected about ${expected}`);
            resample.destroy();
        }
        done();
    });

    it('should throw error with invalid fromDepth', function (done) {
        let opts = JSON.parse(JSON.stringify(helper.defaultOpts));
        opts.fromDepth = 20;
        assert.throws(() => { helper.getResampler(opts) }, Error);
        done();
    });

    it('should throw error with invalid toDepth', function (done) {
        let opts = JSON.parse(JSON.stringify(helper.defaultOpts));
        opts.toDepth = 20;
        assert.throws(() => { helper.getResampler(opts) }, Error);
        done();
    });
});
