#include <thread>
#include <memory>
#include <math.h>
#include <samplerate.h>

#include "node-libsamplerate.h"

// The input may start at any address, so it can not be read as an array of T
template <typename T>
static void to_float_array(const void *in, float *out, int len, double full_scale)
{
    for (int i = 0; i < len; i++) {
        T value;
        memcpy(&value, (const char *)in + i * sizeof(T), sizeof(T));
        out[i] = (float)(value / full_scale);
    }
}

void float_to_s24_array(const float *in, int *out, int len)
{
    while (len--) {
        double scaled_value = in[len] * (8.0 * 0x200000);
        if (scaled_value >= (1.0 * 0x7FFFFF)) {
            out[len] = 0x7fffff;
            continue;
        }
        if (scaled_value <= (-8.0 * 0x200000)) {
            out[len] = -1 - 0x7fffff;
            continue;
        }

        out[len] = lrint(scaled_value);
    }
}

// Size of the buffer that a converter allocates. libsamplerate does not tell it,
// the numbers are those of b_len in src_sinc.c for one channel.
static int64_t BufferSize(uint32_t type, uint32_t channels)
{
    int64_t frames = 0;
    if (type == SRC_SINC_BEST_QUALITY)
        frames = 109749;
    if (type == SRC_SINC_MEDIUM_QUALITY)
        frames = 35100;
    if (type == SRC_SINC_FASTEST)
        frames = 14787;
    return frames * channels * sizeof(float);
}

Napi::Object SampleRateStream::Init(Napi::Env env, Napi::Object exports)
{
    Napi::HandleScope scope(env);
    Napi::Function transform = DefineClass(env, "SampleRateStream",
                                           {InstanceMethod("transform", &SampleRateStream::Transform),
                                            InstanceMethod("flush", &SampleRateStream::Flush),
                                            InstanceMethod("setRatio", &SampleRateStream::SetRatio),
                                            InstanceMethod("reset", &SampleRateStream::Reset),
                                            InstanceMethod("destroy", &SampleRateStream::Destroy)});

    exports.Set("SampleRateStream", transform);
    return exports;
}

// src_is_valid_ratio is not used, because it takes NaN, and the sinc converters
// never return with it
static void CheckRatio(Napi::Env env, double ratio)
{
    if (!(ratio >= 1.0 / 256 && ratio <= 256))
        throw Napi::Error::New(env, "SRC ratio outside [1/256, 256] range.");
}

SampleRateStream::SampleRateStream(const Napi::CallbackInfo &info)
    : Napi::ObjectWrap<SampleRateStream>(info)
{
    Napi::Env env = info.Env();
    Napi::Object inProps = info[0].As<Napi::Object>();
    memset(&data, 0, sizeof(data));

    fromDepth = inProps.Get("fromDepth").As<Napi::Number>().Uint32Value();
    toDepth = inProps.Get("toDepth").As<Napi::Number>().Uint32Value();
    uint32_t type = inProps.Get("type").As<Napi::Number>().Uint32Value();
    if (type == SRC_SINC_BEST_QUALITY && src_get_name(type) == nullptr)
        throw Napi::Error::New(info.Env(), "SINC_BEST_QUALITY is not available in libsamplerate");
    uint32_t channels = inProps.Get("channels").As<Napi::Number>().Uint32Value();
    double fromRate = inProps.Get("fromRate").As<Napi::Number>().DoubleValue();
    double toRate = inProps.Get("toRate").As<Napi::Number>().DoubleValue();
    double ratio = toRate / fromRate;
    CheckRatio(env, ratio);
    data.src_ratio = ratio;
    int error;
    src_state = src_new(type, channels, &error);
    if (!src_state) {
        if (type == SRC_SINC_BEST_QUALITY)
            throw Napi::Error::New(info.Env(), "SINC_BEST_QUALITY is not available in libsamplerate");
        throw Napi::Error::New(info.Env(), src_strerror(error));
    }
    this->channels = channels;
    // Let the garbage collector know what it can free with a stream that is not destroyed
    bufferSize = BufferSize(type, channels);
    Napi::MemoryManagement::AdjustExternalMemory(env, bufferSize);
}

SampleRateStream::~SampleRateStream() {
    DeleteState();
}

void SampleRateStream::DeleteState()
{
    if (!src_state)
        return;
    src_state = src_delete(src_state);
    Napi::MemoryManagement::AdjustExternalMemory(Env(), -bufferSize);
}

Napi::Value SampleRateStream::Transform(const Napi::CallbackInfo &info)
{
    Napi::Env env = info.Env();
    void *inputBuffer;
    size_t lengthIn;
    napi_get_buffer_info(env, info[0].As<Napi::Buffer<char>>(), &inputBuffer, &lengthIn);
    return Convert(info, inputBuffer, lengthIn);
}

Napi::Value SampleRateStream::Flush(const Napi::CallbackInfo &info)
{
    // The sinc converters hold back the last frames, because they also need the input behind them
    data.end_of_input = 1;
    return Convert(info, nullptr, 0);
}

