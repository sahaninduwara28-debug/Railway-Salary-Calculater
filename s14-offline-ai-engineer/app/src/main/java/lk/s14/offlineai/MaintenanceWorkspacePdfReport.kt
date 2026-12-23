package lk.s14.offlineai

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import java.io.File
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import kotlin.math.min

/** Builds an on-device PDF report from encrypted local maintenance records and photo evidence. */
object MaintenanceWorkspacePdfReport {
    private const val PAGE_WIDTH = 595
    private const val PAGE_HEIGHT = 842
    private const val LEFT = 42f
    private const val RIGHT = 553f
    private const val BOTTOM = 785f

    fun write(context: Context, uri: Uri, generatedBy: String) {
        val checklists = MaintenanceWorkspaceStore.allChecklists(context).take(200)
        val handovers = MaintenanceWorkspaceStore.allHandovers(context).take(200)
        val allPhotos = MaintenanceWorkspaceStore.allPhotos(context)
        val photos = allPhotos.take(25)
        val parts = MaintenanceWorkspaceStore.allParts(context).take(300)
        val approvals = MaintenanceWorkspaceStore.allApprovals(context).take(300)
        val training = MaintenanceWorkspaceStore.allTrainingAttempts(context).take(500)
        val maintenance = MaintenanceStore.all(context).take(300)

        val pdf = PdfDocument()
        var currentPage: PdfDocument.Page? = null
        var canvas: Canvas? = null
        var pageNumber = 0
        var y = 0f
        val bodyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 10f
            color = android.graphics.Color.rgb(34, 48, 66)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
        }
        val boldPaint = Paint(bodyPaint).apply {
            textSize = 11f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val smallPaint = Paint(bodyPaint).apply { textSize = 8f }
        val titlePaint = Paint(boldPaint).apply {
            textSize = 19f
            color = android.graphics.Color.rgb(25, 83, 145)
        }

        fun startPage() {
            pageNumber++
            val info = PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, pageNumber).create()
            currentPage = pdf.startPage(info)
            canvas = currentPage!!.canvas
            val c = canvas!!
            c.drawText("S14 MAINTENANCE REPORT", LEFT, 36f, titlePaint)
            c.drawText(
                LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")),
                LEFT,
                54f,
                smallPaint
            )
            c.drawText("Prepared by: " + generatedBy.take(50), LEFT, 68f, smallPaint)
            c.drawLine(LEFT, 78f, RIGHT, 78f, bodyPaint)
            y = 98f
        }

        fun finishPage() {
            val page = currentPage ?: return
            canvas?.drawLine(LEFT, 812f, RIGHT, 812f, smallPaint)
            canvas?.drawText("LOCAL REPORT • VERIFY AGAINST APPROVED S14/OEM PROCEDURES", LEFT, 828f, smallPaint)
            canvas?.drawText("Page $pageNumber", 500f, 828f, smallPaint)
            pdf.finishPage(page)
            currentPage = null
            canvas = null
        }

        fun ensure(height: Float) {
            if (currentPage == null) startPage()
            if (y + height > BOTTOM) {
                finishPage()
                startPage()
            }
        }

        fun drawWrapped(value: String, indent: Float = 0f, bold: Boolean = false) {
            val paint = if (bold) boldPaint else bodyPaint
            val maxWidth = RIGHT - LEFT - indent
            val paragraphs = value.replace("\r", "").split("\n")
            paragraphs.forEach { paragraph ->
                if (paragraph.isBlank()) {
                    ensure(8f)
                    y += 7f
                } else {
                    val words = paragraph.split(Regex("\\s+"))
                    var line = ""
                    words.forEach { word ->
                        val candidate = if (line.isEmpty()) word else "$line $word"
                        if (line.isNotEmpty() && paint.measureText(candidate) > maxWidth) {
                            ensure(15f)
                            canvas!!.drawText(line, LEFT + indent, y, paint)
                            y += 14f
                            line = word
                        } else {
                            line = candidate
                        }
                    }
                    if (line.isNotEmpty()) {
                        ensure(15f)
                        canvas!!.drawText(line, LEFT + indent, y, paint)
                        y += 14f
                    }
                }
            }
        }

        fun section(title: String) {
            ensure(26f)
            y += 7f
            drawWrapped(title, bold = true)
            canvas!!.drawLine(LEFT, y - 5f, RIGHT, y - 5f, smallPaint)
            y += 3f
        }

        fun bullet(value: String) = drawWrapped("• $value", indent = 8f)

