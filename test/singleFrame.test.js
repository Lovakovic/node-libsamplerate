const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');

function convert(opts, chunks) {
    let resample = helper.getResampler(opts);
    let output = [];
    for (let chunk of chunks) {
        resample.write(chunk);
        output.push(resample.read() || Buffer.alloc(0));
    }
    resample.destroy();
    return Buffer.concat(output);
}

describe('SampleRate single frame tests', function () {

    for (let channels of [1, 2]) {
        for (let [fromRate, toRate] of [[8000, 16000], [16000, 8000], [8000, 44100]]) {
            it(`should convert chunks of a single frame with LINEAR, ${channels} channels, ${fromRate} -> ${toRate}`, function () {
                let opts = {
                    type: Interpolation.LINEAR,
                    channels: channels,
                    fromRate: fromRate,
                    fromDepth: 16,
                    toRate: toRate,
                    toDepth: 16
                };
                let input = Buffer.alloc(400 * channels * 2);
                for (let i = 0; i < input.length / 2; i++)
                    input.writeInt16LE(Math.round(10000 * Math.sin(i / 10)), i * 2);
                let single = [];
                for (let i = 0; i < input.length; i += channels * 2)
                    single.push(input.subarray(i, i + channels * 2));
                assert(convert(opts, single).equals(convert(opts, [input])));
            });
        }
    }
});
