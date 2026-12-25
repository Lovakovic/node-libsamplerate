const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');
const sinon = require('sinon');

// Resolves with the output of a stream that gets the input and ends
function convert(opts, input) {
    return new Promise((resolve, reject) => {
        let resample = helper.getResampler(opts);
        let output = [];
        resample.on('data', (data) => output.push(data));
        resample.on('end', () => resolve(Buffer.concat(output)));
        resample.on('error', reject);
        for (let i = 0; i < input.length; i += 640)
            resample.write(input.subarray(i, i + 640));
        resample.end();
    });
}

describe('SampleRate end of stream tests', function () {

    for (let type of [Interpolation.SINC_MEDIUM_QUALITY, Interpolation.SINC_FASTEST, Interpolation.ZERO_ORDER_HOLD, Interpolation.LINEAR]) {
        for (let [fromRate, toRate, channels] of [[8000, 48000, 1], [48000, 8000, 1], [8000, 16000, 2], [44100, 16000, 2]]) {
            it(`should output the sound up to its end, type ${type}, ${fromRate} -> ${toRate}`, async function () {
                let opts = {
                    type: type,
                    channels: channels,
                    fromRate: fromRate,
                    fromDepth: 16,
                    toRate: toRate,
                    toDepth: 16
                };
                // Half a second of a tone
                let frames = fromRate / 2;
                let input = Buffer.alloc(frames * channels * 2);
                for (let i = 0; i < frames * channels; i++)
                    input.writeInt16LE(Math.round(10000 * Math.sin(i / channels * 2 * Math.PI * 440 / fromRate)), i * 2);

                let output = await convert(opts, input);
                let outFrames = output.length / 2 / channels;
                assert(Math.abs(outFrames - toRate / 2) <= 1, `got ${outFrames} frames of ${toRate / 2}`);

                // The same sound with silence behind it goes on in the same way
                let longer = await convert(opts, Buffer.concat([input, Buffer.alloc(fromRate)]));
                assert(longer.subarray(0, output.length).equals(output));
            });
        }
    }

    it('should end without input', async function () {
        for (let type of [Interpolation.SINC_FASTEST, Interpolation.LINEAR]) {
            let output = await convert(Object.assign({}, helper.defaultOpts, { type: type }), Buffer.alloc(0));
            assert.strictEqual(output.length, 0);
        }
    });

    it('should fire error event when the last conversion fails', function (done) {
        let resample = helper.getResampler(helper.defaultOpts);
        sinon.stub(resample._samplerate, 'flush').throws(new Error('flush'));
        resample.on('error', (err) => {
            assert.strictEqual(err.message, 'flush');
            done();
        });
        resample.end();
    });
});
