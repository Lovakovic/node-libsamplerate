const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');
const { spawnSync } = require('child_process');

function getOptions(type, fromRate, toRate) {
    return {
        type: type,
        channels: 1,
        fromRate: fromRate,
        fromDepth: 16,
        toRate: toRate,
        toDepth: 16,
        highWaterMark: 1 << 24
    };
}

// Writes the frames from start to end of a ramp, returns the samples
function convertRamp(resample, start, end, chunkFrames) {
    let output = [];
    for (let i = start; i < end; i += chunkFrames) {
        let chunk = Buffer.alloc(Math.min(chunkFrames, end - i) * 2);
        for (let j = 0; j < chunk.length / 2; j++)
            chunk.writeInt16LE(i + j, j * 2);
        resample.write(chunk);
        let data = resample.read() || Buffer.alloc(0);
        for (let j = 0; j < data.length; j += 2)
            output.push(data.readInt16LE(j));
    }
    return output;
}

describe('SampleRate leftover input tests', function () {

    for (let type of [Interpolation.LINEAR, Interpolation.ZERO_ORDER_HOLD]) {
        for (let [fromRate, toRate] of [[16000, 24000], [32000, 24000], [44100, 48000]]) {
            it(`should convert all input of odd sized chunks, type ${type}, ${fromRate} -> ${toRate}`, function () {
                let frames = 30000;
                let resample = helper.getResampler(getOptions(type, fromRate, toRate));
                let whole = convertRamp(resample, 0, frames, frames);
                resample.destroy();
                for (let chunkFrames of [2, 3, 5, 7, 101, 959]) {
                    resample = helper.getResampler(getOptions(type, fromRate, toRate));
                    let output = convertRamp(resample, 0, frames, chunkFrames);
                    resample.destroy();
                    let different = whole.findIndex((sample, i) => sample !== output[i]);
                    assert.strictEqual(different, -1, `chunks of ${chunkFrames} frames: sample ${different} differs from the whole`);
                    assert.strictEqual(output.length, whole.length);
                }
            });
        }
    }

    for (let type of [Interpolation.SINC_FASTEST, Interpolation.LINEAR, Interpolation.ZERO_ORDER_HOLD]) {
        it(`should convert all input when the ratio gets smaller, type ${type}`, function () {
            let resample = helper.getResampler(getOptions(type, 8000, 48000));
            let output = convertRamp(resample, 0, 1600, 160);
            resample.setRatio(0.5);
            let change = output.length;
            output = output.concat(convertRamp(resample, 1600, 8000, 160));
            resample.destroy();
            // The ramp rises by 1 for each input frame, and an output frame is 2 input frames at most
            for (let i = change; i < output.length; i++)
                assert(Math.abs(output[i] - output[i - 1]) <= 3, `jump from ${output[i - 1]} to ${output[i]}`);
            assert(output[output.length - 1] > 7900, `stops at ${output[output.length - 1]}`);
        });
    }

    it('should not write to the standard output', function () {
        this.timeout(10000);
        let script = `
            const { SampleRate } = require('./index.js');
            const resample = new SampleRate(${JSON.stringify(getOptions(Interpolation.LINEAR, 8000, 48000))});
            resample.write(Buffer.alloc(320));
            resample.setRatio(0.5);
            resample.write(Buffer.alloc(320));`;
        let result = spawnSync(process.execPath, ['-e', script], { cwd: `${__dirname}/..`, encoding: 'utf8' });
        assert.strictEqual(result.status, 0, result.stderr);
        assert.strictEqual(result.stdout, '');
    });
});
