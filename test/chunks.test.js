const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');

const rates = [8000, 16000, 24000, 44100, 48000];

// Repeatable random numbers from 0 to 1
function createRandom() {
    let value = 1;
    return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

// Tones with noise, different on each channel
function createInput(frames, channels, depth, rate) {
    let random = createRandom();
    let input = Buffer.alloc(frames * channels * depth / 8);
    for (let i = 0; i < frames * channels; i++) {
        let tone = 300 * (1 + i % channels);
        let sample = 0.5 * Math.sin(2 * Math.PI * tone * Math.floor(i / channels) / rate) + 0.3 * (random() - 0.5);
        if (depth == 16)
            input.writeInt16LE(Math.round(sample * 0x7fff), i * 2);
        else
            input.writeInt32LE(Math.round(sample * 0x7fffffff), i * 4);
    }
    return input;
}

// Chunks of random sizes in bytes, about half of them only a few bytes long
function split(input, maximum) {
    let random = createRandom();
    let chunks = [];
    for (let i = 0; i < input.length;) {
        let size = Math.floor(random() * (random() < 0.5 ? 10 : maximum));
        chunks.push(input.subarray(i, i + size));
        i += size;
    }
    return chunks;
}

function convert(opts, chunks) {
    return new Promise((resolve, reject) => {
        let resample = helper.getResampler(Object.assign({ highWaterMark: 1 << 24 }, opts));
        let output = [];
        resample.on('data', (data) => output.push(data));
        resample.on('end', () => resolve(Buffer.concat(output)));
        resample.on('error', reject);
        for (let chunk of chunks)
            resample.write(chunk);
        resample.end();
    });
}

describe('SampleRate chunks tests', function () {

    for (let [name, type] of Object.entries(Interpolation)) {
        for (let channels of [1, 2]) {
            for (let depth of [16, 32]) {
                it(`should convert chunks of any size like one large chunk, ${name}, ${channels} channels, ${depth} bit`, async function () {
                    this.timeout(20000);
                    if (type === Interpolation.SINC_BEST_QUALITY && !helper.isSincBestAvailable())
                        this.skip();
                    for (let fromRate of rates) {
                        let frames = fromRate / 20;
                        let input = createInput(frames, channels, depth, fromRate);
                        let chunks = split(input, input.length / 10);
                        for (let toRate of rates) {
                            let opts = {
                                type: type,
                                channels: channels,
                                fromRate: fromRate,
                                fromDepth: depth,
                                toRate: toRate,
                                toDepth: depth
                            };
                            let whole = await convert(opts, [input]);
                            let outFrames = whole.length / channels / depth * 8;
                            assert(Math.abs(outFrames - toRate / 20) <= 1, `${fromRate} -> ${toRate}: got ${outFrames} frames`);
                            let output = await convert(opts, chunks);
                            if (type === Interpolation.ZERO_ORDER_HOLD && output.length !== whole.length) {
                                // The last frame may be just at the edge of the input, then it depends on the
                                // rounding inside of libsamplerate whether it is still generated
                                let length = Math.min(output.length, whole.length);
                                assert(Math.max(output.length, whole.length) - length === channels * depth / 8);
                                output = output.subarray(0, length);
                                whole = whole.subarray(0, length);
                            }
                            assert(output.equals(whole), `${fromRate} -> ${toRate}: differs from one large chunk`);
                        }
                    }
                });
            }
        }
    }

    for (let type of [Interpolation.SINC_FASTEST, Interpolation.ZERO_ORDER_HOLD, Interpolation.LINEAR]) {
        it(`should convert like a new converter after a reset, type ${type}`, function () {
            let opts = {
                type: type,
                channels: 2,
                fromRate: 16000,
                fromDepth: 16,
                toRate: 48000,
                toDepth: 16
            };
            let input = createInput(1600, 2, 16, 16000);
            // The first chunk is a single frame
            let run = (converter) => Buffer.concat([converter.transform(input.subarray(0, 4)), converter.transform(input.subarray(4)), converter.flush()]);
            let used = helper.getResampler(opts)._samplerate;
            used.transform(input.subarray(400, 1001));
            used.flush();
            used.reset();
            assert(run(used).equals(run(helper.getResampler(opts)._samplerate)));
        });
    }
});
