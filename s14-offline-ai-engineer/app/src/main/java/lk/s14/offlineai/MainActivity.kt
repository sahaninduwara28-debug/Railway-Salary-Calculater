package lk.s14.offlineai

import android.app.Activity
import android.content.Intent
import android.content.res.ColorStateList
import android.database.Cursor
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var statusView: TextView
    private lateinit var documentsView: TextView
    private lateinit var queryInput: EditText
    private lateinit var resultsView: TextView
    private lateinit var importButton: Button
    private lateinit var searchButton: Button

    private val ink = Color.rgb(25, 39, 58)
    private val muted = Color.rgb(91, 107, 126)
    private val blue = Color.rgb(25, 83, 145)
    private val page = Color.rgb(244, 247, 251)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(244, 247, 251)
        window.navigationBarColor = Color.rgb(244, 247, 251)
        window.decorView.systemUiVisibility = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
            android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(28))
            setBackgroundColor(page)
        }
        // Android 15 enforces edge-to-edge for apps targeting API 35.
        // Apply system-bar insets so the heading never sits underneath the status bar.
        root.setOnApplyWindowInsetsListener { view, insets ->
            view.setPadding(
                dp(18),
                dp(18) + insets.systemWindowInsetTop,
                dp(18),
                dp(28) + insets.systemWindowInsetBottom
            )
            insets
        }

        val header = card().apply {
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(20), dp(22), dp(20), dp(20))
        }
        header.addView(label("SRI LANKA RAILWAYS  •  S14", 12, blue, true).apply {
            gravity = Gravity.CENTER
            letterSpacing = 0.08f
        })
        header.addView(gap(8))
        header.addView(label("S14 AI Maintenance Engineer", 23, ink, true).apply {
            gravity = Gravity.CENTER
            maxLines = 2
            textAlignment = TextView.TEXT_ALIGNMENT_CENTER
            breakStrategy = android.text.Layout.BREAK_STRATEGY_SIMPLE
        })
        header.addView(gap(6))
        header.addView(label("Offline maintenance knowledge", 14, muted).apply {
            gravity = Gravity.CENTER
        })
        root.addView(header, fullWidth())

        root.addView(gap(14))
        val statusCard = card().apply {
            setBackground(rounded(Color.rgb(231, 244, 236), 14))
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        statusView = label("●  OFFLINE  •  Local document vault ready", 13,
            Color.rgb(31, 105, 68), true)
        statusCard.addView(statusView)
        root.addView(statusCard, fullWidth())

        root.addView(gap(14))
        val manualsCard = card()
        manualsCard.addView(sectionHeading("Your S14 manuals", "PDF LIBRARY"))
        manualsCard.addView(gap(8))
        documentsView = label("No manuals imported yet.", 14, muted)
        documentsView.setLineSpacing(dp(4).toFloat(), 1f)
        manualsCard.addView(documentsView, fullWidth())
        manualsCard.addView(gap(14))
        importButton = actionButton("＋  Import S14 PDF manuals")
        importButton.setOnClickListener { openPdfPicker() }
        manualsCard.addView(importButton, fullWidth())
        root.addView(manualsCard, fullWidth())

        root.addView(gap(14))
        val searchCard = card()
        searchCard.addView(sectionHeading("Search knowledge", "LOCAL SEARCH"))
        searchCard.addView(gap(6))
        searchCard.addView(label(
            "Find an alarm code, fault number or technical term in your imported manuals.",
            13, muted
        ))
        root.addView(searchCard, fullWidth())

        val searchPanel = card()
        queryInput = EditText(this).apply {
            hint = "Example: 702012 or fuel pressure"
            textSize = 16f
            setTextColor(ink)
            setHintTextColor(Color.rgb(137, 149, 164))
            setSingleLine(true)
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = rounded(Color.WHITE, 12, Color.rgb(204, 215, 228), dp(1))
        }
        searchPanel.addView(queryInput, fullWidth())
        searchPanel.addView(gap(12))
        searchButton = actionButton("Search local knowledge")
        searchButton.setOnClickListener { searchLocalKnowledge() }
        searchPanel.addView(searchButton, fullWidth())
        root.addView(searchPanel, fullWidth())

        root.addView(gap(14))
        val resultsCard = card()
        resultsCard.addView(sectionHeading("Search results", "DOCUMENT REFERENCES"))
        resultsCard.addView(gap(8))
        resultsView = label(
            "Search results will appear here with the document name and page number.",
            14, muted
        )
        resultsView.setLineSpacing(dp(4).toFloat(), 1f)
        resultsCard.addView(resultsView, fullWidth())
        root.addView(resultsCard, fullWidth())

        root.addView(gap(14))
        val privacyCard = card().apply {
            setBackground(rounded(Color.rgb(235, 240, 247), 14))
        }
        privacyCard.addView(label("PRIVATE & OFFLINE", 12, ink, true))
        privacyCard.addView(gap(6))
        privacyCard.addView(label(
            "Imported PDFs and extracted text are encrypted on this phone. " +
                "No Internet permission is requested. OCR can misread small wiring labels; " +
                "always check the original drawing and approved railway procedures.",
            12, muted
        ))
        root.addView(privacyCard, fullWidth())

        val scroll = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            addView(root, android.view.ViewGroup.LayoutParams(
                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.WRAP_CONTENT
            ))
        }
        setContentView(scroll)
        refreshDocuments()
    }

    private fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        background = rounded(Color.WHITE, 16)
        elevation = dp(2).toFloat()
    }

    private fun label(
        value: String,
        sizeSp: Int,
        color: Int,
        bold: Boolean = false
    ): TextView = TextView(this).apply {
        text = value
        textSize = sizeSp.toFloat()
        setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
        includeFontPadding = true
    }

    private fun sectionHeading(title: String, tag: String): LinearLayout =
        LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val heading = label(title, 18, ink, true)
            addView(heading, LinearLayout.LayoutParams(0, dp(30), 1f))
            addView(label(tag, 10, blue, true).apply { gravity = Gravity.CENTER_VERTICAL })
        }

    private fun actionButton(caption: String): Button = Button(this).apply {
        text = caption
        isAllCaps = false
        textSize = 15f
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(Color.WHITE)
        backgroundTintList = ColorStateList.valueOf(blue)
        minHeight = dp(52)
        setPadding(dp(16), dp(10), dp(16), dp(10))
    }

    private fun gap(height: Int): TextView = TextView(this).apply {
        layoutParams = LinearLayout.LayoutParams(1, dp(height))
    }

    private fun fullWidth(): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )

    private fun rounded(
        color: Int,
        radius: Int,
        strokeColor: Int? = null,
        strokeWidth: Int = 0
    ): GradientDrawable = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
        if (strokeColor != null) setStroke(strokeWidth, strokeColor)
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    private fun openPdfPicker() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/pdf"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivityForResult(intent, REQUEST_PDF)
    }

    @Deprecated("Handled for broad Android compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_PDF || resultCode != RESULT_OK || data == null) return

        val selected = mutableListOf<Uri>()
        data.clipData?.let { clip ->
            for (i in 0 until clip.itemCount) selected += clip.getItemAt(i).uri
        }
        if (selected.isEmpty()) data.data?.let { selected += it }
        if (selected.isEmpty()) return

        importButton.isEnabled = false
        statusView.text = "●  IMPORTING  •  ${selected.size} PDF file(s)"
        worker.execute {
            var imported = 0
            val errors = mutableListOf<String>()
            selected.forEach { uri ->
                try {
                    val name = displayName(uri)
                    PdfIngestor(applicationContext).importPdf(uri, name)
                    imported++
                    runOnUiThread {
                        statusView.text = "●  IMPORTING  •  Indexed $imported of ${selected.size}"
                    }
                } catch (error: Exception) {
                    errors += "${displayName(uri)}: ${error.message ?: "Import failed"}"
                }
            }
            runOnUiThread {
                importButton.isEnabled = true
                statusView.text = if (errors.isEmpty()) {
                    "●  READY  •  $imported PDF file(s) encrypted and indexed"
                } else {
                    "●  PARTIAL IMPORT  •  $imported complete; ${errors.size} failed"
                }
                refreshDocuments()
                if (errors.isNotEmpty()) {
                    resultsView.text = errors.joinToString("\n")
                }
            }
        }
    }

    private fun displayName(uri: Uri): String {
        var name = "S14 manual.pdf"
        val cursor: Cursor? = contentResolver.query(uri, null, null, null, null)
        cursor?.use {
            val index = it.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0 && it.moveToFirst()) name = it.getString(index) ?: name
        }
        return name
    }

    private fun refreshDocuments() {
        val docs = runCatching { DocumentVault.documents(this) }.getOrDefault(emptyList())
        documentsView.text = if (docs.isEmpty()) {
            "No manuals imported yet. Import your approved S14 PDF documents below."
        } else {
            "Encrypted local manuals (${docs.size})\n" +
                docs.joinToString("\n") { "•  ${it.name}  ·  ${it.pageCount} pages" }
        }
    }

    private fun searchLocalKnowledge() {
        val query = queryInput.text?.toString().orEmpty().trim()
        if (query.isBlank()) {
            resultsView.text = "Enter an alarm code or technical term to search."
            queryInput.requestFocus()
            return
        }
        searchButton.isEnabled = false
        resultsView.text = "Searching encrypted local indexes..."
        worker.execute {
            val privateHits = runCatching { DocumentVault.search(applicationContext, query) }
                .getOrElse { emptyList() }
            val publicHits = runCatching { PublicReferenceIndex.search(applicationContext, query) }
                .getOrElse { emptyList() }
            val hits = (privateHits + publicHits).take(20)
            runOnUiThread {
                searchButton.isEnabled = true
                resultsView.text = if (hits.isEmpty()) {
                    "No matching page found in the imported manuals."
                } else {
                    hits.joinToString("\n\n────────────────────\n\n") {
                        if (it.pageNumber > 0) {
                            "${it.documentName} — page ${it.pageNumber} [${it.extraction}]\n${it.snippet}"
                        } else {
                            "${it.documentName} [${it.extraction}]\n${it.snippet}\nSource: ${it.sourceUrl ?: "URL not recorded"}"
                        }
                    } + "\n\nOCR text is approximate. Public MTU PowerLine notes are generic unless an S14-specific manual confirms the configuration."
                }
            }
        }
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }

    companion object {
        private const val REQUEST_PDF = 1401
    }
}
