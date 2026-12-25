const { Interpolation } = require('../index.js');
const helper = require('./testHelpers');
const assert = require('assert');

describe('SampleRate alignment tests', function () {

    // Most processors can read from an odd address, but it is undefined behavior.
    // A build with -fsanitize=undefined reports it.
    for (let depth of [16, 32]) {
        it(`should convert ${depth} bit input from any address`, function () {
            let input = Buffer.alloc(1600);
            for (let i = 0; i < input.length; i++)
                input[i] = i * 7;
            let output = [0, 1, 2, 3].map((offset) => {
                let resample = helper.getResampler({
                    type: Interpolation.SINC_FASTEST,
                    channels: 1,
                    fromRate: 8000,
                    fromDepth: depth,
                    toRate: 16000,
                    toDepth: depth
                });
                let memory = Buffer.from(new ArrayBuffer(input.length + offset));
                input.copy(memory, offset);
                resample.write(memory.subarray(offset));
                let data = resample.read();
                resample.destroy();
                return data;
            });
            assert(output[0].length > 0);
            for (let i = 1; i < output.length; i++)
                assert(output[i].equals(output[0]), `differs at offset ${i}`);
        });
    }
});
