const { SampleRate, Interpolation } = require('../index.js');
const assert = require('assert');

// Noise with a different level on each channel
function createInput(frames, channels, depth) {
    let input = Buffer.alloc(frames * channels * depth / 8);
    let value = 1;
    for (let i = 0; i < frames * channels; i++) {
        value = (value * 16807) % 2147483647;
        let sample = (value / 2147483647 - 0.5) / (1 + i % channels);
        if (depth == 16)
            input.writeInt16LE(Math.floor(sample * 0x7fff), i * 2);
        else
            input.writeInt32LE(Math.floor(sample * 0x7fffffff), i * 4);
    }
    return input;
}

function convert(opts, chunks) {
    let resample = new SampleRate(Object.assign({ highWaterMark: 1 << 24 }, opts));
    let output = [];
    for (let chunk of chunks) {
        resample.write(chunk);
        output.push(resample.read() || Buffer.alloc(0));
    }
    resample.destroy();
    return Buffer.concat(output);
}

function split(input, size) {
    let chunks = [];
    for (let i = 0; i < input.length; i += size)
        chunks.push(input.subarray(i, i + size));
    return chunks;
}

describe('SampleRate partial frame tests', function () {

    for (let channels of [1, 2, 3]) {
        for (let depth of [16, 32]) {
            it(`should keep incomplete frames, ${channels} channels, ${depth} bit`, function () {
                let opts = {
                    type: Interpolation.SINC_FASTEST,
                    channels: channels,
                    fromRate: 8000,
                    fromDepth: depth,
                    toRate: 16000,
                    toDepth: depth
                };
                let input = createInput(800, channels, depth);
                let whole = convert(opts, [input]);
                assert(whole.length > 0);
                for (let size of [1, 3, 5, 321, 1001])
                    assert(convert(opts, split(input, size)).equals(whole), `differs with chunks of ${size} bytes`);
            });
        }
    }

    it('should accept empty chunks', function () {
        let opts = {
            type: Interpolation.SINC_FASTEST,
            channels: 2,
            fromRate: 8000,
            fromDepth: 16,
            toRate: 16000,
            toDepth: 16
        };
        let input = createInput(800, 2, 16);
        let empty = Buffer.alloc(0);
        let chunks = [empty];
        for (let chunk of split(input, 321))
            chunks.push(chunk, empty);
        assert(convert(opts, chunks).equals(convert(opts, [input])));
    });
});
