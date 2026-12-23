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
    private lateinit var modelStatusView: TextView
    private lateinit var modelButton: Button
    private lateinit var modelLoadButton: Button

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
        val modelCard = card()
        modelCard.addView(sectionHeading("Offline AI model", "GGUF MODEL"))
        modelCard.addView(gap(8))
        modelStatusView = label("AI model එක තවම import කරලා නැහැ.", 13, muted)
        modelStatusView.setLineSpacing(dp(3).toFloat(), 1f)
        modelCard.addView(modelStatusView, fullWidth())
        modelCard.addView(gap(12))
        modelButton = actionButton("＋  Import GGUF AI model")
        modelButton.setOnClickListener { openModelPicker() }
        modelCard.addView(modelButton, fullWidth())
        modelCard.addView(gap(8))
        modelLoadButton = actionButton("AI model එක Load කරන්න")
        modelLoadButton.setOnClickListener { loadLocalAiModel() }
        modelCard.addView(modelLoadButton, fullWidth())
        modelCard.addView(gap(8))
        modelCard.addView(label(
            "Qwen3-1.7B Q4_K_M වැනි GGUF file එක phone එකට වෙනම download කරලා මෙතැනින් import කරන්න. Model එක GitHub හෝ APK එකට ඇතුළත් කරන්නේ නැහැ.",
            12, muted
        ))
        root.addView(modelCard, fullWidth())

        root.addView(gap(14))
        val searchCard = card()
        searchCard.addView(sectionHeading("S14 දෝෂය විශ්ලේෂණය කරන්න", "MANUAL SEARCH"))
        searchCard.addView(gap(6))
        searchCard.addView(label(
            "දෝෂ ලක්ෂණය හෝ Alarm code එක සිංහලෙන් හෝ English වලින් ලියන්න.",
            13, muted
        ))
        root.addView(searchCard, fullWidth())

        val searchPanel = card()
        queryInput = EditText(this).apply {
            hint = "උදා: Engine එක start වෙන්නේ නැහැ / Alarm code 702012"
            textSize = 16f
            setTextColor(ink)
            setHintTextColor(Color.rgb(137, 149, 164))
            setSingleLine(false)
            minLines = 2
            maxLines = 4
            gravity = Gravity.TOP or Gravity.START
            inputType = android.text.InputType.TYPE_CLASS_TEXT or
                android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE or
                android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            imeOptions = EditorInfo.IME_ACTION_SEARCH or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = rounded(Color.WHITE, 12, Color.rgb(204, 215, 228), dp(1))
        }
        searchPanel.addView(queryInput, fullWidth())
        searchPanel.addView(gap(12))
        searchButton = actionButton("සිංහලෙන් විශ්ලේෂණය කරන්න")
        searchButton.setOnClickListener { searchLocalKnowledge() }
        searchPanel.addView(searchButton, fullWidth())
        root.addView(searchPanel, fullWidth())

        root.addView(gap(14))
        val resultsCard = card()
        resultsCard.addView(sectionHeading("දෝෂ විශ්ලේෂණය", "MANUAL EVIDENCE"))
        resultsCard.addView(gap(8))
        resultsView = label(
            "ඔබගේ ප්‍රශ්නයට අදාළ Manual සාක්ෂි සහ සිංහල පැහැදිලි කිරීම මෙහි පෙන්වයි.",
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
        refreshModelStatus()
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

    private fun openModelPicker() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/octet-stream"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(
                "application/octet-stream", "application/gzip", "application/x-gguf", "*/*"
            ))
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivityForResult(intent, REQUEST_MODEL)
    }

    private fun refreshModelStatus() {
        val model = ModelVault.active(this)
        modelStatusView.text = if (model == null) {
            "AI model එක තවම import කරලා නැහැ. GGUF file එකක් import කරන්න."
        } else {
            "Imported: ${model.name}\n" +
                "ප්‍රමාණය: ${ModelVault.formatSize(model.sizeBytes)}\n" +
                "SHA-256: ${model.sha256}\n" +
                "තත්ත්වය: local GGUF file එක සූදානම්. Load බොත්තම ඔබා AI එක ආරම්භ කරන්න."
        }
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
        if (resultCode != RESULT_OK || data == null) return

        if (requestCode == REQUEST_MODEL) {
            val uri = data.data ?: return
            modelButton.isEnabled = false
            modelStatusView.text = "GGUF model එක phone එකේ private storage එකට copy කරමින්..."
            worker.execute {
                val result = runCatching { ModelVault.importModel(applicationContext, uri) }
                runOnUiThread {
                    modelButton.isEnabled = true
                    result.onSuccess { model ->
                        modelStatusView.text =
                            "Model import සාර්ථකයි: ${model.name}\n" +
                            "ප්‍රමාණය: ${ModelVault.formatSize(model.sizeBytes)}\n" +
                            "SHA-256: ${model.sha256}\n" +
                            "තත්ත්වය: file එක local storage එකේ ඇත. “AI model එක Load කරන්න” ඔබන්න."
                    }.onFailure { error ->
                        modelStatusView.text = "Model import අසාර්ථකයි: ${error.message}"
                    }
                }
            }
            return
        }

        if (requestCode != REQUEST_PDF) return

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

    private fun loadLocalAiModel() {
        val model = ModelVault.active(this)
        if (model == null) {
            modelStatusView.text = "මුලින්ම GGUF model file එක Import කරන්න."
            return
        }
        modelLoadButton.isEnabled = false
        modelStatusView.text = "llama.cpp මගින් model එක load කරමින්... මේ සඳහා මිනිත්තු කිහිපයක් ගත විය හැකියි."
        worker.execute {
            val result = runCatching { LocalLlamaRuntime.load(model.file.absolutePath) }
            runOnUiThread {
                modelLoadButton.isEnabled = true
                result.onSuccess { message ->
                    modelStatusView.text = if (message == "OK") {
                        "● LOCAL AI READY\n${model.name}\n${ModelVault.formatSize(model.sizeBytes)}\n" +
                            "Model එක phone එකේ CPU මත load කර ඇත. Network අවශ්‍ය නැහැ."
                    } else "Model load අසාර්ථකයි: $message"
                }.onFailure { error ->
                    modelStatusView.text = "Model load අසාර්ථකයි: ${error.message}"
                }
            }
        }
    }

    private fun buildAiPrompt(question: String, hits: List<SearchHit>): String {
        val noStartQuery = listOf(
            "start", "starting", "starter", "crank", "no start",
            "පණගන්", "පණ ගන්", "ගැන්වෙ", "ඇරඹ", "ස්ටාර්ට්", "ස්ටාට්"
        ).any { question.lowercase().contains(it) }
        val directStartEvidence = Regex(
            """\\b(?:start(?:er|ing)?|crank(?:ing)?|no start|start failure)\\b""",
            RegexOption.IGNORE_CASE
        )
        val evidence = if (hits.isEmpty()) {
            "අදාළ S14 Manual සාක්ෂි සොයාගත නොහැකි විය."
        } else hits.take(8).joinToString("\\n\\n") {
            val direct = !noStartQuery || directStartEvidence.containsMatchIn(it.snippet)
            val evidenceType = if (direct) "සෘජු ගැළපීම" else "පසුබිම් සඳහන පමණයි; දෝෂයට හේතුවක් ලෙස භාවිතා නොකරන්න"
            "[සාක්ෂි වර්ගය: $evidenceType | ලේඛනය: ${it.documentName} | පිටුව: ${it.pageNumber} | ${it.extraction}]\\n${it.snippet}"
        }
        val system = """
ඔබ ශ්‍රී ලංකා දුම්රිය සේවයේ S14 DEMU සඳහා සහායක නඩත්තු ඉංජිනේරු AI පද්ධතියකි.
පහත ලබාදෙන Manual සාක්ෂි පමණක් භාවිතා කර පැහැදිලි සිංහලෙන් පිළිතුරු දෙන්න. තාක්ෂණික නම් English වලින්ද වරහන් තුළ දෙන්න.
Manual එකේ නොමැති දෝෂ හේතු, connector අංක, fuse/relay ස්ථාන, wire colour, voltage අගයන් හෝ repair steps කිසිවිටෙක අනුමාන නොකරන්න. 'පසුබිම් සඳහන පමණයි' ලෙස සලකුණු කළ පිටුවක් දෝෂයේ හේතුවක්, repair step එකක් හෝ physical location එකක් තහවුරු කිරීමට භාවිතා නොකරන්න. no-start ප්‍රශ්නයකට සෘජු start/starter/crank සාක්ෂි නැත්නම්, ඒ බව පැහැදිලිව කියන්න.
සාක්ෂි ප්‍රමාණවත් නැත්නම් "Manual සාක්ෂි ප්‍රමාණවත් නැහැ" යනුවෙන් පැහැදිලි කර අවශ්‍ය තොරතුරු විමසන්න.
පිළිතුර මේ ශීර්ෂ යටතේ සකස් කරන්න:
1. දෝෂය සරලව තේරුම් කිරීම
2. Manual එකෙන් තහවුරු වන පද්ධතිය/කොටස
3. හැකි හේතු (සාක්ෂි ඇති ඒවා පමණි)
4. පරීක්ෂා කළ යුතු ස්ථානය (නිශ්චිත පිහිටීම සාක්ෂි නැත්නම් එය කියන්න)
5. ආරක්ෂිතව ඊළඟට කළ යුතු දේ
6. අදාළ Manual නම සහ පිටු අංක
7. විශ්වාස මට්ටම සහ තහවුරු නොවූ කරුණු
Braking, traction, high voltage, engine control සහ safety interlock පද්ධතිවල bypass/live-work උපදෙස් නොදෙන්න. අනුමත Railway/OEM procedure, isolation සහ LOTO අනිවාර්ය බව මතක් කරන්න.
""".trimIndent()
        val user = "දෝෂය / ප්‍රශ්නය: $question\n\nManual සාක්ෂි:\n$evidence"
        return "<|im_start|>system\n$system<|im_end|>\n" +
            "<|im_start|>user\n$user<|im_end|>\n<|im_start|>assistant\n"
    }

    private fun searchLocalKnowledge() {
        val query = queryInput.text?.toString().orEmpty().trim()
        if (query.isBlank()) {
            resultsView.text = "දෝෂ ලක්ෂණයක් හෝ Alarm code එකක් ඇතුළත් කරන්න."
            queryInput.requestFocus()
            return
        }
        searchButton.isEnabled = false
        resultsView.text = "Manual පිටු සොයමින් සිංහල විශ්ලේෂණය සකස් කරමින්..."
        worker.execute {
            val privateHits = runCatching {
                DocumentVault.search(applicationContext, query, limit = 12)
            }.getOrElse { emptyList() }
            val report = if (LocalLlamaRuntime.isLoaded()) {
                runCatching { LocalLlamaRuntime.generate(buildAiPrompt(query, privateHits), 320) }
                    .getOrElse { "AI generation දෝෂයක්: ${it.message}\n\n" +
                        SinhalaDiagnosisFormatter.format(query, privateHits) }
            } else {
                SinhalaDiagnosisFormatter.format(query, privateHits)
            }
            runOnUiThread {
                searchButton.isEnabled = true
                resultsView.text = if (LocalLlamaRuntime.isLoaded()) {
                    "LOCAL AI පිළිතුර (Manual සාක්ෂි සමඟ)\n\n$report"
                } else report
            }
        }
    }

    override fun onDestroy() {
        worker.shutdown()
        runCatching { LocalLlamaRuntime.shutdown() }
        super.onDestroy()
    }

    companion object {
        private const val REQUEST_PDF = 1401
        private const val REQUEST_MODEL = 1402
    }
}
