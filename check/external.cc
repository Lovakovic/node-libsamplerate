// Gives JavaScript the external memory that V8 was told about.
// g++ -shared -fPIC -I<node headers> external.cc -o external.node
#include <node_api.h>
static napi_value Get(napi_env env, napi_callback_info) {
    int64_t n; napi_value v;
    napi_adjust_external_memory(env, 0, &n);
    napi_create_int64(env, n, &v);
    return v;
}
NAPI_MODULE_INIT() { napi_value f; napi_create_function(env, "get", NAPI_AUTO_LENGTH, Get, nullptr, &f); return f; }