        try {
            startPage()
            section("REPORT SUMMARY")
            bullet("Daily checklists: ${checklists.size}")
            bullet("Shift handovers: ${handovers.size}")
            bullet("Maintenance history records: ${maintenance.size}")
            bullet("Photo evidence records: ${allPhotos.size}; image previews in this PDF: ${photos.size}")
            bullet("Spare parts entries: ${parts.size}")
            bullet("Supervisor approval records: ${approvals.size}")
            bullet("Training attempts: ${training.size}; correct answers: ${training.count { it.correct }}")
            drawWrapped(
                "Scope: this report summarizes user-entered local records. " +
                    "It is not an OEM maintenance certificate, an approval of technical work, " +
                    "or a replacement for current Sri Lanka Railways procedures."
            )

            section("DAILY INSPECTION RECORDS")
            if (checklists.isEmpty()) drawWrapped("No checklist records.")
            checklists.forEach { record ->
                drawWrapped(
                    "${record.date} • Power Car ${record.powerCar} • Technician: ${record.technician}",
                    bold = true
                )
                record.items.forEach { item -> bullet("${item.label}: ${item.status}") }
                if (record.notes.isNotBlank()) drawWrapped("Notes: ${record.notes}", indent = 8f)
                y += 5f
            }

            section("SHIFT HANDOVER")
            if (handovers.isEmpty()) drawWrapped("No shift handover records.")
            handovers.forEach { record ->
                drawWrapped(
                    "${record.date} • Car ${record.powerCar} • ${record.fromShift} → ${record.toShift}",
                    bold = true
                )
                bullet("Handed by: ${record.handedBy}; received by: ${record.receivedBy}")
                if (record.completedWork.isNotBlank()) bullet("Completed: ${record.completedWork}")
                if (record.pendingWork.isNotBlank()) bullet("Pending: ${record.pendingWork}")
                if (record.activeFaults.isNotBlank()) bullet("Active faults: ${record.activeFaults}")
                if (record.safetyNotes.isNotBlank()) bullet("Safety notes: ${record.safetyNotes}")
                y += 5f
            }

            section("MAINTENANCE HISTORY")
            if (maintenance.isEmpty()) drawWrapped("No maintenance history records.")
            maintenance.forEach { record ->
                drawWrapped(
                    "${record.date} • Car ${record.powerCar} • Fault ${record.faultCode}",
                    bold = true
                )
                bullet("Symptom: ${record.symptom}")
                if (record.action.isNotBlank()) bullet("Action: ${record.action}")
                if (record.result.isNotBlank()) bullet("Result: ${record.result}")
                if (record.notes.isNotBlank()) bullet("Notes: ${record.notes}")
                y += 5f
            }

            section("SPARE PARTS CATALOGUE")
            if (parts.isEmpty()) drawWrapped("No spare part records.")
            parts.forEach { record ->
                bullet(
                    "${record.partNumber} • ${record.name} • System: ${record.system} • " +
                        "Car: ${record.powerCar} • Quantity note: ${record.stockQuantity} • " +
                        "Fault: ${record.faultCode} • Manual page: ${record.documentName} / ${record.pageNumber}"
                )
            }

            section("SUPERVISOR APPROVAL STATUS")
            if (approvals.isEmpty()) drawWrapped("No approval records.")
            approvals.forEach { record ->
                bullet(
                    "${record.recordType} • ${record.status} • ${record.description} • " +
                        "Submitted by: ${record.submittedBy} • Reviewed by: ${record.reviewedBy} • Notes: ${record.reviewNotes}"
                )
            }

            section("PHOTO EVIDENCE")
            if (photos.isEmpty()) drawWrapped("No photo evidence records.")
            if (allPhotos.size > photos.size) {
                drawWrapped("For PDF size control, only the first ${photos.size} photo previews are embedded; all ${allPhotos.size} records remain in the encrypted Workspace.", bold = true)
            }
            photos.forEach { record ->
                ensure(45f)
                drawWrapped(
                    "${record.date} • Car ${record.powerCar} • Fault ${record.faultCode}",
                    bold = true
                )
                drawWrapped(
                    "${record.description} • File: ${record.fileName} • SHA-256: ${record.sha256}",
                    indent = 8f
                )
                val temporary = runCatching {
                    MaintenanceWorkspaceStore.decryptPhotoToCache(context, record.id)
                }.getOrNull()
                if (temporary != null) {
                    var bitmap: Bitmap? = null
                    try {
                        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeFile(temporary.absolutePath, bounds)
                        var sample = 1
                        while (bounds.outWidth / sample > 1400 || bounds.outHeight / sample > 1400) {
                            sample *= 2
                        }
                        bitmap = BitmapFactory.decodeFile(
                            temporary.absolutePath,
                            BitmapFactory.Options().apply { inSampleSize = sample.coerceAtMost(16) }
                        )
                        if (bitmap != null) {
                            val scale = min(460f / bitmap.width, 260f / bitmap.height).coerceAtMost(1f)
                            val width = bitmap.width * scale
                            val height = bitmap.height * scale
                            ensure(height + 18f)
                            canvas!!.drawBitmap(
                                bitmap,
                                null,
                                RectF(LEFT, y, LEFT + width, y + height),
                                bodyPaint
                            )
                            y += height + 12f
                        } else {
                            drawWrapped("Photo file could not be decoded for PDF preview.", indent = 8f)
                        }
                    } finally {
                        bitmap?.recycle()
                        temporary.delete()
                    }
                } else {
                    drawWrapped("Encrypted photo file could not be opened for this report.", indent = 8f)
                }
            }

            section("TRAINING SUMMARY")
            drawWrapped("Total attempts: ${training.size}; correct: ${training.count { it.correct }}; incorrect: ${training.count { !it.correct }}.")
            training.take(50).forEach {
                bullet(
                    "${it.date} • ${it.username} • Fault ${it.questionCode} • Selected ${it.selectedCode} • " +
                        if (it.correct) "Correct" else "Incorrect"
                )
            }

            drawWrapped(
                "END OF REPORT. All photos and records were retrieved from the encrypted local Workspace. " +
                    "Check the original PDF Manuals and approved technical procedures before operational work."
            )
            finishPage()

            val output = context.contentResolver.openOutputStream(uri, "w")
                ?: throw IllegalStateException("PDF report output file එක විවෘත කළ නොහැක.")
            output.use { pdf.writeTo(it) }
        } finally {
            currentPage?.let { runCatching { pdf.finishPage(it) } }
            pdf.close()
        }
    }
}