Napi::Value SampleRateStream::Convert(const Napi::CallbackInfo &info, void *inputBuffer, size_t lengthIn)
{
    Napi::Env env = info.Env();

    // Frame length 2 for 16bit, 4 for 32bit and 24bit, for each channel
    unsigned int depth = fromDepth == 24 ? 32 : fromDepth;
    const size_t frameLength = channels * (depth / 8);

    // The chunk goes on where the last one ended, which may be inside a frame
    if (!remainder.empty()) {
        const size_t kept = remainder.size();
        remainder.resize(kept + lengthIn);
        std::copy_n((const char *)inputBuffer, lengthIn, remainder.begin() + kept);
        inputBuffer = remainder.data();
        lengthIn = remainder.size();
    }
    const char *end = (const char *)inputBuffer + lengthIn;

    unsigned int inputFrames = (int)floor(lengthIn / (channels * (depth / 8)));
    size_t outputFrames = (size_t)(data.src_ratio * inputFrames) + 1;

    lengthIn /= (depth / 8); // From this point, lengthIn refers to array items
    // src_process may write up to outputFrames frames
    std::unique_ptr<float[]> dataOutFloat(new float[outputFrames * channels]);
    // One frame more at the start, for the last frame of the chunk before
    // and one item more at the end, so that the address behind the input is still in this
    // buffer: src_process gets it when no input is left, and must not find the output there
    std::unique_ptr<float[]> dataInFloat(new float[channels + lengthIn + 1]);
    float *dataIn = dataInFloat.get() + channels;

    if (fromDepth == 16)
        to_float_array<int16_t>(inputBuffer, dataIn, (int)lengthIn, 1.0 * 0x8000);
    if (fromDepth == 24)
        to_float_array<int32_t>(inputBuffer, dataIn, (int)lengthIn, 8.0 * 0x200000);
    if (fromDepth == 32)
        to_float_array<int32_t>(inputBuffer, dataIn, (int)lengthIn, 8.0 * 0x10000000);

    // Keep the bytes of an incomplete frame for the next chunk
    remainder = std::vector<char>((const char *)inputBuffer + inputFrames * frameLength, end);

    // The LINEAR converter reads the frame before its input when it gets a single
    // frame, although it has a copy of it. Before the first frame it takes the same.
    if (inputFrames > 0) {
        if (lastFrame.empty())
            lastFrame.assign(dataIn, dataIn + channels);
        std::copy_n(lastFrame.begin(), channels, dataInFloat.get());
        const float *last = dataIn + (size_t)(inputFrames - 1) * channels;
        lastFrame.assign(last, last + channels);
    }

    data.data_in = dataIn;
    data.input_frames = inputFrames;

    // src_process may leave input over: when the output is full, and the LINEAR
    // converter also the last frame by rounding. Go on until it waits for more.
    size_t framesOut = 0;
    bool full, progress;
    do {
        data.data_out = dataOutFloat.get() + framesOut * channels;
        data.output_frames = outputFrames - framesOut;

        const int error = src_process(src_state, &data);
        if (error)
            throw Napi::Error::New(info.Env(), src_strerror(error));

        data.data_in += data.input_frames_used * channels;
        data.input_frames -= data.input_frames_used;
        framesOut += data.output_frames_gen;

        progress = data.input_frames_used > 0 || data.output_frames_gen > 0;
        full = framesOut == outputFrames;
        if (full) {
            outputFrames *= 2;
            std::unique_ptr<float[]> larger(new float[outputFrames * channels]);
            std::copy_n(dataOutFloat.get(), framesOut * channels, larger.get());
            dataOutFloat = std::move(larger);
        }
    } while (progress && (full || data.input_frames > 0));

    depth = toDepth == 24 ? 32 : toDepth;
    const size_t samplesOut = framesOut * channels;
    Napi::Buffer<char> dataOut = Napi::Buffer<char>::New(env, samplesOut * (depth / 8));

    if (toDepth == 16)
        src_float_to_short_array(dataOutFloat.get(), (short *)dataOut.Data(), samplesOut);
    if (toDepth == 24)
        float_to_s24_array(dataOutFloat.get(), (int *)dataOut.Data(), samplesOut);
    if (toDepth == 32)
        src_float_to_int_array(dataOutFloat.get(), (int *)dataOut.Data(), samplesOut);

    return dataOut;
}

void SampleRateStream::SetRatio(const Napi::CallbackInfo &info)
{
    double ratio = info[0].As<Napi::Number>().DoubleValue();
    CheckRatio(info.Env(), ratio);
    data.src_ratio = ratio;
}

void SampleRateStream::Reset(const Napi::CallbackInfo &info)
{
    remainder.clear();
    lastFrame.clear();
    data.end_of_input = 0;
    int error = src_reset(src_state);
    if (error)
        throw Napi::Error::New(info.Env(), src_strerror(error));
}

void SampleRateStream::Destroy(const Napi::CallbackInfo &info)
{
    // Without a state, src_process returns an error
    DeleteState();
}
