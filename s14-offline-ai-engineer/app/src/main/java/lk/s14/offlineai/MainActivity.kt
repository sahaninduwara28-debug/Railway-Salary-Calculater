package lk.s14.offlineai

import android.app.Activity
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.Gravity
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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 28, 24, 24)
        }

        val title = TextView(this).apply {
            text = "S14 AI Maintenance Engineer"
            textSize = 24f
            gravity = Gravity.CENTER
        }

        statusView = TextView(this).apply {
            textSize = 14f
            text = "OFFLINE • Local document vault ready"
            setPadding(0, 18, 0, 12)
        }

        importButton = Button(this).apply {
            text = "Import S14 PDF manuals"
            setOnClickListener { openPdfPicker() }
        }

        documentsView = TextView(this).apply {
            textSize = 14f
            setPadding(0, 12, 0, 12)
        }

        val searchTitle = TextView(this).apply {
            text = "Search imported manuals"
            textSize = 18f
            setPadding(0, 14, 0, 6)
        }

        queryInput = EditText(this).apply {
            hint = "Alarm code or technical term (e.g. 702012)"
            setSingleLine(true)
        }

        val searchButton = Button(this).apply {
            text = "Search local knowledge"
            setOnClickListener { searchLocalKnowledge() }
        }

        resultsView = TextView(this).apply {
            textSize = 14f
            setPadding(0, 12, 0, 12)
            text = "Search results will show document and page references."
        }

        val privacy = TextView(this).apply {
            textSize = 12f
            text = "Privacy: PDFs and extracted page text are encrypted with an Android Keystore key. No Internet permission is requested. OCR of wiring diagrams may misread small labels; always verify against the original drawing and approved railway procedures."
            setPadding(0, 14, 0, 8)
        }

        root.addView(title)
        root.addView(statusView)
        root.addView(importButton)
        root.addView(documentsView)
        root.addView(searchTitle)
        root.addView(queryInput)
        root.addView(searchButton)
        root.addView(resultsView)
        root.addView(privacy)

        val scroll = ScrollView(this).apply { addView(root) }
        setContentView(scroll)
        refreshDocuments()
    }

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
        statusView.text = "Importing ${selected.size} PDF file(s) on this phone..."
        worker.execute {
            var imported = 0
            val errors = mutableListOf<String>()
            selected.forEach { uri ->
                try {
                    val name = displayName(uri)
                    PdfIngestor(applicationContext).importPdf(uri, name)
                    imported++
                    runOnUiThread {
                        statusView.text = "Indexed $imported of ${selected.size} PDF file(s)..."
                    }
                } catch (error: Exception) {
                    errors += "${displayName(uri)}: ${error.message ?: "Import failed"}"
                }
            }
            runOnUiThread {
                importButton.isEnabled = true
                statusView.text = if (errors.isEmpty()) {
                    "Import complete. $imported PDF file(s) encrypted and indexed locally."
                } else {
                    "Imported $imported file(s). Errors: ${errors.joinToString(" | ")}"
                }
                refreshDocuments()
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
            "No manuals imported yet."
        } else {
            "Encrypted local manuals (${docs.size}):\n" +
                docs.joinToString("\n") { "• ${it.name} — ${it.pageCount} pages" }
        }
    }

    private fun searchLocalKnowledge() {
        val query = queryInput.text?.toString().orEmpty().trim()
        if (query.isBlank()) {
            resultsView.text = "Enter an alarm code or technical term."
            return
        }
        resultsView.text = "Searching encrypted local indexes..."
        worker.execute {
            val privateHits = runCatching { DocumentVault.search(applicationContext, query) }
                .getOrElse { emptyList() }
            val publicHits = runCatching { PublicReferenceIndex.search(applicationContext, query) }
                .getOrElse { emptyList() }
            val hits = (privateHits + publicHits).take(20)
            runOnUiThread {
                resultsView.text = if (hits.isEmpty()) {
                    "No matching page found in the imported manuals."
                } else {
                    hits.joinToString("\n\n") {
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
