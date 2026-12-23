package lk.s14.offlineai

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeWriter
import java.io.File
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.max

/**
 * Offline S14 maintenance workspace. All records are encrypted locally using
 * MaintenanceWorkspaceStore. This screen does not treat templates as OEM procedures.
 */
class MaintenanceWorkspaceActivity : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private var username = "Technician"
    private var isSupervisor = false
    private var pendingPhoto: PendingPhoto? = null
    private var closing = false
    private var needsReauthentication = false
    private var openingPicker = false
    private var openingViewer = false
    private val ink = Color.rgb(25, 39, 58)
    private val muted = Color.rgb(91, 107, 126)
    private val blue = Color.rgb(25, 83, 145)

    private data class PendingPhoto(
        val date: String,
        val powerCar: String,
        val faultCode: String,
        val description: String
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        username = intent.getStringExtra(EXTRA_USERNAME) ?: "Technician"
        isSupervisor = intent.getBooleanExtra(EXTRA_SUPERVISOR, false)
        buildScreen()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!openingPicker && !openingViewer) needsReauthentication = true
    }

    override fun onResume() {
        super.onResume()
        if (openingPicker) {
            openingPicker = false
            return
        }
        if (openingViewer) {
            openingViewer = false
            return
        }
        if (needsReauthentication && !isFinishing) {
            needsReauthentication = false
            showWorkspaceReauthentication()
        }
    }

    private fun showWorkspaceReauthentication() {
        val pin = EditText(this).apply {
            hint = "ඔබගේ S14 PIN එක"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            setSingleLine(true)
        }
        AlertDialog.Builder(this)
            .setTitle("Workspace Locked")
            .setMessage("නැවත ඇතුළුවීමට ඔබගේ account PIN එක තහවුරු කරන්න.")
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
                    toast("Workspace unlocked.")
                } else {
                    toast("PIN එක වැරදියි හෝ account අවසර වෙනස් වී ඇත.")
                    showWorkspaceReauthentication()
                }
            }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .show()
    }

    private fun buildScreen() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(20), dp(18), dp(24))
            setBackgroundColor(Color.rgb(244, 247, 251))
        }
        root.addView(text("S14 MAINTENANCE WORKSPACE", 12, blue, true))
        root.addView(space(5))
        root.addView(text("නඩත්තු කළමනාකරණය", 24, ink, true))
        root.addView(text("Signed in: $username • " + if (isSupervisor) "Supervisor" else "Technician", 13, muted))
        root.addView(space(12))
        root.addView(noteCard(
            "OFFLINE & ENCRYPTED",
            "මෙම Workspace දත්ත සහ ඡායාරූප මෙම phone එකේම AES-GCM encryption සමඟ සුරැකේ. " +
                "Checklist එක administrative record template එකක් පමණයි; එය අනුමත S14/OEM inspection procedure එක වෙනුවට භාවිතා නොකරන්න."
        ))
        root.addView(space(12))

        root.addView(action("Daily Inspection Checklist", "දිනපතා පරීක්ෂණ සටහන්") { showChecklistMenu() })
        root.addView(action("Shift Handover", "සේවා මුර භාරදීම / ලබාගැනීම") { showHandoverMenu() })
        root.addView(action(
            if (isSupervisor) "Supervisor Approval Inbox" else "මගේ Approval තත්ත්වය",
            "Checklist / Handover / Photo review records"
        ) { showApprovalInbox() })
        root.addView(action("Professional Maintenance Report", "Checklist, handover, history සහ photo evidence සහිත PDF") { exportWorkspaceReport() })
        root.addView(action("Maintenance Photo Evidence", "දෝෂ ඡායාරූප encrypted ලෙස සුරකින්න") { showPhotoMenu() })
        root.addView(action("Encrypted Workspace Backup", "Checklist, handover, parts, training සහ photos export / restore") { showWorkspaceBackupMenu() })
        root.addView(action("Spare Parts Catalogue", "Part Number / System / Stock / Manual link") { showPartsMenu() })
        root.addView(action("Fault History Analytics", "නැවත ඇතිවන දෝෂ සහ සටහන් විශ්ලේෂණය") { showAnalytics() })
        root.addView(action("Technician Training Mode", "Manual Fault Code මත පදනම් වූ Quiz") { startTraining() })
        root.addView(action("QR Manual Access", "Manual PDF පිටු සඳහා Offline QR") { showQrMenu() })
        root.addView(action("Fault → Manual → Parts → History", "සම්බන්ධ තොරතුරු එකම තැනකින්") { showKnowledgeLinks() })
        root.addView(space(12))
        val back = Button(this).apply {
            text = "← S14 Main Screen"
            setOnClickListener { finish() }
        }
        root.addView(back, fullWidth())
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            addView(root, ViewGroup.LayoutParams(-1, -2))
        }
        setContentView(scroll)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun fullWidth() = LinearLayout.LayoutParams(-1, -2)
    private fun text(value: String, size: Int, color: Int = ink, bold: Boolean = false) =
        TextView(this).apply {
            text = value
            textSize = size.toFloat()
            setTextColor(color)
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, dp(3), 0, dp(3))
        }

    private fun space(height: Int) = TextView(this).apply { this.height = dp(height) }

    private fun verticalForm() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(8), dp(16), dp(8))
    }

    private fun input(hintText: String, value: String = "", multiline: Boolean = false): EditText =
        EditText(this).apply {
            hint = hintText
            setText(value)
            textSize = 15f
            setSingleLine(!multiline)
            if (multiline) {
                minLines = 2
                maxLines = 5
                gravity = Gravity.TOP or Gravity.START
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            }
        }

    private fun spinner(items: List<String>, selected: Int = 0): Spinner =
        Spinner(this).apply {
            adapter = ArrayAdapter(
                this@MaintenanceWorkspaceActivity,
                android.R.layout.simple_spinner_dropdown_item,
                items
            )
            setSelection(selected.coerceIn(items.indices))
        }

    private fun addField(parent: LinearLayout, field: EditText) {
        parent.addView(field, fullWidth())
    }

    private fun addLabel(parent: LinearLayout, label: String) {
        parent.addView(text(label, 12, muted, true))
    }

    private fun action(title: String, subtitle: String, callback: () -> Unit): LinearLayout =
        LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(15), dp(11), dp(15), dp(11))
            setBackgroundColor(Color.WHITE)
            elevation = dp(1).toFloat()
            val heading = TextView(this@MaintenanceWorkspaceActivity).apply {
                text = title
                textSize = 16f
                setTextColor(ink)
                setTypeface(typeface, android.graphics.Typeface.BOLD)
            }
            addView(heading)
            addView(text(subtitle, 12, muted))
            setOnClickListener { callback() }
            layoutParams = fullWidth().apply { bottomMargin = dp(9) }
        }

    private fun noteCard(title: String, message: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(14), dp(12), dp(14), dp(12))
        setBackgroundColor(Color.rgb(232, 239, 247))
        addView(text(title, 12, blue, true))
        addView(text(message, 12, muted))
    }

    private fun showChecklistMenu() {
        AlertDialog.Builder(this)
            .setTitle("Daily Inspection Checklist")
            .setItems(arrayOf("නව checklist සටහනක්", "පෙර checklist සටහන්")) { _, which ->
                if (which == 0) showChecklistForm() else showChecklistHistory()
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun showChecklistForm() {
        val form = verticalForm()
        val date = input("දිනය (YYYY-MM-DD)", LocalDate.now().toString())
        val car = spinner(listOf("210", "212", "Unknown"))
        addLabel(form, "දිනය")
        addField(form, date)
        addLabel(form, "Power Car")
        form.addView(car, fullWidth())

        val statusSpinners = WorkspaceDefaults.checklistItems.map { (id, label) ->
            addLabel(form, label)
            val picker = spinner(WorkspaceDefaults.checklistStatuses)
            form.addView(picker, fullWidth())
            id to (label to picker)
        }
        val notes = input("අමතර සටහන් / දෝෂ විස්තර", multiline = true)
        addLabel(form, "අමතර සටහන්")
        addField(form, notes)
        val warning = text(
            "සටහන: මෙය record template එකක් පමණයි. අනුමත S14/OEM checklist එකේ සියලු පියවර වෙනම අනුගමනය කරන්න.",
            11, muted
        )
        form.addView(warning)
        val scroll = ScrollView(this).apply { addView(form) }
        AlertDialog.Builder(this)
            .setTitle("නව Daily Checklist")
            .setView(scroll)
            .setPositiveButton("Encrypted ලෙස සුරකින්න") { _, _ ->
                val record = runCatching {
                    DailyChecklistRecord(
                        id = UUID.randomUUID().toString(),
                        date = date.text.toString().trim(),
                        powerCar = car.selectedItem.toString(),
                        technician = username,
                        items = statusSpinners.map { (id, pair) ->
                            ChecklistItemStatus(id, pair.first, pair.second.selectedItem.toString())
                        },
                        notes = notes.text.toString().trim(),
                        createdAt = System.currentTimeMillis()
                    ).also { result ->
                        require(result.date.matches(Regex("\\d{4}-\\d{2}-\\d{2}"))) {
                            "දිනය YYYY-MM-DD ආකාරයට ඇතුළත් කරන්න."
                        }
                    }
                }
                record.onSuccess {
                    runCatching {
                        MaintenanceWorkspaceStore.saveChecklist(this, it)
                        MaintenanceWorkspaceStore.submitForApproval(
                            this, "CHECKLIST", it.id,
                            "Daily checklist • ${it.date} • Power Car ${it.powerCar}",
                            username
                        )
                    }
                        .onSuccess { toast("Checklist සුරැකුණා. Supervisor approval සඳහා ඉදිරිපත් කළා.") }
                        .onFailure { toast("Save error: " + (it.message ?: "unknown")) }
                }.onFailure { toast(it.message ?: "Invalid checklist") }
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun showChecklistHistory() {
        val rows = runCatching { MaintenanceWorkspaceStore.allChecklists(this) }.getOrElse {
            toast("Checklist data විවෘත කළ නොහැක: ${it.message}")
            return
        }
        if (rows.isEmpty()) {
            message("Checklist History", "තවම checklist සටහන් නැහැ.")
            return
        }
        val labels = rows.take(100).map {
            "${it.date} • Car ${it.powerCar} • ${it.items.count { item -> item.status == "දෝෂයක් හමු වුණා" }} defects"
        }.toTypedArray()
        AlertDialog.Builder(this).setTitle("Checklist History")
            .setItems(labels) { _, which ->
                val row = rows[which]
                val detail = buildString {
                    append("දිනය: ${row.date}\nPower Car: ${row.powerCar}\nTechnician: ${row.technician}\n\n")
                    row.items.forEach { append("• ${it.label}: ${it.status}\n") }
                    append("\nසටහන්: ${row.notes}")
                }
                message("Checklist Record", detail)
            }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun showHandoverMenu() {
        AlertDialog.Builder(this)
            .setTitle("Shift Handover")
            .setItems(arrayOf("නව handover සටහනක්", "Handover history")) { _, which ->
                if (which == 0) showHandoverForm() else showHandoverHistory()
            }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun showHandoverForm() {
        val form = verticalForm()
        val date = input("දිනය (YYYY-MM-DD)", LocalDate.now().toString())
        val car = spinner(listOf("210", "212", "Unknown"))
        val from = input("භාරදෙන shift / time")
        val to = input("භාරගන්නා shift / time")
        val receiver = input("භාරගන්නා සේවකයා")
        val completed = input("අවසන් කළ වැඩ", multiline = true)
        val pending = input("තවම ඉතිරි වැඩ", multiline = true)
        val faults = input("Active Fault Codes / Alarms", multiline = true)
        val safety = input("Safety / Isolation / Special notes", multiline = true)
        listOf("දිනය" to date, "Power Car" to null, "භාරදෙන shift" to from,
            "භාරගන්නා shift" to to, "භාරගන්නා සේවකයා" to receiver,
            "අවසන් කළ වැඩ" to completed, "ඉතිරි වැඩ" to pending,
            "Active Faults" to faults, "Safety notes" to safety).forEach { (label, field) ->
            addLabel(form, label)
            if (field == null) form.addView(car, fullWidth()) else addField(form, field)
        }
        val scroll = ScrollView(this).apply { addView(form) }
        AlertDialog.Builder(this).setTitle("Shift Handover Record").setView(scroll)
            .setPositiveButton("සුරකින්න") { _, _ ->
                runCatching {
                    val day = date.text.toString().trim()
                    require(day.matches(Regex("\\d{4}-\\d{2}-\\d{2}"))) { "දිනය YYYY-MM-DD විය යුතුයි." }
                    require(from.text.isNotBlank() && to.text.isNotBlank()) {
                        "භාරදෙන සහ භාරගන්නා shift දෙකම ඇතුළත් කරන්න."
                    }
                    ShiftHandoverRecord(
                        id = UUID.randomUUID().toString(),
                        date = day,
                        powerCar = car.selectedItem.toString(),
                        fromShift = from.text.toString().trim(),
                        toShift = to.text.toString().trim(),
                        handedBy = username,
                        receivedBy = receiver.text.toString().trim(),
                        completedWork = completed.text.toString().trim(),
                        pendingWork = pending.text.toString().trim(),
                        activeFaults = faults.text.toString().trim(),
                        safetyNotes = safety.text.toString().trim(),
                        createdAt = System.currentTimeMillis()
                    )
                }.onSuccess { record ->
                    runCatching {
                        MaintenanceWorkspaceStore.saveHandover(this, record)
                        MaintenanceWorkspaceStore.submitForApproval(
                            this, "HANDOVER", record.id,
                            "Shift handover • ${record.date} • Car ${record.powerCar}",
                            username
                        )
                    }
                        .onSuccess { toast("Shift handover සුරැකුණා. Supervisor approval සඳහා ඉදිරිපත් කළා.") }
                        .onFailure { toast("Save error: ${it.message}") }
                }.onFailure { toast(it.message ?: "Invalid handover") }
            }
            .setNegativeButton("අවලංගු කරන්න", null).show()
    }

    private fun showHandoverHistory() {
        val rows = runCatching { MaintenanceWorkspaceStore.allHandovers(this) }.getOrElse {
            toast("Handover data විවෘත කළ නොහැක: ${it.message}")
            return
        }
        if (rows.isEmpty()) {
            message("Shift Handover History", "තවම handover සටහන් නැහැ.")
            return
        }
        AlertDialog.Builder(this).setTitle("Shift Handover History")
            .setItems(rows.take(100).map {
                "${it.date} • ${it.powerCar} • ${it.fromShift} → ${it.toShift}"
            }.toTypedArray()) { _, which ->
                val row = rows[which]
                val detail = "Date: ${row.date}\nPower Car: ${row.powerCar}\nFrom: ${row.fromShift}\nTo: ${row.toShift}\n" +
                    "Handed by: ${row.handedBy}\nReceived by: ${row.receivedBy}\n\n" +
                    "Completed:\n${row.completedWork}\n\nPending:\n${row.pendingWork}\n\n" +
                    "Active Faults:\n${row.activeFaults}\n\nSafety notes:\n${row.safetyNotes}"
                message("Handover Detail", detail)
            }.setNegativeButton("වසන්න", null).show()
    }


    private fun showWorkspaceBackupMenu() {
        if (!isSupervisor) {
            toast("Workspace backup export/restore සඳහා Supervisor අවසරය අවශ්‍යයි.")
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Encrypted Workspace Backup")
            .setMessage(
                "මෙයට Workspace Checklist, Shift Handover, Spare Parts, Training records සහ Photo Evidence ඇතුළත් වේ. " +
                    "S14 Manual PDF, GGUF model, User Accounts සහ වෙනම Maintenance History backup එක ඇතුළත් නොවේ. " +
                    "අවම වශයෙන් අක්ෂර 10ක backup password එකක් භාවිතා කරන්න."
            )
            .setItems(arrayOf("Workspace backup export", "Workspace backup restore")) { _, which ->
                val intent = if (which == 0) {
                    Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "application/octet-stream"
                        putExtra(Intent.EXTRA_TITLE, "S14-Workspace-Backup.s14wsbackup")
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    }
                } else {
                    Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                }
                openingPicker = true
                startActivityForResult(
                    intent,
                    if (which == 0) REQUEST_WORKSPACE_BACKUP_EXPORT else REQUEST_WORKSPACE_BACKUP_IMPORT
                )
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun askWorkspacePassphrase(title: String, onPassphrase: (CharArray) -> Unit) {
        val password = EditText(this).apply {
            hint = "අවම වශයෙන් අක්ෂර 10ක්"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setSingleLine(true)
        }
        AlertDialog.Builder(this)
            .setTitle(title)
            .setView(password)
            .setPositiveButton("ඉදිරියට") { _, _ ->
                val chars = password.text.toString().toCharArray()
                if (chars.size < 10) {
                    chars.fill('\u0000')
                    toast("Backup password එක අක්ෂර 10කට වඩා දිග විය යුතුයි.")
                } else onPassphrase(chars)
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }



    private fun exportWorkspaceReport() {
        if (!isSupervisor) {
            toast("Professional maintenance report export සඳහා Supervisor අවසරය අවශ්‍යයි.")
            return
        }
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/pdf"
            putExtra(Intent.EXTRA_TITLE, "S14-Maintenance-Workspace-Report.pdf")
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        }
        openingPicker = true
        startActivityForResult(intent, REQUEST_WORKSPACE_REPORT)
    }

    private fun showApprovalInbox() {
        val rows = runCatching { MaintenanceWorkspaceStore.allApprovals(this) }.getOrElse {
            toast("Approval inbox විවෘත කළ නොහැක: ${it.message}")
            return
        }
        val visible = if (isSupervisor) rows else rows.filter {
            it.submittedBy.equals(username, ignoreCase = true)
        }
        if (visible.isEmpty()) {
            message("Supervisor Approval", "දැනට approval records නැහැ.")
            return
        }
        val labels = visible.take(200).map { row ->
            val status = when (row.status) {
                ApprovalWorkflow.PENDING -> "PENDING"
                ApprovalWorkflow.APPROVED -> "APPROVED"
                ApprovalWorkflow.RETURNED -> "RETURNED"
                else -> row.status
            }
            "${row.recordType} • $status • ${row.description.take(55)}"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle(if (isSupervisor) "Supervisor Approval Inbox" else "My Approval Status")
            .setItems(labels) { _, which -> showApprovalDetail(visible[which]) }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun showApprovalDetail(record: SupervisorApprovalRecord) {
        val body = "Type: ${record.recordType}\nDescription: ${record.description}\n" +
            "Submitted by: ${record.submittedBy}\nStatus: ${record.status}\n" +
            "Reviewed by: ${record.reviewedBy}\nReview notes: ${record.reviewNotes}"
        val canReview = ApprovalWorkflow.canReview(
            record.status, record.submittedBy, username, isSupervisor
        )
        if (!canReview) {
            message("Approval Record", body)
            return
        }
        val reviewForm = verticalForm()
        reviewForm.addView(text(body, 12, muted))
        val notes = input("Supervisor review notes (optional)", multiline = true)
        addLabel(reviewForm, "Review notes")
        addField(reviewForm, notes)
        AlertDialog.Builder(this)
            .setTitle("Supervisor Review")
            .setView(ScrollView(this).apply { addView(reviewForm) })
            .setPositiveButton("Approve") { _, _ ->
                runCatching {
                    MaintenanceWorkspaceStore.reviewApproval(
                        this, record.id, username, isSupervisor,
                        ApprovalWorkflow.APPROVED, notes.text.toString()
                    )
                }.onSuccess { toast("Record එක approve කළා.") }
                    .onFailure { toast("Approval error: ${it.message}") }
            }
            .setNegativeButton("Return for correction") { _, _ ->
                runCatching {
                    MaintenanceWorkspaceStore.reviewApproval(
                        this, record.id, username, isSupervisor,
                        ApprovalWorkflow.RETURNED, notes.text.toString()
                    )
                }.onSuccess { toast("Correction සඳහා ආපසු යැව්වා.") }
                    .onFailure { toast("Review error: ${it.message}") }
            }
            .setNeutralButton("වසන්න", null)
            .show()
    }

    private fun showPhotoMenu() {
        AlertDialog.Builder(this).setTitle("Maintenance Photo Evidence")
            .setItems(arrayOf("අලුත් ඡායාරූපයක් එක් කරන්න", "සුරැකි ඡායාරූප බලන්න")) { _, which ->
                if (which == 0) preparePhotoImport() else showPhotoList()
            }.setNegativeButton("වසන්න", null).show()
    }

    private fun preparePhotoImport() {
        val form = verticalForm()
        val date = input("දිනය (YYYY-MM-DD)", LocalDate.now().toString())
        val car = spinner(listOf("210", "212", "Unknown"))
        val fault = input("Fault Code (තිබේ නම්)")
        val description = input("ඡායාරූපයේ විස්තරය / before-after", multiline = true)
        addLabel(form, "දිනය")
        addField(form, date)
        addLabel(form, "Power Car")
        form.addView(car, fullWidth())
        addLabel(form, "Fault Code")
        addField(form, fault)
        addLabel(form, "විස්තරය")
        addField(form, description)
        AlertDialog.Builder(this).setTitle("Photo Evidence Details").setView(form)
            .setPositiveButton("Photo එක තෝරන්න") { _, _ ->
                val desc = description.text.toString().trim()
                if (desc.isBlank()) {
                    toast("ඡායාරූපයේ විස්තරයක් ඇතුළත් කරන්න.")
                } else {
                    pendingPhoto = PendingPhoto(
                        date.text.toString().trim(),
                        car.selectedItem.toString(),
                        fault.text.toString().trim(),
                        desc
                    )
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    openingPicker = true
                    startActivityForResult(intent, REQUEST_PHOTO)
                }
            }.setNegativeButton("අවලංගු කරන්න", null).show()
    }

    private fun showPhotoList() {
        val photos = runCatching { MaintenanceWorkspaceStore.allPhotos(this) }.getOrElse {
            toast("Photo list විවෘත කළ නොහැක: ${it.message}")
            return
        }
        if (photos.isEmpty()) {
            message("Photo Evidence", "තවම ඡායාරූප නැහැ.")
            return
        }
        AlertDialog.Builder(this).setTitle("Encrypted Photo Evidence")
            .setItems(photos.take(100).map {
                "${it.date} • ${it.powerCar} • ${it.faultCode} • ${it.description.take(35)}"
            }.toTypedArray()) { _, which -> showPhotoDetail(photos[which]) }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun showPhotoDetail(record: PhotoEvidenceRecord) {
        val temporary = runCatching {
            MaintenanceWorkspaceStore.decryptPhotoToCache(this, record.id)
        }.getOrElse {
            toast("Photo decrypt error: ${it.message}")
            return
        }
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(temporary.absolutePath, options)
        var sample = 1
        while (options.outWidth / sample > 1600 || options.outHeight / sample > 1600) sample *= 2
        val bitmap = BitmapFactory.decodeFile(
            temporary.absolutePath,
            BitmapFactory.Options().apply { inSampleSize = sample.coerceAtMost(8) }
        )
        temporary.delete()
        if (bitmap == null) {
            toast("ඡායාරූපය පෙන්විය නොහැක.")
            return
        }
        val image = ImageView(this).apply {
            setImageBitmap(bitmap)
            adjustViewBounds = true
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        val detail = verticalForm()
        detail.addView(text(
            "${record.date} • Car ${record.powerCar}\nFault: ${record.faultCode}\n${record.description}\n" +
                "File: ${record.fileName}\nSize: ${record.sizeBytes / 1024} KB\nSHA-256: ${record.sha256}\nBy: ${record.createdBy}",
            12, muted
        ))
        detail.addView(image, LinearLayout.LayoutParams(-1, dp(320)))
        val dialog = AlertDialog.Builder(this).setTitle("Photo Evidence")
            .setView(ScrollView(this).apply { addView(detail) })
            .setPositiveButton("හරි", null)
            .setNeutralButton("මකන්න", null)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
                AlertDialog.Builder(this)
                    .setTitle("ඡායාරූපය මකන්නද?")
                    .setMessage("Encrypted photo file එක සහ metadata ඉවත් කරයි.")
                    .setPositiveButton("මකන්න") { _, _ ->
                        runCatching { MaintenanceWorkspaceStore.deletePhoto(this, record.id) }
                            .onSuccess { toast("Photo evidence ඉවත් කළා."); dialog.dismiss() }
                            .onFailure { toast("Delete error: ${it.message}") }
                    }
                    .setNegativeButton("නැහැ", null).show()
            }
        }
        dialog.setOnDismissListener { if (!bitmap.isRecycled) bitmap.recycle() }
        dialog.show()
    }

    private fun showPartsMenu() {
        AlertDialog.Builder(this).setTitle("Spare Parts Catalogue")
            .setItems(arrayOf("Parts සියල්ල බලන්න", "Part Number සොයන්න", "නව Part එකක් එක් කරන්න")) { _, which ->
                when (which) {
                    0 -> showPartsList(null)
                    1 -> promptPartSearch()
                    2 -> showPartEditor(null)
                }
            }.setNegativeButton("වසන්න", null).show()
    }

    private fun promptPartSearch() {
        val query = input("Part number / name / system")
        AlertDialog.Builder(this).setTitle("Spare Parts සෙවීම").setView(query)
            .setPositiveButton("සොයන්න") { _, _ -> showPartsList(query.text.toString().trim()) }
            .setNegativeButton("අවලංගු කරන්න", null).show()
    }

    private fun showPartsList(query: String?) {
        val all = runCatching { MaintenanceWorkspaceStore.allParts(this) }.getOrElse {
            toast("Parts data විවෘත කළ නොහැක: ${it.message}")
            return
        }
        val rows = if (query.isNullOrBlank()) all else all.filter {
            listOf(it.partNumber, it.name, it.system, it.faultCode)
                .any { value -> value.contains(query, ignoreCase = true) }
        }
        if (rows.isEmpty()) {
            message("Spare Parts", "ගැළපෙන Part එකක් නැහැ. Supervisor කෙනෙකුට අලුත් Part එකක් එක් කළ හැකියි.")
            return
        }
        AlertDialog.Builder(this).setTitle("Parts Catalogue (${rows.size})")
            .setItems(rows.take(200).map {
                "${it.partNumber} • ${it.name} • Qty ${it.stockQuantity}"
            }.toTypedArray()) { _, which -> showPartDetail(rows[which]) }
            .setPositiveButton("නව Part එකක්") { _, _ -> showPartEditor(null) }
            .setNegativeButton("වසන්න", null).show()
    }


    private fun showPartDetail(record: SparePartRecord) {
        val detail = "Part Number: ${record.partNumber}\nName: ${record.name}\nSystem: ${record.system}\n" +
            "Power Car: ${record.powerCar}\nStock note: ${record.stockQuantity}\nFault Code: ${record.faultCode}\n" +
            "Manual: ${record.documentName} • Page ${record.pageNumber}\nNotes: ${record.notes}"
        val builder = AlertDialog.Builder(this).setTitle("Spare Part").setMessage(detail)
        if (record.documentId.isNotBlank() && record.pageNumber > 0) {
            builder.setNeutralButton("Manual පිටුව") { _, _ ->
                openManualPage(record.documentId, record.documentName, record.pageNumber)
            }
        }
        if (isSupervisor) {
            builder.setPositiveButton("Edit") { _, _ -> showPartEditor(record) }
            builder.setNegativeButton("Delete") { _, _ ->
                AlertDialog.Builder(this).setTitle("Part එක මකන්නද?")
                    .setPositiveButton("මකන්න") { _, _ ->
                        runCatching { MaintenanceWorkspaceStore.deletePart(this, record.id) }
                            .onSuccess { toast("Part ඉවත් කළා.") }
                            .onFailure { toast("Delete error: ${it.message}") }
                    }.setNegativeButton("නැහැ", null).show()
            }
        } else {
            builder.setPositiveButton("හරි", null)
        }
        builder.show()
    }

    private fun showPartEditor(existing: SparePartRecord?, presetFaultCode: String = "") {
        if (!isSupervisor) {
            toast("Spare Parts Catalogue වෙනස් කිරීම Supervisorට පමණයි.")
            return
        }
        val form = verticalForm()
        val number = input("Part Number", existing?.partNumber.orEmpty())
        val name = input("Part name", existing?.name.orEmpty())
        val system = input("System / component group", existing?.system.orEmpty())
        val car = spinner(listOf("210", "212", "Unknown"),
            listOf("210", "212", "Unknown").indexOf(existing?.powerCar ?: "Unknown"))
        val quantity = input("Stock quantity (record only)", existing?.stockQuantity?.toString() ?: "0")
        quantity.inputType = InputType.TYPE_CLASS_NUMBER
        val fault = input("Related Fault Code (තිබේ නම්)", existing?.faultCode ?: presetFaultCode)
        val notes = input("Notes", existing?.notes.orEmpty(), multiline = true)
        val documents = DocumentVault.documents(this)
        val docLabels = listOf("Manual link නැහැ") + documents.map { "${it.name} • ${it.pageCount} pages" }
        val selectedDocIndex = documents.indexOfFirst { it.id == existing?.documentId }.let {
            if (it < 0) 0 else it + 1
        }
        val docSpinner = spinner(docLabels, selectedDocIndex)
        val page = input("PDF page number", existing?.pageNumber?.takeIf { it > 0 }?.toString() ?: "0")
        page.inputType = InputType.TYPE_CLASS_NUMBER
        listOf("Part Number" to number, "Part name" to name, "System" to system).forEach {
            addLabel(form, it.first); addField(form, it.second)
        }
        addLabel(form, "Power Car"); form.addView(car, fullWidth())
        addLabel(form, "Stock quantity (මෙය actual inventory audit එකක් නොවේ)")
        addField(form, quantity)
        addLabel(form, "Fault Code"); addField(form, fault)
        addLabel(form, "Linked Manual"); form.addView(docSpinner, fullWidth())
        addLabel(form, "Manual PDF Page"); addField(form, page)
        addLabel(form, "Notes"); addField(form, notes)
        AlertDialog.Builder(this).setTitle(if (existing == null) "නව Part එකක්" else "Part සංස්කරණය")
            .setView(ScrollView(this).apply { addView(form) })
            .setPositiveButton("සුරකින්න") { _, _ ->
                runCatching {
                    require(number.text.isNotBlank() && name.text.isNotBlank()) {
                        "Part Number සහ Part name අනිවාර්යයි."
                    }
                    val qty = quantity.text.toString().toIntOrNull()
                        ?: throw IllegalArgumentException("Stock quantity අංකයක් විය යුතුයි.")
                    val chosen = docSpinner.selectedItemPosition.takeIf { it > 0 }?.let { documents[it - 1] }
                    val pageNumber = page.text.toString().toIntOrNull() ?: 0
                    require(pageNumber >= 0) { "PDF page number වැරදියි." }
                    if (chosen != null) require(pageNumber in 1..chosen.pageCount) {
                        "Manual page number එක සීමාව තුළ නැහැ."
                    }
                    SparePartRecord(
                        id = existing?.id ?: UUID.randomUUID().toString(),
                        partNumber = number.text.toString().trim(),
                        name = name.text.toString().trim(),
                        system = system.text.toString().trim(),
                        powerCar = car.selectedItem.toString(),
                        stockQuantity = qty,
                        faultCode = fault.text.toString().trim(),
                        documentId = chosen?.id.orEmpty(),
                        documentName = chosen?.name.orEmpty(),
                        pageNumber = if (chosen == null) 0 else pageNumber,
                        notes = notes.text.toString().trim(),
                        updatedAt = System.currentTimeMillis()
                    )
                }.onSuccess { record ->
                    runCatching { MaintenanceWorkspaceStore.savePart(this, record) }
                        .onSuccess { toast("Part සුරැකුණා.") }
                        .onFailure { toast("Save error: ${it.message}") }
                }.onFailure { toast(it.message ?: "Invalid part") }
            }.setNegativeButton("අවලංගු කරන්න", null).show()
    }

    private fun showAnalytics() {
        if (!isSupervisor) {
            toast("Fault History Analytics සඳහා Supervisor අවසරය අවශ්‍යයි.")
            return
        }
        val maintenance = runCatching { MaintenanceStore.all(this) }.getOrDefault(emptyList())
        val checklists = runCatching { MaintenanceWorkspaceStore.allChecklists(this) }.getOrDefault(emptyList())
        val handovers = runCatching { MaintenanceWorkspaceStore.allHandovers(this) }.getOrDefault(emptyList())
        val photos = runCatching { MaintenanceWorkspaceStore.allPhotos(this) }.getOrDefault(emptyList())
        val training = runCatching { MaintenanceWorkspaceStore.allTrainingAttempts(this) }.getOrDefault(emptyList())
        val parts = runCatching { MaintenanceWorkspaceStore.allParts(this) }.getOrDefault(emptyList())
        val topCodes = maintenance.map { it.faultCode.trim() }
            .filter { it.isNotBlank() }
            .groupingBy { it }.eachCount()
            .entries.sortedByDescending { it.value }.take(8)
        val carCounts = maintenance.groupingBy { it.powerCar.ifBlank { "Unknown" } }.eachCount()
        val trainingCorrect = training.count { it.correct }
        val body = buildString {
            append("Maintenance records: ${maintenance.size}\n")
            append("Daily checklists: ${checklists.size}\nShift handovers: ${handovers.size}\n")
            append("Photo evidence: ${photos.size}\nSpare parts entries: ${parts.size}\n")
            append("Training attempts: ${training.size} (correct: $trainingCorrect)\n\n")
            append("Maintenance entries by Power Car:\n")
            carCounts.forEach { (car, count) -> append("• $car: $count\n") }
            append("\nනිතර සටහන් වූ Fault Codes (record data පමණි):\n")
            if (topCodes.isEmpty()) append("තවම Fault Code සහිත maintenance records නැහැ.\n")
            topCodes.forEach { append("• ${it.key}: ${it.value}\n") }
            append("\nමෙය සුරකින ලද records වල සංඛ්‍යාත්මක සාරාංශයක් පමණයි; failure rate හෝ engineering reliability calculation එකක් නොවේ.")
        }
        message("Offline Fault History Analytics", body)
    }

    private fun startTraining() {
        val records = runCatching { FaultCodeIndex.all(this) }.getOrElse {
            toast("Fault Code index විවෘත කළ නොහැක: ${it.message}")
            return
        }
        val question = TrainingQuestionFactory.create(records)
        if (question == null) {
            message("Training Mode", "Training quiz එකකට අවම වශයෙන් වෙනස් Fault Code 4ක් අවශ්‍යයි. Approved Fault Code PDF එක import කර index කරන්න.")
            return
        }
        val prompt = "පහත Manual description එකට අදාළ Fault Code එක තෝරන්න:\n\n${question.description}\n\nSource: ${question.documentName} • Page ${question.pageNumber}"
        AlertDialog.Builder(this).setTitle("S14 Technician Training")
            .setMessage(prompt)
            .setItems(question.options.toTypedArray()) { _, which ->
                val selected = question.options[which]
                val correct = selected == question.questionCode
                val attempt = TrainingAttempt(
                    id = UUID.randomUUID().toString(),
                    date = LocalDate.now().toString(),
                    username = username,
                    questionCode = question.questionCode,
                    selectedCode = selected,
                    correct = correct,
                    documentName = question.documentName,
                    pageNumber = question.pageNumber,
                    createdAt = System.currentTimeMillis()
                )
                runCatching { MaintenanceWorkspaceStore.saveTrainingAttempt(this, attempt) }
                val answer = (if (correct) "නිවැරදියි!" else "නිවැරදි code එක: ${question.questionCode}") +
                    "\n\nManual: ${question.documentName} • Page ${question.pageNumber}\n\n" +
                    "මෙය Manual code recognition පුහුණුවක් පමණයි; repair procedure training එකක් නොවේ."
                AlertDialog.Builder(this).setTitle("Training Result").setMessage(answer)
                    .setPositiveButton("Manual පිටුව බලන්න") { _, _ ->
                        val doc = DocumentVault.documents(this)
                            .firstOrNull { it.name == question.documentName }
                        if (doc != null) openManualPage(doc.id, doc.name, question.pageNumber)
                    }
                    .setNegativeButton("වසන්න", null).show()
            }.setNegativeButton("අවලංගු කරන්න", null).show()
    }

    private fun showQrMenu() {
        val documents = runCatching { DocumentVault.documents(this) }.getOrDefault(emptyList())
        AlertDialog.Builder(this).setTitle("Offline QR Manual Access")
            .setItems(documents.map { "${it.name} • ${it.pageCount} pages" }.toTypedArray()) { _, which ->
                askForQrPage(documents[which])
            }
            .setPositiveButton("QR image එකකින් Scan කරන්න") { _, _ -> pickQrImage() }
            .setNegativeButton("වසන්න", null).show()
        if (documents.isEmpty()) toast("මුලින්ම approved S14 Manual PDF එකක් import කරන්න.")
    }

    private fun askForQrPage(document: VaultDocument) {
        val page = input("PDF page number (1–${document.pageCount})", "1")
        page.inputType = InputType.TYPE_CLASS_NUMBER
        AlertDialog.Builder(this).setTitle("QR එක සකස් කරන්න")
            .setMessage(document.name)
            .setView(page)
            .setPositiveButton("QR Generate") { _, _ ->
                val number = page.text.toString().toIntOrNull()
                if (number == null || number !in 1..document.pageCount) {
                    toast("නිවැරදි PDF පිටුවක් තෝරන්න.")
                } else showQrImage(document, number)
            }.setNegativeButton("අවලංගු කරන්න", null).show()
    }

    private fun showQrImage(document: VaultDocument, page: Int) {
        val payload = runCatching { ManualQrPayload.encode(document.id, page) }.getOrElse {
            toast(it.message ?: "QR payload error")
            return
        }
        val bitmap = runCatching {
            val matrix = QRCodeWriter().encode(
                payload,
                BarcodeFormat.QR_CODE,
                720,
                720,
                mapOf(
                    com.google.zxing.EncodeHintType.MARGIN to 2,
                    com.google.zxing.EncodeHintType.ERROR_CORRECTION to com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M
                )
            )
            Bitmap.createBitmap(matrix.width, matrix.height, Bitmap.Config.ARGB_8888).also { image ->
                for (y in 0 until matrix.height) for (x in 0 until matrix.width) {
                    image.setPixel(x, y, if (matrix[x, y]) Color.BLACK else Color.WHITE)
                }
            }
        }.getOrElse {
            toast("QR generate error: ${it.message}")
            return
        }
        val body = verticalForm()
        body.addView(text(document.name + " • PDF Page $page", 14, ink, true))
        body.addView(ImageView(this).apply {
            setImageBitmap(bitmap)
            adjustViewBounds = true
            scaleType = ImageView.ScaleType.FIT_CENTER
        }, LinearLayout.LayoutParams(-1, dp(300)))
        body.addView(text("QR payload එක මෙම app එකේ local Manual ID එකට සම්බන්ධයි. වෙනත් install එකකදී එම Manual නැවත import කළ යුතුයි.", 11, muted))
        val dialog = AlertDialog.Builder(this).setTitle("S14 Manual QR")
            .setView(body).setPositiveButton("හරි", null).create()
        dialog.setOnDismissListener { if (!bitmap.isRecycled) bitmap.recycle() }
        dialog.show()
    }

    private fun pickQrImage() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        openingPicker = true
        startActivityForResult(intent, REQUEST_QR_IMAGE)
    }

    private fun decodeQrFromImage(uri: Uri): String {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, bounds)
        } ?: throw IllegalStateException("QR image එක කියවිය නොහැක.")
        require(bounds.outWidth > 0 && bounds.outHeight > 0) { "Invalid image." }
        var sample = 1
        while (bounds.outWidth / sample > 2400 || bounds.outHeight / sample > 2400) sample *= 2
        val bitmap = contentResolver.openInputStream(uri)?.use { input ->
            BitmapFactory.decodeStream(
                input,
                null,
                BitmapFactory.Options().apply { inSampleSize = sample.coerceAtMost(8) }
            )
        } ?: throw IllegalStateException("QR image decode කළ නොහැක.")
        try {
            val width = bitmap.width
            val height = bitmap.height
            val pixels = IntArray(width * height)
            bitmap.getPixels(pixels, 0, width, 0, 0, width, height)
            val source = RGBLuminanceSource(width, height, pixels)
            val binary = BinaryBitmap(HybridBinarizer(source))
            val hints = mapOf<DecodeHintType, Any>(
                DecodeHintType.TRY_HARDER to true,
                DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE)
            )
            return MultiFormatReader().decode(binary, hints).text
        } finally {
            bitmap.recycle()
        }
    }

    private fun handleQrImage(uri: Uri) {
        worker.execute {
            val parsed = runCatching {
                val payload = decodeQrFromImage(uri)
                val reference = ManualQrPayload.parse(payload)
                    ?: throw IllegalArgumentException("මෙය S14 Manual QR code එකක් නොවේ.")
                val document = DocumentVault.documents(applicationContext)
                    .firstOrNull { it.id == reference.first }
                    ?: throw IllegalArgumentException("මෙම QR code එකේ Manual එක මෙම install එකේ import කරලා නැහැ.")
                require(reference.second in 1..document.pageCount) { "QR page number එක Manual එකේ නැහැ." }
                Triple(document, reference.second, payload)
            }
            runOnUiThread {
                if (closing) return@runOnUiThread
                parsed.onSuccess { (document, page, _) ->
                    AlertDialog.Builder(this).setTitle("S14 Manual QR හඳුනාගත්තා")
                        .setMessage("${document.name}\nPDF Page $page")
                        .setPositiveButton("පිටුව විවෘත කරන්න") { _, _ ->
                            openManualPage(document.id, document.name, page)
                        }.setNegativeButton("වසන්න", null).show()
                }.onFailure { toast("QR scan error: ${it.message}") }
            }
        }
    }

    private fun showKnowledgeLinks() {
        val records = runCatching { FaultCodeIndex.all(this) }.getOrElse {
            toast("Fault Code index විවෘත කළ නොහැක: ${it.message}")
            return
        }
        if (records.isEmpty()) {
            message("Knowledge Link", "Approved Fault Code PDF එක import කර නැහැ.")
            return
        }
        AlertDialog.Builder(this).setTitle("Fault Code → Manual → Parts → History")
            .setItems(records.take(250).map {
                "${it.code} • ${it.description.take(75)}"
            }.toTypedArray()) { _, which -> showKnowledgeLinkDetail(records[which]) }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun showKnowledgeLinkDetail(record: FaultCodeRecord) {
        val maintenance = runCatching { MaintenanceStore.all(this) }.getOrDefault(emptyList())
            .filter { it.faultCode.trim() == record.code }
        val parts = runCatching { MaintenanceWorkspaceStore.allParts(this) }.getOrDefault(emptyList())
            .filter { it.faultCode.trim() == record.code }
        val detail = buildString {
            append("Fault Code: ${record.code}\nDescription: ${record.description}\n")
            append("Manual: ${record.documentName} • Page ${record.pageNumber}\n\n")
            append("Linked Parts:\n")
            if (parts.isEmpty()) append("— තවම parts link කර නැහැ.\n")
            parts.forEach { append("• ${it.partNumber}: ${it.name}\n") }
            append("\nMaintenance History: ${maintenance.size} records\n")
            maintenance.take(8).forEach {
                append("• ${it.date} • ${it.powerCar} • ${it.symptom.take(70)}\n")
            }
            append("\nමෙම සම්බන්ධතා app එකේ import කළ Manual සහ user-entered records මත පමණක් පදනම් වේ.")
        }
        AlertDialog.Builder(this).setTitle("Knowledge Link").setMessage(detail)
            .setPositiveButton("Manual පිටුව විවෘත කරන්න") { _, _ ->
                if (record.documentId.isNotBlank()) {
                    openManualPage(record.documentId, record.documentName, record.pageNumber)
                } else toast("Manual reference එක අස්ථානගතයි.")
            }
            .setNeutralButton("මෙම Code සඳහා Part එකක්") { _, _ ->
                if (isSupervisor) showPartEditor(null, record.code)
                else toast("Parts link එකක් එක් කිරීමට Supervisor අවසරය අවශ්‍යයි.")
            }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun openManualPage(documentId: String, name: String, page: Int) {
        openingViewer = true
        startActivity(
            Intent(this, ManualViewerActivity::class.java).apply {
                putExtra(ManualViewerActivity.EXTRA_ID, documentId)
                putExtra(ManualViewerActivity.EXTRA_NAME, name)
                putExtra(ManualViewerActivity.EXTRA_PAGE, page)
                putExtra(ManualViewerActivity.EXTRA_USERNAME, username)
                putExtra(ManualViewerActivity.EXTRA_SUPERVISOR, isSupervisor)
            }
        )
    }

    private fun message(title: String, body: String) {
        AlertDialog.Builder(this).setTitle(title).setMessage(body)
            .setPositiveButton("හරි", null).show()
    }

    private fun toast(value: String) {
        android.widget.Toast.makeText(this, value, android.widget.Toast.LENGTH_LONG).show()
    }

    @Deprecated("Android document picker callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data?.data == null) return
        val uri = data.data!!
        when (requestCode) {
            REQUEST_WORKSPACE_REPORT -> {
                worker.execute {
                    val result = runCatching {
                        MaintenanceWorkspacePdfReport.write(applicationContext, uri, username)
                    }
                    runOnUiThread {
                        if (!closing) result.onSuccess {
                            toast("Professional Maintenance Report PDF එක export කළා.")
                        }.onFailure { toast("PDF report error: ${it.message}") }
                    }
                }
            }
            REQUEST_WORKSPACE_BACKUP_EXPORT -> {
                askWorkspacePassphrase("Workspace Backup Password එකක් දෙන්න") { passphrase ->
                    worker.execute {
                        val result = runCatching {
                            MaintenanceWorkspaceStore.exportEncryptedBackup(applicationContext, uri, passphrase)
                        }
                        runOnUiThread {
                            if (!closing) result.onSuccess {
                                toast("Workspace backup එක encrypted ලෙස export කළා.")
                            }.onFailure { toast("Workspace backup error: ${it.message}") }
                        }
                    }
                }
            }
            REQUEST_WORKSPACE_BACKUP_IMPORT -> {
                askWorkspacePassphrase("Workspace Backup decrypt කරන්න Password එක දෙන්න") { passphrase ->
                    AlertDialog.Builder(this)
                        .setTitle("Workspace දත්ත replace කරන්නද?")
                        .setMessage("දැනට ඇති Workspace checklists, handovers, parts, training සහ photo evidence backup එකෙන් replace කරයි. මෙය ආපසු හැරවිය නොහැක.")
                        .setPositiveButton("Restore") { _, _ ->
                            worker.execute {
                                val result = runCatching {
                                    MaintenanceWorkspaceStore.restoreEncryptedBackup(applicationContext, uri, passphrase)
                                }
                                runOnUiThread {
                                    if (!closing) result.onSuccess {
                                        toast("Workspace backup restore කළා.")
                                    }.onFailure { toast("Workspace restore error: ${it.message}") }
                                }
                            }
                        }
                        .setNegativeButton("අවලංගු කරන්න") { _, _ -> passphrase.fill('\u0000') }
                        .setOnCancelListener { passphrase.fill('\u0000') }
                        .show()
                }
            }
            REQUEST_PHOTO -> {
                val pending = pendingPhoto ?: return
                pendingPhoto = null
                worker.execute {
                    val result = runCatching {
                        MaintenanceWorkspaceStore.importPhoto(
                            applicationContext,
                            uri,
                            pending.date,
                            pending.powerCar,
                            pending.faultCode,
                            pending.description,
                            username
                        ).also { photo ->
                            MaintenanceWorkspaceStore.submitForApproval(
                                applicationContext,
                                "PHOTO",
                                photo.id,
                                "Photo evidence • ${photo.date} • Car ${photo.powerCar} • ${photo.description}",
                                username
                            )
                        }
                    }
                    runOnUiThread {
                        if (!closing) result.onSuccess {
                            toast("ඡායාරූපය encrypted ලෙස සුරැකුණා. SHA-256: ${it.sha256}")
                        }.onFailure { toast("Photo import error: ${it.message}") }
                    }
                }
            }
            REQUEST_QR_IMAGE -> handleQrImage(uri)
        }
    }

    override fun onDestroy() {
        closing = true
        worker.shutdown()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_USERNAME = "s14.workspace.username"
        const val EXTRA_SUPERVISOR = "s14.workspace.supervisor"
        const val EXTRA_OPEN_KNOWLEDGE = "s14.workspace.open_knowledge"
        private const val REQUEST_WORKSPACE_BACKUP_EXPORT = 6200
        private const val REQUEST_WORKSPACE_REPORT = 6204
        private const val REQUEST_WORKSPACE_BACKUP_IMPORT = 6203
        private const val REQUEST_PHOTO = 6201
        private const val REQUEST_QR_IMAGE = 6202
    }
}
