package lk.s14.offlineai

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.os.Bundle
import android.view.Gravity
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import java.util.concurrent.Executors
import kotlin.math.min
import kotlin.math.sqrt

/** PDF pages are decrypted only into private cache while this screen is alive. */
class ManualViewerActivity : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private var temporaryPdf: File? = null
    private var renderer: PdfRenderer? = null
    private var pdfDescriptor: android.os.ParcelFileDescriptor? = null
    @Volatile private var closing = false
    private var currentBitmap: Bitmap? = null
    private var pageIndex = 0
    private var pageCount = 0
    private var documentId: String = ""
    private lateinit var pageLabel: TextView
    private lateinit var pageView: ZoomablePdfView
    private lateinit var previousButton: Button
    private lateinit var nextButton: Button
    private lateinit var markButton: Button
    private lateinit var highlightButton: Button
    private lateinit var statusLabel: TextView
    private var documentName = "S14 Manual"
    private var username = ""
    private var isSupervisor = false
    private var needsReauthentication = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Block ordinary screenshots and screen recording while confidential manuals are visible.
        window.setFlags(
            android.view.WindowManager.LayoutParams.FLAG_SECURE,
            android.view.WindowManager.LayoutParams.FLAG_SECURE
        )
        documentName = intent.getStringExtra(EXTRA_NAME) ?: documentName
        documentId = intent.getStringExtra(EXTRA_ID).orEmpty()
        username = intent.getStringExtra(EXTRA_USERNAME).orEmpty()
        isSupervisor = intent.getBooleanExtra(EXTRA_SUPERVISOR, false)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(12, 12, 12, 12)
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

        val navigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        previousButton = Button(this).apply {
            text = "← පෙර"
            isEnabled = false
            setOnClickListener { showPage(pageIndex - 1) }
        }
        pageLabel = TextView(this).apply {
            text = "PDF විවෘත කරමින්..."
            textSize = 14f
            setTextColor(Color.BLACK)
            gravity = Gravity.CENTER
            setPadding(6, 0, 6, 0)
        }
        nextButton = Button(this).apply {
            text = "ඊළඟ →"
            isEnabled = false
            setOnClickListener { showPage(pageIndex + 1) }
        }
        navigation.addView(previousButton, LinearLayout.LayoutParams(0, -2, 1f))
        navigation.addView(pageLabel, LinearLayout.LayoutParams(0, -2, 1.2f))
        navigation.addView(nextButton, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(navigation)

        val annotationControls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        val resetButton = Button(this).apply {
            text = "Zoom Reset"
            setOnClickListener { pageView.resetZoom() }
        }
        markButton = Button(this).apply {
            text = "✍️ සලකුණු"
            setOnClickListener {
                pageView.setAnnotationMode(!pageView.isAnnotationMode, highlight = false)
                updateAnnotationButtons()
            }
        }
        highlightButton = Button(this).apply {
            text = "🟨 Highlight"
            setOnClickListener {
                pageView.setAnnotationMode(!pageView.isHighlightMode, highlight = true)
                updateAnnotationButtons()
            }
        }
        val clearButton = Button(this).apply {
            text = "මකන්න"
            setOnClickListener {
                pageView.clearAnnotations()
                statusLabel.text = "මෙම පිටුවේ සලකුණු මකා දමන ලදී."
            }
        }
        annotationControls.addView(resetButton, LinearLayout.LayoutParams(0, -2, 1f))
        annotationControls.addView(markButton, LinearLayout.LayoutParams(0, -2, 1f))
        annotationControls.addView(highlightButton, LinearLayout.LayoutParams(0, -2, 1f))
        annotationControls.addView(clearButton, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(annotationControls)

        pageView = ZoomablePdfView(this)
        pageView.setBackgroundColor(Color.WHITE)
        pageView.onAnnotationsChanged = { strokes ->
            val id = documentId
            val page = pageIndex
            worker.execute {
                val saved = runCatching {
                    PdfAnnotationStore.save(applicationContext, id, page, strokes)
                }
                runOnUiThread {
                    statusLabel.text = if (saved.isSuccess) {
                        "සලකුණු encrypted local storage එකේ සුරැකුණා. Original PDF එක වෙනස් කරන්නේ නැහැ."
                    } else {
                        "සලකුණු save කළ නොහැක: " + (saved.exceptionOrNull()?.message ?: "unknown error")
                    }
                }
            }
        }
        root.addView(pageView, LinearLayout.LayoutParams(-1, 0, 1f))
        root.addView(TextView(this).apply {
            text = "Pinch = Zoom  •  ඇඟිල්ලෙන් ඇදීම = Pan  •  සලකුණු/Highlight දේශීයව encrypted ලෙස සුරකී"
            textSize = 11f
            setTextColor(Color.DKGRAY)
            gravity = Gravity.CENTER
            setPadding(0, 6, 0, 0)
        })
        setContentView(root)

        if (documentId.isBlank()) {
            statusLabel.text = "Manual reference එක නොමැත."
            pageLabel.text = "Page - / -"
            return
        }
        worker.execute {
            val result = runCatching {
                val file = DocumentVault.decryptPdfToCache(applicationContext, documentId)
                val descriptor = android.os.ParcelFileDescriptor.open(
                    file, android.os.ParcelFileDescriptor.MODE_READ_ONLY
                )
                try {
                    Triple(file, descriptor, PdfRenderer(descriptor))
                } catch (error: Exception) {
                    descriptor.close()
                    file.delete()
                    throw error
                }
            }
            runOnUiThread {
                if (closing || isFinishing || isDestroyed) {
                    result.getOrNull()?.let { (file, descriptor, pdfRenderer) ->
                        runCatching { pdfRenderer.close() }
                        runCatching { descriptor.close() }
                        file.delete()
                    }
                    return@runOnUiThread
                }
                result.onSuccess { (file, descriptor, pdfRenderer) ->
                    temporaryPdf = file
                    pdfDescriptor = descriptor
                    renderer = pdfRenderer
                    pageCount = pdfRenderer.pageCount
                    if (pageCount <= 0) {
                        statusLabel.text = "PDF පිටු නොමැත."
                        pageLabel.text = "Page 0 / 0"
                    } else {
                        statusLabel.text = "PDF විවෘතයි. Diagram labels තහවුරු කිරීමට මුල් drawing එකත් පරීක්ෂා කරන්න."
                        val requestedPage = intent.getIntExtra(EXTRA_PAGE, 1).coerceIn(1, pageCount)
                        showPage(requestedPage - 1)
                    }
                }.onFailure {
                    statusLabel.text = "Manual එක විවෘත කළ නොහැක: " + (it.message ?: "unknown error")
                    pageLabel.text = "PDF error"
                }
            }
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        needsReauthentication = true
    }

    override fun onResume() {
        super.onResume()
        if (needsReauthentication && !isFinishing && !closing) {
            needsReauthentication = false
            showViewerReauthentication()
        }
    }

    private fun showViewerReauthentication() {
        val pin = android.widget.EditText(this).apply {
            hint = "ඔබගේ S14 PIN එක"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER or
                android.text.InputType.TYPE_NUMBER_VARIATION_PASSWORD
            setSingleLine(true)
        }
        android.app.AlertDialog.Builder(this)
            .setTitle("Manual Viewer Locked")
            .setMessage("Manual පිටුව නැවත බැලීමට ඔබගේ account PIN එක තහවුරු කරන්න.")
            .setView(pin)
            .setCancelable(false)
            .setPositiveButton("Unlock") { _, _ ->
                val authenticated = runCatching {
                    UserAccountStore.authenticate(
                        applicationContext,
                        username,
                        pin.text.toString().toCharArray()
                    )
                }.getOrNull()
                if (authenticated != null && authenticated.isSupervisor == isSupervisor) {
                    statusLabel.text = "PIN තහවුරු කළා. Manual Viewer සූදානම්."
                } else {
                    statusLabel.text = "PIN වැරදියි."
                    showViewerReauthentication()
                }
            }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .show()
    }

    private fun updateAnnotationButtons() {
        markButton.text = if (pageView.isAnnotationMode) "✍️ සලකුණු ON" else "✍️ සලකුණු"
        highlightButton.text = if (pageView.isHighlightMode) "🟨 Highlight ON" else "🟨 Highlight"
    }

    private fun showPage(index: Int) {
        val pdf = renderer ?: return
        if (index !in 0 until pageCount) return
        previousButton.isEnabled = false
        nextButton.isEnabled = false
        pageLabel.text = "Page " + (index + 1) + " / " + pageCount
        statusLabel.text = "PDF පිටුව " + (index + 1) + " render කරමින්..."
        worker.execute {
            val result = runCatching {
                val page = pdf.openPage(index)
                try {
                    val sourceWidth = page.width.coerceAtLeast(1)
                    val sourceHeight = page.height.coerceAtLeast(1)
                    val edgeScale = MAX_RENDER_EDGE.toFloat() / maxOf(sourceWidth, sourceHeight)
                    val pixelScale = sqrt(
                        MAX_RENDER_PIXELS.toDouble() /
                            (sourceWidth.toDouble() * sourceHeight.toDouble())
                    ).toFloat()
                    val scale = minOf(2.2f, edgeScale, pixelScale)
                    val width = (sourceWidth * scale).toInt().coerceAtLeast(1)
                    val height = (sourceHeight * scale).toInt().coerceAtLeast(1)
                    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                    bitmap.eraseColor(Color.WHITE)
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    bitmap
                } finally {
                    page.close()
                }
            }
            val savedAnnotations = if (result.isSuccess) {
                runCatching { PdfAnnotationStore.load(applicationContext, documentId, index) }
                    .getOrDefault(emptyList())
            } else emptyList()
            runOnUiThread {
                if (closing || isFinishing || isDestroyed) {
                    result.getOrNull()?.let { if (!it.isRecycled) it.recycle() }
                    return@runOnUiThread
                }
                result.onSuccess { bitmap ->
                    val old = currentBitmap
                    currentBitmap = bitmap
                    pageView.setPage(bitmap, savedAnnotations)
                    old?.recycle()
                    pageIndex = index
                    pageLabel.text = "Page " + (pageIndex + 1) + " / " + pageCount
                    previousButton.isEnabled = pageIndex > 0
                    nextButton.isEnabled = pageIndex < pageCount - 1
                    updateAnnotationButtons()
                    statusLabel.text = "පිටුව සූදානම්. Zoom / Mark / Highlight භාවිතා කළ හැක."
                }.onFailure {
                    statusLabel.text = "පිටුව පෙන්වීමට නොහැක: " + (it.message ?: "unknown error")
                    previousButton.isEnabled = pageIndex > 0
                    nextButton.isEnabled = pageIndex < pageCount - 1
                    pageLabel.text = "Page " + (pageIndex + 1) + " / " + pageCount
                }
            }
        }
    }

    override fun onDestroy() {
        closing = true
        currentBitmap?.let { if (!it.isRecycled) it.recycle() }
        currentBitmap = null
        // The renderer is used on this single worker thread. Queue cleanup behind
        // any active page render so its descriptor is not closed mid-render.
        runCatching {
            worker.execute {
                runCatching { renderer?.close() }
                renderer = null
                runCatching { pdfDescriptor?.close() }
                pdfDescriptor = null
                temporaryPdf?.delete()
                temporaryPdf = null
            }
        }
        worker.shutdown()
        super.onDestroy()
    }

    companion object {
        private const val MAX_RENDER_EDGE = 2200
        private const val MAX_RENDER_PIXELS = 2_200_000
        const val EXTRA_ID = "s14.document.id"
        const val EXTRA_NAME = "s14.document.name"
        const val EXTRA_PAGE = "s14.document.page"
        const val EXTRA_USERNAME = "s14.document.username"
        const val EXTRA_SUPERVISOR = "s14.document.supervisor"
    }
}

private data class PdfStroke(val color: Int, val points: List<Pair<Float, Float>>)

/** Pinch zoom, panning and finger-drawn local annotations for a rendered PDF page. */
private class ZoomablePdfView(context: Context) : View(context) {
    private var bitmap: Bitmap? = null
    private val fitMatrix = Matrix()
    private val drawMatrix = Matrix()
    private var zoom = 1f
    private var lastX = 0f
    private var lastY = 0f
    private var activeColor = Color.RED
    private var drawingPoints = mutableListOf<Pair<Float, Float>>()
    private val strokes = mutableListOf<PdfStroke>()
    var isAnnotationMode = false
        private set
    var isHighlightMode = false
        private set
    var onAnnotationsChanged: ((List<PdfStroke>) -> Unit)? = null

    private val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val scaleDetector = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScale(detector: ScaleGestureDetector): Boolean {
            val next = (zoom * detector.scaleFactor).coerceIn(1f, 6f)
            val factor = next / zoom
            drawMatrix.postScale(factor, factor, detector.focusX, detector.focusY)
            zoom = next
            invalidate()
            return true
        }
    })

    fun setPage(pageBitmap: Bitmap, saved: List<PdfStroke>) {
        bitmap = pageBitmap
        strokes.clear()
        strokes.addAll(saved)
        isAnnotationMode = false
        isHighlightMode = false
        zoom = 1f
        updateFitMatrix()
        invalidate()
    }

    fun resetZoom() {
        zoom = 1f
        updateFitMatrix()
        invalidate()
    }

    fun setAnnotationMode(enabled: Boolean, highlight: Boolean) {
        isAnnotationMode = enabled && !highlight
        isHighlightMode = enabled && highlight
        activeColor = if (isHighlightMode) Color.argb(120, 255, 215, 0) else Color.RED
        parent?.requestDisallowInterceptTouchEvent(isAnnotationMode || isHighlightMode)
        invalidate()
    }

    fun clearAnnotations() {
        strokes.clear()
        drawingPoints.clear()
        invalidate()
        onAnnotationsChanged?.invoke(strokes.toList())
    }

    private fun updateFitMatrix() {
        val image = bitmap ?: return
        if (width <= 0 || height <= 0) return
        val source = RectF(0f, 0f, image.width.toFloat(), image.height.toFloat())
        val destination = RectF(0f, 0f, width.toFloat(), height.toFloat())
        fitMatrix.setRectToRect(source, destination, Matrix.ScaleToFit.CENTER)
        drawMatrix.set(fitMatrix)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        updateFitMatrix()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawColor(Color.WHITE)
        val image = bitmap ?: return
        if (width > 0 && height > 0 && drawMatrix.isIdentity) updateFitMatrix()
        canvas.drawBitmap(image, drawMatrix, bitmapPaint)

        canvas.save()
        canvas.concat(drawMatrix)
        strokes.forEach { drawStroke(canvas, image, it) }
        if (drawingPoints.isNotEmpty()) {
            drawStroke(canvas, image, PdfStroke(activeColor, drawingPoints))
        }
        canvas.restore()
    }

    private fun drawStroke(canvas: Canvas, image: Bitmap, stroke: PdfStroke) {
        if (stroke.points.isEmpty()) return
        strokePaint.color = stroke.color
        strokePaint.strokeWidth = if (stroke.color == Color.RED) 8f else 28f
        val path = Path()
        stroke.points.forEachIndexed { index, point ->
            val x = point.first * image.width
            val y = point.second * image.height
            if (index == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        if (stroke.points.size == 1) {
            canvas.drawCircle(
                stroke.points[0].first * image.width,
                stroke.points[0].second * image.height,
                10f,
                Paint(Paint.ANTI_ALIAS_FLAG).apply { color = stroke.color; style = Paint.Style.FILL }
            )
        } else canvas.drawPath(path, strokePaint)
    }

    private fun imagePoint(x: Float, y: Float): Pair<Float, Float>? {
        val image = bitmap ?: return null
        val inverse = Matrix()
        if (!drawMatrix.invert(inverse)) return null
        val point = floatArrayOf(x, y)
        inverse.mapPoints(point)
        val nx = (point[0] / image.width).coerceIn(0f, 1f)
        val ny = (point[1] / image.height).coerceIn(0f, 1f)
        return nx to ny
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (isAnnotationMode || isHighlightMode) {
            parent?.requestDisallowInterceptTouchEvent(true)
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    drawingPoints = mutableListOf()
                    imagePoint(event.x, event.y)?.let { drawingPoints.add(it) }
                    invalidate()
                    return true
                }
                MotionEvent.ACTION_MOVE -> {
                    imagePoint(event.x, event.y)?.let { drawingPoints.add(it) }
                    invalidate()
                    return true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    imagePoint(event.x, event.y)?.let { drawingPoints.add(it) }
                    if (drawingPoints.isNotEmpty()) {
                        strokes.add(PdfStroke(activeColor, drawingPoints.toList()))
                        onAnnotationsChanged?.invoke(strokes.toList())
                    }
                    drawingPoints.clear()
                    parent?.requestDisallowInterceptTouchEvent(false)
                    invalidate()
                    performClick()
                    return true
                }
            }
            return true
        }

        scaleDetector.onTouchEvent(event)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                lastX = event.x
                lastY = event.y
                parent?.requestDisallowInterceptTouchEvent(zoom > 1f)
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (event.pointerCount == 1 && zoom > 1f && !scaleDetector.isInProgress) {
                    val dx = event.x - lastX
                    val dy = event.y - lastY
                    drawMatrix.postTranslate(dx, dy)
                }
                lastX = event.x
                lastY = event.y
                invalidate()
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                parent?.requestDisallowInterceptTouchEvent(false)
                performClick()
                return true
            }
        }
        return true
    }

    override fun performClick(): Boolean {
        super.performClick()
        return true
    }
}

