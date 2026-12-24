package lk.s14.offlineai

import android.content.Context
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.googlecode.tesseract.android.TessBaseAPI
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Import and index PDFs entirely on this Android device.
 * Text-based PDFs use PDFBox. Scanned pages use bundled Latin OCR and, when
 * the user has imported sin.traineddata, optional on-device Sinhala Tesseract OCR.
 */
class PdfIngestor(private val context: Context) {

    fun importPdf(uri: Uri, displayName: String): VaultDocument {
        val temporaryPdf = File.createTempFile("s14-import-", ".pdf", context.cacheDir)
        try {
            copyUriToFile(uri, temporaryPdf)
            return importLocalPdf(temporaryPdf, displayName)
        } finally {
            temporaryPdf.delete()
        }
    }

    /** Imports a decrypted server file into the existing encrypted local vault. */
    fun importPdf(sourceFile: File, displayName: String): VaultDocument {
        require(sourceFile.isFile && sourceFile.length() in 8..MAX_PDF_BYTES) {
            "Decrypted PDF file is missing or exceeds the local import limit."
        }
        val temporaryPdf = File.createTempFile("s14-cloud-import-", ".pdf", context.cacheDir)
        try {
            sourceFile.inputStream().use { input ->
                FileOutputStream(temporaryPdf).use { output ->
                    val buffer = ByteArray(128 * 1024)
                    var total = 0L
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= MAX_PDF_BYTES) { "PDF exceeds the local import size limit." }
                        output.write(buffer, 0, count)
                    }
                    buffer.fill(0)
                }
            }
            return importLocalPdf(temporaryPdf, displayName)
        } finally {
            temporaryPdf.delete()
        }
    }

    private fun importLocalPdf(temporaryPdf: File, displayName: String): VaultDocument {
        require(isPdf(temporaryPdf)) { "Selected file is not a valid PDF." }
        PDFBoxResourceLoader.init(context.applicationContext)
        val indexedPages = mutableListOf<IndexedPage>()

        PDDocument.load(temporaryPdf).use { document ->
            require(document.numberOfPages > 0) { "The PDF has no pages." }
            require(document.numberOfPages <= MAX_PDF_PAGES) {
                "මෙම PDF එකේ පිටු ${document.numberOfPages}ක් ඇත. උපරිමය $MAX_PDF_PAGES පිටුයි."
            }

            val ocrNeeded = mutableListOf<Int>()
            for (pageNumber in 1..document.numberOfPages) {
                val stripper = PDFTextStripper().apply {
                    startPage = pageNumber
                    endPage = pageNumber
                }
                val extracted = stripper.getText(document).trim()
                if (extracted.length >= MIN_NATIVE_TEXT_CHARS) {
                    indexedPages += IndexedPage(pageNumber, extracted, "PDF text")
                } else {
                    ocrNeeded += pageNumber
                    indexedPages += IndexedPage(pageNumber, extracted, "OCR pending")
                }
            }

            if (ocrNeeded.isNotEmpty()) {
                runOnDeviceOcr(temporaryPdf, ocrNeeded, indexedPages)
            }
        }

        return DocumentVault.save(
            context,
            temporaryPdf,
            displayName,
            indexedPages.sortedBy { it.pageNumber }
        )
    }

    private fun runOnDeviceOcr(
        pdf: File,
        pageNumbers: List<Int>,
        indexedPages: MutableList<IndexedPage>
    ) {
        val descriptor = ParcelFileDescriptor.open(pdf, ParcelFileDescriptor.MODE_READ_ONLY)
        try {
            val renderer = PdfRenderer(descriptor)
            try {
                val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                try {
                    // A single Tesseract instance is reused sequentially for this import.
                    val sinhalaRecognizer = runCatching {
                        SinhalaOcrModelVault.openRecognizer(context)
                    }.getOrNull()
                    try {
                        pageNumbers.forEach { pageNumber ->
                            val page = renderer.openPage(pageNumber - 1)
                            try {
                                // Render one page at a time under a fixed memory budget.
                                val sourceWidth = page.width.coerceAtLeast(1)
                                val sourceHeight = page.height.coerceAtLeast(1)
                                val edgeScale = MAX_RENDER_EDGE.toFloat() / maxOf(sourceWidth, sourceHeight)
                                val pixelScale = sqrt(
                                    MAX_RENDER_PIXELS.toDouble() /
                                        (sourceWidth.toDouble() * sourceHeight.toDouble())
                                ).toFloat()
                                val scale = min(RENDER_SCALE, min(edgeScale, pixelScale))
                                val width = (sourceWidth * scale).roundToInt().coerceAtLeast(1)
                                val height = (sourceHeight * scale).roundToInt().coerceAtLeast(1)
                                val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                                bitmap.eraseColor(android.graphics.Color.WHITE)
                                try {
                                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                                    val image = InputImage.fromBitmap(bitmap, 0)
                                    val result = Tasks.await(
                                        recognizer.process(image),
                                        OCR_TIMEOUT_SECONDS,
                                        TimeUnit.SECONDS
                                    )
                                    val latinText = result.text.trim()
                                    val sinhalaText = runCatching {
                                        sinhalaRecognizer?.let { api ->
                                            api.setImage(bitmap)
                                            api.getUTF8Text().orEmpty().trim()
                                        }.orEmpty()
                                    }.getOrDefault("")
                                    val combinedText = listOf(latinText, sinhalaText)
                                        .filter { it.isNotBlank() }
                                        .distinct()
                                        .joinToString("\n")
                                    val extractionLabel = when {
                                        latinText.isNotBlank() && sinhalaText.isNotBlank() -> "On-device Latin + Sinhala OCR"
                                        sinhalaText.isNotBlank() -> "On-device Sinhala OCR"
                                        latinText.isNotBlank() -> "On-device Latin OCR"
                                        SinhalaOcrModelVault.isAvailable(context) -> "OCR: no text detected (check original page)"
                                        else -> "Latin OCR: no text detected; Sinhala model not imported"
                                    }
                                    val position = indexedPages.indexOfFirst { it.pageNumber == pageNumber }
                                    if (position >= 0) {
                                        indexedPages[position] = IndexedPage(
                                            pageNumber = pageNumber,
                                            text = combinedText,
                                            extraction = extractionLabel
                                        )
                                    }
                                } finally {
                                    bitmap.recycle()
                                }
                            } finally {
                                page.close()
                            }
                        }
                    } finally {
                        runCatching { sinhalaRecognizer?.recycle() }
                    }
                } finally {
                    recognizer.close()
                }
            } finally {
                renderer.close()
            }
        } finally {
            descriptor.close()
        }
    }

    private fun copyUriToFile(uri: Uri, destination: File) {
        val input = context.contentResolver.openInputStream(uri)
            ?: error("Cannot open the selected PDF.")
        input.use { source ->
            FileOutputStream(destination).use { output ->
                val buffer = ByteArray(128 * 1024)
                var totalBytes = 0L
                while (true) {
                    val count = source.read(buffer)
                    if (count < 0) break
                    if (count == 0) continue
                    totalBytes += count
                    require(totalBytes <= MAX_PDF_BYTES) {
                        "PDF file එක විශාලයි. උපරිම import size එක ${MAX_PDF_BYTES / (1024 * 1024)}MB."
                    }
                    output.write(buffer, 0, count)
                }
            }
        }
    }

    private fun isPdf(file: File): Boolean {
        File(file.absolutePath).inputStream().use { input ->
            val header = ByteArray(5)
            return input.read(header) == 5 &&
                String(header, Charsets.US_ASCII) == "%PDF-"
        }
    }

    companion object {
        private const val MIN_NATIVE_TEXT_CHARS = 60
        private const val RENDER_SCALE = 2.4f
        private const val MAX_RENDER_EDGE = 1800
        private const val MAX_RENDER_PIXELS = 1_500_000
        private const val MAX_PDF_BYTES = 350L * 1024L * 1024L
        private const val MAX_PDF_PAGES = 500
        private const val OCR_TIMEOUT_SECONDS = 90L
    }
}
