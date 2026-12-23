package lk.s14.offlineai

import android.app.ActivityManager
import android.content.Context
import java.io.File

/**
 * CPU-first llama.cpp bridge with a memory-aware context/thread profile.
 * Model loading and inference must run on the app's background executor.
 */
object LocalLlamaRuntime {
    @Volatile private var initialized = false
    @Volatile private var loaded = false

    init {
        System.loadLibrary("s14llama")
    }

    private external fun nativeInit(): Boolean
    private external fun nativeLoad(path: String, contextTokens: Int, threads: Int): String
    private external fun nativeGenerate(prompt: String, maxTokens: Int): String
    private external fun nativeUnload()
    private external fun nativeShutdown()

    @Synchronized
    fun load(context: Context, path: String): String {
        val file = File(path)
        check(file.isFile && file.length() > 100L * 1024L * 1024L) {
            "GGUF model file එක හමු වුණේ නැහැ හෝ අසම්පූර්ණයි."
        }

        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val memory = ActivityManager.MemoryInfo()
        activityManager.getMemoryInfo(memory)
        val availableMb = (memory.availMem / (1024L * 1024L)).toInt()
        val modelMb = (file.length() / (1024L * 1024L)).toInt()

        if (availableMb < 1100 || memory.lowMemory) {
            return "LOW_MEMORY: දැන් free RAM ${availableMb}MB පමණයි. වෙනත් apps වසා phone එකේ free RAM වැඩි කර නැවත උත්සාහ කරන්න."
        }
        if (availableMb < modelMb + 250) {
            return "LOW_MEMORY: GGUF file එක ${modelMb}MB පමණයි; දැනට free RAM ${availableMb}MB. කුඩා Q4 GGUF model එකක් හෝ වැඩි free RAM අවශ්‍යයි."
        }

        val contextTokens = when {
            availableMb < 1600 -> 512
            availableMb < 2200 -> 1024
            availableMb < 3200 -> 2048
            else -> 4096
        }
        val cpuCount = Runtime.getRuntime().availableProcessors().coerceAtLeast(2)
        val threads = (cpuCount / 2).coerceIn(2, 4)

        if (!initialized) {
            check(nativeInit()) { "llama.cpp backend initialize failed." }
            initialized = true
        }
        val nativeResult = nativeLoad(path, contextTokens, threads)
        loaded = nativeResult == "OK"
        return if (loaded) {
            "OK|ctx=$contextTokens|threads=$threads|availableRAM=${availableMb}MB"
        } else nativeResult
    }

    fun isLoaded(): Boolean = loaded

    @Synchronized
    fun generate(prompt: String, maxTokens: Int = 256): String {
        check(loaded) { "AI model එක load කරලා නැහැ." }
        return nativeGenerate(prompt, maxTokens.coerceIn(32, 320))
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
