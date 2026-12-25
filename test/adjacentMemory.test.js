const { Interpolation } = require('../index.js');
const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// glibc keeps a header between two blocks of memory, other allocators do not. There, the
// output may start right behind the input. Runs with a new[] that always does this.
describe('SampleRate adjacent memory tests', function () {

    let dir, library;

    before(function () {
        this.timeout(20000);
        if (process.platform !== 'linux')
            this.skip(); // no LD_PRELOAD
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'libsamplerate-'));
        library = path.join(dir, 'adjacentMemory.so');
        let result = spawnSync(process.env.CXX || 'c++', ['-std=c++17', '-shared', '-fPIC', '-o', library, `${__dirname}/adjacentMemory.cc`]);
        if (result.status !== 0)
            this.skip(); // no compiler, the addon is a prebuilt one
    });

    after(function () {
        if (dir)
            fs.rmSync(dir, { recursive: true });
    });

    const actions = {
        'the end of the stream': 'resample.end();',
        'an empty chunk': 'resample.write(Buffer.alloc(0));',
        'a chunk of one byte': 'resample.write(Buffer.alloc(1));'
    };

    for (let [name, action] of Object.entries(actions)) {
        for (let channels of [1, 2, 4]) {
            it(`should convert ${name} with the output right behind the input, ${channels} channels`, function () {
                this.timeout(10000);
                let script = `
                    const { SampleRate } = require('./index.js');
                    for (let type of [${Interpolation.SINC_MEDIUM_QUALITY}, ${Interpolation.LINEAR}]) {
                        let resample = new SampleRate({ type, channels: ${channels}, fromRate: 8000, fromDepth: 16, toRate: 16000, toDepth: 16 });
                        resample.resume();
                        resample.write(Buffer.alloc(3200));
                        ${action}
                    }`;
                let result = spawnSync(process.execPath, ['-e', script],
                    { cwd: `${__dirname}/..`, encoding: 'utf8', env: { ...process.env, LD_PRELOAD: library } });
                // An error event without a listener ends the process
                assert.strictEqual(result.status, 0, result.stderr);
            });
        }
    }
});
