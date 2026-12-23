package lk.s14.offlineai

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.min

/** PDF pages are decrypted only into private cache while this screen is alive. */
class ManualViewerActivity : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private var temporaryPdf: File? = null
    private var renderer: PdfRenderer? = null
    private var currentBitmap: Bitmap? = null
    private var pageIndex = 0
    private var pageCount = 0
    private lateinit var pageLabel: TextView
    private lateinit var imageView: ImageView
    private lateinit var previousButton: Button
    private lateinit var nextButton: Button
    private lateinit var statusLabel: TextView
    private var documentName = "S14 Manual"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        documentName = intent.getStringExtra(EXTRA_NAME) ?: documentName

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(16, 16, 16, 16)
            setBackgroundColor(Color.rgb(244, 247, 251))
        }
        val title = TextView(this).apply {
            text = documentName
            textSize = 18f
            setTextColor(Color.rgb(25, 39, 58))
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        root.addView(title)
        statusLabel = TextView(this).apply {
            text = "Encrypted Manual එක සකස් කරමින්..."
            textSize = 13f
            setTextColor(Color.DKGRAY)
        }
        root.addView(statusLabel)
        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        previousButton = Button(this).apply {
            text = "← පෙර"
            isEnabled = false
            setOnClickListener { showPage(pageIndex - 1) }
        }
        pageLabel = TextView(this).apply {
            text = "Page - / -"
            textSize = 15f
            setTextColor(Color.BLACK)
            gravity = Gravity.CENTER
            setPadding(12, 0, 12, 0)
        }
        nextButton = Button(this).apply {
            text = "ඊළඟ →"
            isEnabled = false
            setOnClickListener { showPage(pageIndex + 1) }
        }
        controls.addView(previousButton, LinearLayout.LayoutParams(0, -2, 1f))
        controls.addView(pageLabel, LinearLayout.LayoutParams(0, -2, 1f))
        controls.addView(nextButton, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(controls)

        imageView = ImageView(this).apply {
            adjustViewBounds = true
            scaleType = ImageView.ScaleType.FIT_CENTER
            setBackgroundColor(Color.WHITE)
        }
        val scroll = ScrollView(this).apply {
            addView(imageView, android.widget.FrameLayout.LayoutParams(-1, -2))
        }
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)

        val documentId = intent.getStringExtra(EXTRA_ID)
        if (documentId.isNullOrBlank()) {
            statusLabel.text = "Manual reference එක නොමැත."
            return
        }
        worker.execute {
            val result = runCatching {
                val file = DocumentVault.decryptPdfToCache(applicationContext, documentId)
                val descriptor = android.os.ParcelFileDescriptor.open(
                    file, android.os.ParcelFileDescriptor.MODE_READ_ONLY
                )
                val pdfRenderer = PdfRenderer(descriptor)
                file to pdfRenderer
            }
            runOnUiThread {
                result.onSuccess { (file, pdfRenderer) ->
                    temporaryPdf = file
                    renderer = pdfRenderer
                    pageCount = pdfRenderer.pageCount
                    if (pageCount <= 0) {
                        statusLabel.text = "PDF පිටු නොමැත."
                    } else {
                        statusLabel.text = "මුල් PDF පිටුවෙන් පෙන්වයි. Diagram labels සඳහා original page එකම බලන්න."
                        val requestedPage = intent.getIntExtra(EXTRA_PAGE, 1).coerceIn(1, pageCount)
                        showPage(requestedPage - 1)
                    }
                }.onFailure {
                    statusLabel.text = "Manual එක විවෘත කළ නොහැක: " + (it.message ?: "unknown error")
                }
            }
        }
    }

    private fun showPage(index: Int) {
        val pdf = renderer ?: return
        if (index !in 0 until pageCount) return
        previousButton.isEnabled = false
        nextButton.isEnabled = false
        statusLabel.text = "පිටුව render කරමින්..."
        worker.execute {
            val result = runCatching {
                val page = pdf.openPage(index)
                try {
                    val maxWidth = 1800
                    val scale = min(2.0f, maxWidth.toFloat() / page.width.toFloat())
                    val width = (page.width * scale).toInt().coerceAtLeast(1)
                    val height = (page.height * scale).toInt().coerceAtLeast(1)
                    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    bitmap
                } finally {
                    page.close()
                }
            }
            runOnUiThread {
                result.onSuccess { bitmap ->
                    val old = currentBitmap
                    currentBitmap = bitmap
                    imageView.setImageBitmap(bitmap)
                    old?.recycle()
                    pageIndex = index
                    pageLabel.text = "Page " + (pageIndex + 1) + " / " + pageCount
                    previousButton.isEnabled = pageIndex > 0
                    nextButton.isEnabled = pageIndex < pageCount - 1
                    statusLabel.text = "Local PDF preview • original manual page " + (pageIndex + 1)
                }.onFailure {
                    statusLabel.text = "පිටුව පෙන්වීමට නොහැක: " + (it.message ?: "unknown error")
                    previousButton.isEnabled = pageIndex > 0
                    nextButton.isEnabled = pageIndex < pageCount - 1
                }
            }
        }
    }

    override fun onDestroy() {
        worker.shutdown()
        currentBitmap?.recycle()
        currentBitmap = null
        runCatching { renderer?.close() }
        renderer = null
        temporaryPdf?.delete()
        temporaryPdf = null
        super.onDestroy()
    }

    companion object {
        const val EXTRA_ID = "s14.document.id"
        const val EXTRA_NAME = "s14.document.name"
        const val EXTRA_PAGE = "s14.document.page"
    }
}
