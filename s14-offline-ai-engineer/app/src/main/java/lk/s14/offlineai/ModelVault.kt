package lk.s14.offlineai

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.io.FileInputStream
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

    fun active(context: Context): ModelInfo? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val name = prefs.getString(KEY_NAME, null) ?: return null
        val sha = prefs.getString(KEY_SHA, null) ?: return null
        val file = File(File(context.filesDir, "s14-models"), name)
        if (!file.isFile || file.length() < 4L) return null
        return ModelInfo(name, file.length(), sha, file)
    }

    fun import(context: Context, uri: Uri): ModelInfo {
        val resolver = context.contentResolver
        val displayName = resolver.query(uri, null, null, null, null)?.use { cursor ->
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0 && cursor.moveToFirst()) cursor.getString(index) else null
        } ?: "s14-model.gguf"

        require(displayName.endsWith(".gguf", ignoreCase = true)) {
            "කරුණාකර .gguf model file එකක් තෝරන්න."
        }

        val dir = File(context.filesDir, "s14-models").apply { mkdirs() }
        val safeName = displayName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        val temp = File(dir, "$safeName.importing")
        val destination = File(dir, safeName)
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
                        digest.update(buffer, 0, count)
                        output.write(buffer, 0, count)
                    }
                    require(firstCount == 4 &&
                        first.contentEquals(byteArrayOf(0x47, 0x47, 0x55, 0x46))) {
                        "මෙය නිවැරදි GGUF file එකක් නොවේ."
                    }
                }
            }
            require(total > 100L * 1024L * 1024L) {
                "Model file එක අසාමාන්‍ය ලෙස කුඩායි. සම්පූර්ණ GGUF file එක තෝරන්න."
            }
            if (destination.exists()) destination.delete()
            check(temp.renameTo(destination)) { "Model file එක save කිරීමට නොහැකි වුණා." }

            val sha = digest.digest().joinToString("") { "%02x".format(it) }
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString(KEY_NAME, safeName)
                .putString(KEY_SHA, sha)
                .apply()

            return ModelInfo(safeName, total, sha, destination)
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
