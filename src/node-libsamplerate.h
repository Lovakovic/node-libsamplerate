#include <napi.h>
#include <samplerate.h>
#include <vector>

class SampleRateStream : public Napi::ObjectWrap<SampleRateStream> {
    public:
        static Napi::Object Init(Napi::Env env, Napi::Object exports);
        static void Destructor(Napi::Env env, void* nativeObject, void* finalize_hint);
        SampleRateStream(const Napi::CallbackInfo& info);
        ~SampleRateStream();

    private:
        Napi::Value Transform(const Napi::CallbackInfo& info);
        Napi::Value Flush(const Napi::CallbackInfo& info);
        Napi::Value Convert(const Napi::CallbackInfo& info, void *inputBuffer, size_t lengthIn);
        void SetRatio(const Napi::CallbackInfo& info);
        void Reset(const Napi::CallbackInfo& info);
        void Destroy(const Napi::CallbackInfo& info);
        void DeleteState();

    uint32_t channels;
    uint32_t fromDepth;
    uint32_t toDepth;
    SRC_STATE *src_state;
    int64_t bufferSize;
    SRC_DATA data;
    std::vector<char> remainder;
    std::vector<float> lastFrame;
};
