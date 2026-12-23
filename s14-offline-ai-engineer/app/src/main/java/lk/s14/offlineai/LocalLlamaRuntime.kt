package lk.s14.offlineai

/**
 * CPU-first llama.cpp bridge. All model inference runs on-device.
 * Calls must be made from the app's background executor, never the UI thread.
 */
object LocalLlamaRuntime {
    @Volatile private var initialized = false
    @Volatile private var loaded = false

    init {
        System.loadLibrary("s14llama")
    }

    private external fun nativeInit(): Boolean
    private external fun nativeLoad(path: String): String
    private external fun nativeGenerate(prompt: String, maxTokens: Int): String
    private external fun nativeUnload()
    private external fun nativeShutdown()

    @Synchronized
    fun load(path: String): String {
        if (!initialized) {
            check(nativeInit()) { "llama.cpp backend initialize failed." }
            initialized = true
        }
        val result = nativeLoad(path)
        loaded = result == "OK"
        return result
    }

    fun isLoaded(): Boolean = loaded

    @Synchronized
    fun generate(prompt: String, maxTokens: Int = 320): String {
        check(loaded) { "AI model එක load කරලා නැහැ." }
        return nativeGenerate(prompt, maxTokens)
    }

    @Synchronized
    fun unload() {
        if (initialized) nativeUnload()
        loaded = false
    }

    @Synchronized
    fun shutdown() {
        if (initialized) nativeShutdown()
        initialized = false
        loaded = false
    }
}