/** AES-GCM protected annotations; the original imported PDF is never modified. */
private object PdfAnnotationStore {
    private const val KEY_ALIAS = "s14_pdf_annotations_v1"
    private const val IV_BYTES = 12

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    private fun file(context: Context, documentId: String, page: Int): File {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(documentId.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val directory = File(context.filesDir, "s14-annotations").apply { mkdirs() }
        return File(directory, digest + "_page_" + page + ".enc")
    }

    fun load(context: Context, documentId: String, page: Int): List<PdfStroke> {
        val target = file(context, documentId, page)
        if (!target.isFile) return emptyList()
        val encrypted = target.readBytes()
        val plain = try {
            require(encrypted.size > IV_BYTES + 16) { "Annotation file is incomplete." }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                key(),
                GCMParameterSpec(128, encrypted.copyOfRange(0, IV_BYTES))
            )
            cipher.doFinal(encrypted, IV_BYTES, encrypted.size - IV_BYTES)
        } finally {
            encrypted.fill(0)
        }
        return try {
            val array = JSONArray(String(plain, Charsets.UTF_8))
            (0 until array.length()).mapNotNull { index ->
                runCatching {
                    val item = array.getJSONObject(index)
                    val points = item.getJSONArray("points")
                    val values = (0 until points.length()).map { pointIndex ->
                        val point = points.getJSONObject(pointIndex)
                        point.getDouble("x").toFloat() to point.getDouble("y").toFloat()
                    }
                    PdfStroke(item.getInt("color"), values)
                }.getOrNull()
            }
        } finally {
            plain.fill(0)
        }
    }

