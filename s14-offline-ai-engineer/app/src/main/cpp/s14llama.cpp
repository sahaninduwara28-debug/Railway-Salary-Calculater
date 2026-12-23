#include <jni.h>
#include <android/log.h>
#include <algorithm>
#include <string>
#include <vector>
#include "llama.h"

#define S14_LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "S14-LLM", __VA_ARGS__)

static llama_model * g_model = nullptr;
static llama_context * g_context = nullptr;
static bool g_backend_ready = false;

static std::string from_jstring(JNIEnv *env, jstring value) {
    if (!value) return {};
    const char *chars = env->GetStringUTFChars(value, nullptr);
    if (!chars) return {};
    std::string result(chars);
    env->ReleaseStringUTFChars(value, chars);
    return result;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_lk_s14_offlineai_LocalLlamaRuntime_nativeInit(JNIEnv *, jobject) {
    if (!g_backend_ready) {
        llama_backend_init();
        g_backend_ready = true;
    }
    return JNI_TRUE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_lk_s14_offlineai_LocalLlamaRuntime_nativeLoad(
        JNIEnv *env, jobject, jstring jpath, jint requested_context, jint requested_threads) {
    const std::string path = from_jstring(env, jpath);
    if (path.empty()) return env->NewStringUTF("Model path is empty.");
    if (g_context) { llama_free(g_context); g_context = nullptr; }
    if (g_model) { llama_model_free(g_model); g_model = nullptr; }

    llama_model_params model_params = llama_model_default_params();
    model_params.n_gpu_layers = 0; // portable CPU-first Android path
    g_model = llama_model_load_from_file(path.c_str(), model_params);
    if (!g_model) return env->NewStringUTF("GGUF model load failed. Check model compatibility and free RAM.");

    llama_context_params context_params = llama_context_default_params();
    const int trained = llama_model_n_ctx_train(g_model);
    const int safe_context = std::min(4096, std::max(512, static_cast<int>(requested_context)));
    context_params.n_ctx = static_cast<uint32_t>(std::min(safe_context, std::max(512, trained)));
    context_params.n_batch = 128;
    context_params.n_ubatch = 64;
    const int safe_threads = std::min(4, std::max(2, static_cast<int>(requested_threads)));
    context_params.n_threads = safe_threads;
    context_params.n_threads_batch = safe_threads;
    g_context = llama_init_from_model(g_model, context_params);
    if (!g_context) {
        llama_model_free(g_model);
        g_model = nullptr;
        return env->NewStringUTF("Model loaded but context allocation failed. Try a smaller model or close other apps.");
    }
    return env->NewStringUTF("OK");
}

extern "C" JNIEXPORT jstring JNICALL
Java_lk_s14_offlineai_LocalLlamaRuntime_nativeGenerate(
        JNIEnv *env, jobject, jstring jprompt, jint max_tokens) {
    if (!g_model || !g_context) return env->NewStringUTF("AI model එක load කරලා නැහැ.");
    const std::string prompt = from_jstring(env, jprompt);
    if (prompt.empty()) return env->NewStringUTF("ප්‍රශ්නය හිස්ව ඇත.");

    const llama_vocab *vocab = llama_model_get_vocab(g_model);
    std::vector<llama_token> tokens(std::max<size_t>(prompt.size() + 16, 256));
    int32_t token_count = llama_tokenize(
        vocab, prompt.c_str(), static_cast<int32_t>(prompt.size()),
        tokens.data(), static_cast<int32_t>(tokens.size()), true, false);
    if (token_count < 0) {
        tokens.resize(static_cast<size_t>(-token_count) + 16);
        token_count = llama_tokenize(
            vocab, prompt.c_str(), static_cast<int32_t>(prompt.size()),
            tokens.data(), static_cast<int32_t>(tokens.size()), true, false);
    }
    if (token_count <= 0) return env->NewStringUTF("Prompt tokenization failed.");
    tokens.resize(static_cast<size_t>(token_count));

    const uint32_t context_size = llama_n_ctx(g_context);
    if (static_cast<uint32_t>(token_count + 32) >= context_size) {
        return env->NewStringUTF("ප්‍රශ්නය සහ Manual සාක්ෂි model context එකට වැඩියි. කෙටි ප්‍රශ්නයක් හෝ Manual සාක්ෂි අඩු query එකක් භාවිතා කරන්න.");
    }
    llama_memory_clear(llama_get_memory(g_context), true);
    for (int offset = 0; offset < token_count; offset += 128) {
        const int count = std::min(128, token_count - offset);
        llama_batch prompt_batch = llama_batch_get_one(tokens.data() + offset, count);
        if (llama_decode(g_context, prompt_batch) != 0) {
            return env->NewStringUTF("Prompt decode failed. Context may be too large.");
        }
    }

    llama_sampler_chain_params sampler_params = llama_sampler_chain_default_params();
    llama_sampler *sampler = llama_sampler_chain_init(sampler_params);
    llama_sampler_chain_add(sampler, llama_sampler_init_top_k(40));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(0.90f, 1));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    std::string output;
    const int remaining = static_cast<int>(context_size) - token_count - 16;
    const int limit = std::max(1, std::min(std::min(static_cast<int>(max_tokens), 320), remaining));
    for (int i = 0; i < limit; ++i) {
        const llama_token token = llama_sampler_sample(sampler, g_context, -1);
        if (llama_vocab_is_eog(vocab, token)) break;

        char piece[1024];
        const int piece_size = llama_token_to_piece(vocab, token, piece, sizeof(piece), 0, true);
        if (piece_size > 0) output.append(piece, static_cast<size_t>(piece_size));

        llama_sampler_accept(sampler, token);
        llama_batch next = llama_batch_get_one(const_cast<llama_token *>(&token), 1);
        if (llama_decode(g_context, next) != 0) break;
    }
    llama_sampler_free(sampler);
    return env->NewStringUTF(output.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_lk_s14_offlineai_LocalLlamaRuntime_nativeUnload(JNIEnv *, jobject) {
    if (g_context) { llama_free(g_context); g_context = nullptr; }
    if (g_model) { llama_model_free(g_model); g_model = nullptr; }
}

extern "C" JNIEXPORT void JNICALL
Java_lk_s14_offlineai_LocalLlamaRuntime_nativeShutdown(JNIEnv *, jobject) {
    if (g_context) { llama_free(g_context); g_context = nullptr; }
    if (g_model) { llama_model_free(g_model); g_model = nullptr; }
    if (g_backend_ready) { llama_backend_free(); g_backend_ready = false; }
}
