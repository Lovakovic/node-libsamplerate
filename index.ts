import { Transform, TransformCallback, TransformOptions } from 'stream';
import pkgPrebuilds from 'pkg-prebuilds';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const bindingOptions = require('./binding-options.js');
const { SampleRateStream } = pkgPrebuilds(__dirname, bindingOptions);

interface SampleRateOptions extends TransformOptions {
    type?: number;
    channels?: number;
    fromRate?: number;
    fromDepth?: number;
    toRate?: number;
    toDepth?: number;
}

declare class TSampleRateStream {
    constructor(opts: SampleRateOptions);
    setRatio(ratio: number): void;
    reset(): void;
    transform(chunk: any): any;
    flush(): any;
    destroy(): void;
}

const defaultOpts: SampleRateOptions = {
    type: 2,
    channels: 2,
    fromRate: 48000,
    fromDepth: 16,
    toRate: 44100,
    toDepth: 16
};

export class SampleRate extends Transform {
    private _samplerate: TSampleRateStream;

    constructor(opts?: SampleRateOptions) {
        opts ||= defaultOpts;
        if (!(opts.fromRate! > 0))
            throw new Error('Invalid source sample rate');
        if (!(opts.toRate! > 0))
            throw new Error('Invalid target sample rate');
        if (!(opts.fromDepth == 16 || opts.fromDepth == 32))
            throw new Error('Invalid source bit depth');
        if (!(opts.toDepth == 16 || opts.toDepth == 32))
            throw new Error('Invalid target bit depth');
        const channels = opts.channels ?? 0;
        // The size of a frame in bytes must fit in a signed 32 bit integer
        if (!Number.isInteger(channels) || channels < 1 || channels > 0x1fffffff)
            throw new Error('Invalid number of channels');
        super(opts);
        this._samplerate = new SampleRateStream(opts);
        // An aborted signal has destroyed the stream before there was a converter to free
        if (this.destroyed)
            this._samplerate.destroy();
    }

    setRatio(ratio: number) {
        this._samplerate.setRatio(ratio);
    }

    _flush(cb: TransformCallback): void {
        let output;
        try {
            output = this._samplerate.flush();
        } catch (err) {
            cb(err as Error);
            return;
        }
        cb(null, output);
    }

    _destroy(err: Error | null, cb: (error?: Error | null) => void): void {
        // Free the converter now, the garbage collector may take long to do it
        this._samplerate?.destroy();
        super._destroy(err, cb);
    }

    _transform(chunk: any, _encoding: BufferEncoding, cb: TransformCallback) {
        let output;
        try {
            output = this._samplerate.transform(chunk);
        } catch (err) {
            cb(err as Error);
            return;
        }
        cb(null, output);
    }
}

export const Interpolation = {
    SINC_BEST_QUALITY: 0,
    SINC_MEDIUM_QUALITY: 1,
    SINC_FASTEST: 2,
    ZERO_ORDER_HOLD: 3,
    LINEAR: 4
};
