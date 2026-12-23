package lk.s14.offlineai

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

/**
 * Stores a user-selected GGUF model in app-private storage.
 * Model weights are public model assets, not confidential railway manuals.
 * No model is bundled in source control, APK assets, or CI.
 */
object ModelVault {
    data class ModelInfo(
        val name: String,
        val sizeBytes: Long,
        val sha256: String,
        val file: File
    )

    private const val PREFS = "s14_model_vault"
    private const val KEY_NAME = "active_model_name"
    private const val KEY_SHA = "active_model_sha256"
    private const val MIN_MODEL_BYTES = 100L * 1024L * 1024L
    private const val MAX_MODEL_BYTES = 6L * 1024L * 1024L * 1024L

    fun active(context: Context): ModelInfo? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val name = prefs.getString(KEY_NAME, null) ?: return null
        val sha = prefs.getString(KEY_SHA, null) ?: return null
        if (!name.matches(Regex("[A-Za-z0-9._-]{1,120}\\.gguf"))) return null
        if (!sha.matches(Regex("[a-fA-F0-9]{64}"))) return null
        val file = File(File(context.filesDir, "s14-models"), name)
        if (!file.isFile || file.length() <= MIN_MODEL_BYTES) return null
        return ModelInfo(name, file.length(), sha, file)
    }

    fun importModel(context: Context, uri: Uri): ModelInfo {
        val resolver = context.contentResolver
        val displayName = resolver.query(uri, null, null, null, null)?.use { cursor ->
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0 && cursor.moveToFirst()) cursor.getString(index) else null
        } ?: "s14-model.gguf"

        require(displayName.endsWith(".gguf", ignoreCase = true)) {
            "කරුණාකර .gguf model file එකක් තෝරන්න."
        }

        val dir = File(context.filesDir, "s14-models").apply { mkdirs() }
        val safeName = displayName.take(100).replace(Regex("[^A-Za-z0-9._-]"), "_")
        val temp = File.createTempFile("s14-model-", ".importing", dir)
        val digest = MessageDigest.getInstance("SHA-256")
        var total = 0L

        try {
            val input = resolver.openInputStream(uri)
                ?: throw IllegalStateException("Model file එක කියවන්න බැහැ.")
            input.use { source ->
                FileOutputStream(temp).use { output ->
                    val buffer = ByteArray(1024 * 1024)
                    var count: Int
                    var first = ByteArray(4)
                    var firstCount = 0
                    while (source.read(buffer).also { count = it } >= 0) {
                        if (count == 0) continue
                        if (firstCount < 4) {
                            val copy = minOf(4 - firstCount, count)
                            System.arraycopy(buffer, 0, first, firstCount, copy)
                            firstCount += copy
                        }
                        total += count
                        require(total <= MAX_MODEL_BYTES) {
                            "GGUF model file එක ඉතා විශාලයි. උපරිම import size එක 6GB."
                        }
                        digest.update(buffer, 0, count)
                        output.write(buffer, 0, count)
                    }
                    require(firstCount == 4 &&
                        first.contentEquals(byteArrayOf(0x47, 0x47, 0x55, 0x46))) {
                        "මෙය නිවැරදි GGUF file එකක් නොවේ."
                    }
                }
            }
            require(total > MIN_MODEL_BYTES) {
                "Model file එක අසාමාන්‍ය ලෙස කුඩායි. සම්පූර්ණ GGUF file එක තෝරන්න."
            }
            val sha = digest.digest().joinToString("") { "%02x".format(it) }
            val storedName = safeName.removeSuffix(".gguf").take(70) + "_" + sha.take(12) + ".gguf"
            val destination = File(dir, storedName)
            if (destination.exists()) {
                temp.delete()
            } else {
                check(temp.renameTo(destination)) { "Model file එක save කිරීමට නොහැකි වුණා." }
            }

            val saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString(KEY_NAME, storedName)
                .putString(KEY_SHA, sha)
                .commit()
            check(saved) { "Model metadata එක සුරැකීමට නොහැකි වුණා." }

            return ModelInfo(storedName, destination.length(), sha, destination)
        } catch (error: Exception) {
            temp.delete()
            throw error
        }
    }

    fun formatSize(bytes: Long): String {
        val gib = bytes / (1024.0 * 1024.0 * 1024.0)
        return if (gib >= 1.0) "%.2f GB".format(gib)
        else "%.0f MB".format(bytes / (1024.0 * 1024.0))
    }
}
