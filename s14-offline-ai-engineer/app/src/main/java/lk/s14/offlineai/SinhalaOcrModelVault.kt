package lk.s14.offlineai

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import com.googlecode.tesseract.android.TessBaseAPI
import java.io.File
import java.io.FileOutputStream

/**
 * Optional Sinhala OCR model kept only in app-private storage.
 * The traineddata binary is deliberately not stored in Git or bundled in the APK.
 */
object SinhalaOcrModelVault {
    private const val MODEL_NAME = "sin.traineddata"
    private const val MIN_MODEL_BYTES = 500L * 1024L

    fun modelFile(context: Context): File =
        File(File(context.filesDir, "tesseract"), "tessdata/$MODEL_NAME")

    fun isAvailable(context: Context): Boolean {
        val file = modelFile(context)
        return file.isFile && file.length() >= MIN_MODEL_BYTES
    }

    fun importModel(context: Context, uri: Uri): Long {
        val resolver = context.contentResolver
        val name = resolver.query(uri, null, null, null, null)?.use { cursor ->
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0 && cursor.moveToFirst()) cursor.getString(index) else null
        } ?: "sin.traineddata"

        require(name.endsWith(".traineddata", ignoreCase = true)) {
            "Sinhala OCR සඳහා .traineddata file එකක් තෝරන්න."
        }

        val directory = File(context.filesDir, "tesseract/tessdata").apply { mkdirs() }
        val temporary = File(directory, "$MODEL_NAME.importing")
        val destination = File(directory, MODEL_NAME)
        var total = 0L
        try {
            val input = resolver.openInputStream(uri)
                ?: throw IllegalStateException("තෝරාගත් language model file එක කියවිය නොහැක.")
            input.use { source ->
                FileOutputStream(temporary).use { output ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        val count = source.read(buffer)
                        if (count < 0) break
                        if (count == 0) continue
                        total += count
                        require(total <= 80L * 1024L * 1024L) {
                            "OCR model file එක අසාමාන්‍ය ලෙස විශාලයි."
                        }
                        output.write(buffer, 0, count)
                    }
                }
            }
            require(total >= MIN_MODEL_BYTES) {
                "Sinhala traineddata file එක අසම්පූර්ණයි හෝ ඉතා කුඩායි."
            }
            if (destination.exists()) destination.delete()
            check(temporary.renameTo(destination)) { "Sinhala OCR model එක save කිරීමට නොහැකි වුණා." }
            return total
        } catch (error: Exception) {
            temporary.delete()
            throw error
        }
    }

    fun openRecognizer(context: Context): TessBaseAPI? {
        if (!isAvailable(context)) return null
        val recognizer = TessBaseAPI()
        val dataPath = File(context.filesDir, "tesseract").absolutePath
        if (!recognizer.init(dataPath, "sin")) {
            recognizer.recycle()
            throw IllegalStateException(
                "Sinhala OCR model එක Tesseract මගින් load කළ නොහැක. නිල sin.traineddata file එක නැවත import කරන්න."
            )
        }
        recognizer.setPageSegMode(TessBaseAPI.PageSegMode.PSM_AUTO)
        return recognizer
    }
}