    fun save(context: Context, documentId: String, page: Int, strokes: List<PdfStroke>) {
        require(documentId.isNotBlank()) { "Manual reference is missing." }
        val array = JSONArray()
        strokes.forEach { stroke ->
            val points = JSONArray()
            stroke.points.forEach { point ->
                points.put(JSONObject().put("x", point.first).put("y", point.second))
            }
            array.put(JSONObject().put("color", stroke.color).put("points", points))
        }
        val plain = array.toString().toByteArray(Charsets.UTF_8)
        val encrypted = try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key())
            cipher.iv + cipher.doFinal(plain)
        } finally {
            plain.fill(0)
        }
        val destination = file(context, documentId, page)
        val temporary = File(destination.parentFile, destination.name + ".tmp")
        val backup = File(destination.parentFile, destination.name + ".backup")
        try {
            FileOutputStream(temporary).use { it.write(encrypted) }
            backup.delete()
            if (destination.exists()) {
                check(destination.renameTo(backup)) { "Existing annotation could not be backed up." }
            }
            if (!temporary.renameTo(destination)) {
                if (backup.exists()) backup.renameTo(destination)
                throw IllegalStateException("Annotation save failed.")
            }
            backup.delete()
        } finally {
            encrypted.fill(0)
            temporary.delete()
        }
    }

    fun deleteForDocument(context: Context, documentId: String): Boolean {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(documentId.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val directory = File(context.filesDir, "s14-annotations")
        val files = directory.listFiles()
            ?.filter { it.name.startsWith(digest + "_page_") }
            .orEmpty()
        files.forEach { file ->
            check(file.delete()) { "Saved page annotation could not be removed." }
        }
        return files.isNotEmpty()
    }
}

object PdfAnnotationCleanup {
    fun deleteDocument(context: Context, documentId: String): Boolean =
        PdfAnnotationStore.deleteForDocument(context, documentId)
}
