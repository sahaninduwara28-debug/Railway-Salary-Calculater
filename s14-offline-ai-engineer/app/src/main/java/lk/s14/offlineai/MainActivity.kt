package lk.s14.offlineai

import androidx.fragment.app.FragmentActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import android.Manifest
import android.app.AlertDialog
import android.content.pm.PackageManager
import android.os.Build
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.text.InputType
import java.time.LocalDate
import java.util.UUID
import android.content.Intent
import android.content.ClipboardManager
import android.content.ClipData
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import android.widget.Toast
import android.content.res.ColorStateList
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import java.util.concurrent.Executors
import kotlin.math.sqrt

class MainActivity : FragmentActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var statusView: TextView
    private lateinit var documentsView: TextView
    private lateinit var queryInput: EditText
    private lateinit var resultsView: TextView
    private lateinit var diagramPreviewContainer: LinearLayout
    private val previewBitmaps = mutableListOf<Bitmap>()
    private lateinit var importButton: Button
    private lateinit var searchButton: Button
    private lateinit var modelStatusView: TextView
    private lateinit var modelButton: Button
    private lateinit var modelLoadButton: Button
    private var speechRecognizer: SpeechRecognizer? = null
    private var reauthenticateOnResume = false
    private var openingLocalViewer = false
    private var openingSystemPicker = false
    private var currentAccount: LocalUserAccount? = null
    private var currentCloudIdentity: S14CloudIdentity? = null
    private var selectedMainTab: String = "home"
    private var mainTabSelector: ((String) -> Unit)? = null

    private val ink = Color.rgb(25, 39, 58)
    private val muted = Color.rgb(91, 107, 126)
    private val blue = Color.rgb(25, 83, 145)
    private val page = Color.rgb(244, 247, 251)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        DocumentVault.purgeTemporaryViews(this)
        val identities = runCatching { S14CloudIdentityStore.all(applicationContext) }
            .getOrElse {
                showAccountStorageError(it)
                return
            }
        val identity = identities.values.firstOrNull()
        if (identity == null || identity.pendingApproval || identity.accessToken.isBlank()) {
            openCloudGate()
            return
        }
        val linkedAccount = runCatching { UserAccountStore.all(applicationContext) }
            .getOrElse {
                showAccountStorageError(it)
                return
            }
            .firstOrNull { it.username.equals(identity.username, true) }
        if (linkedAccount == null) {
            openCloudGate()
            return
        }
        showAccountLogin()
    }

    private fun openCloudGate() {
        startActivity(Intent(this, S14CloudGateActivity::class.java))
        finish()
    }

    private fun localRole(serverRole: String): String = when (serverRole.lowercase()) {
        "master_admin" -> LocalUserAccount.ROLE_MASTER_ADMIN
        "supervisor" -> LocalUserAccount.ROLE_SUPERVISOR
        "technician" -> LocalUserAccount.ROLE_TECHNICIAN
        else -> throw IllegalArgumentException("Unsupported S14 server role.")
    }

    private fun authorizeCloudThenBuild(account: LocalUserAccount) {
        val identity = runCatching {
            S14CloudIdentityStore.get(applicationContext, account.username)
        }.getOrNull()
        if (identity == null || identity.pendingApproval || identity.userId.isBlank()) {
            openCloudGate()
            return
        }
        worker.execute {
            val online = runCatching {
                S14CloudApi.authenticate(applicationContext, identity)
            }
            val failure = online.exceptionOrNull()
            // A server-side 4xx denial (for example a revoked device) must never
            // be bypassed by an older offline lease. Network/5xx failures may use
            // the still-valid, signed 72-hour offline lease.
            val explicitServerDenial = failure is S14ApiException &&
                failure.httpStatus in 400..499 && failure.httpStatus != 429
            val authorized = online.getOrNull() ?: identity.takeIf {
                !explicitServerDenial && S14CloudApi.canUseOffline(it)
            }
            if (online.isSuccess) {
                val assigned = runCatching {
                    S14CloudApi.listUserDocuments(applicationContext, online.getOrThrow())
                }.getOrNull()
                if (assigned != null) {
                    S14CloudDocumentCache.pruneAgainstServer(
                        applicationContext,
                        online.getOrThrow(),
                        assigned.optJSONArray("documents") ?: org.json.JSONArray()
                    )
                } else {
                    S14CloudDocumentCache.pruneExpired(applicationContext)
                }
            } else {
                S14CloudDocumentCache.pruneExpired(applicationContext)
            }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (authorized == null) {
                    val message = failure?.message
                        ?: "Cloud access lease එක කල් ඉකුත් වී ඇත. නැවත අන්තර්ජාලය හරහා sign in වන්න."
                    resultsViewOrToast("S14 Cloud authorization අසාර්ථකයි: $message")
                    showAccountLogin()
                    return@runOnUiThread
                }
                currentCloudIdentity = authorized
                runCatching {
                    UserAccountStore.setServerRole(
                        applicationContext,
                        account.username,
                        localRole(authorized.role)
                    )
                }.onFailure {
                    resultsViewOrToast("Server role update failed: ${it.message}")
                    return@runOnUiThread
                }
                currentAccount = UserAccountStore.all(applicationContext)
                    .firstOrNull { it.username.equals(account.username, true) }
                buildMainScreen()
                if (online.isFailure) {
                    statusView.text = "●  OFFLINE  •  signed 72-hour lease active"
                }
            }
        }
    }

    override fun onBackPressed() {
        // Android Back returns to Home before leaving the signed-in app.
        if (selectedMainTab != "home") {
            mainTabSelector?.invoke("home")
            return
        }
        super.onBackPressed()
    }
    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!openingLocalViewer && currentAccount != null) {
            reauthenticateOnResume = true
        }
    }

    override fun onResume() {
        super.onResume()
        if (openingLocalViewer) openingLocalViewer = false
        if (openingSystemPicker) {
            openingSystemPicker = false
            reauthenticateOnResume = false
            return
        }
        if (reauthenticateOnResume && !isFinishing) {
            reauthenticateOnResume = false
            currentAccount = null
            showAccountLogin()
        }
    }

    private fun buildMainScreen() {
        val isSupervisor = currentAccount?.isSupervisor == true
        window.statusBarColor = page
        window.navigationBarColor = page
        window.decorView.systemUiVisibility =
            android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
            android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        fun newPage(): LinearLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(8), 0, dp(16))
        }

        var selectTab: (String) -> Unit = { }
        val pages = linkedMapOf(
            "home" to newPage(),
            "manuals" to newPage(),
            "diagnosis" to newPage(),
            "maintenance" to newPage(),
            "cloud" to newPage(),
            "settings" to newPage()
        )

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(16), dp(18), dp(12))
            setBackgroundColor(page)
        }

        val header = card().apply {
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(20), dp(20), dp(20), dp(18))
        }
        header.addView(label("SRI LANKA RAILWAYS  •  S14", 12, blue, true).apply {
            gravity = Gravity.CENTER
            letterSpacing = 0.08f
        })
        header.addView(gap(7))
        header.addView(label("S14 AI Maintenance Engineer", 22, ink, true).apply {
            gravity = Gravity.CENTER
            maxLines = 2
            textAlignment = TextView.TEXT_ALIGNMENT_CENTER
        })
        header.addView(gap(5))
        header.addView(label("Offline maintenance knowledge", 13, muted).apply {
            gravity = Gravity.CENTER
        })
        root.addView(header, fullWidth())

        currentAccount?.let { account ->
            root.addView(gap(8))
            val accountCard = card().apply {
                setPadding(dp(14), dp(10), dp(14), dp(10))
            }
            accountCard.addView(label(
                "SIGNED IN  •  " + account.username + "  •  " + account.roleLabel.uppercase(),
                11, blue, true
            ))
            root.addView(accountCard, fullWidth())
        }

        root.addView(gap(8))
        val statusCard = card().apply {
            setBackground(rounded(Color.rgb(231, 244, 236), 14))
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }
        statusView = label("●  LOCAL VAULT READY  •  OFFLINE CAPABLE", 12,
            Color.rgb(31, 105, 68), true)
        statusCard.addView(statusView)
        root.addView(statusCard, fullWidth())
        root.addView(gap(6))

        val homePage = pages.getValue("home")
        val manualsPage = pages.getValue("manuals")
        val diagnosisPage = pages.getValue("diagnosis")
        val maintenancePage = pages.getValue("maintenance")
        val cloudPage = pages.getValue("cloud")
        val settingsPage = pages.getValue("settings")

        // HOME: only a short overview and clear shortcuts.
        val homeCard = card()
        homeCard.addView(sectionHeading("S14 Dashboard", "QUICK ACCESS"))
        homeCard.addView(gap(8))
        homeCard.addView(label(
            "වැඩ කොටස අනුව පහළ tabs භාවිතා කරන්න. සියලුම tools එකම තිරයක පිරී නොපෙනෙන ලෙස කොටස් කර ඇත.",
            14, muted
        ))
        homeCard.addView(gap(12))
        homeCard.addView(toolRow("📘 Manuals", { selectTab("manuals") },
            "🔎 Diagnosis", { selectTab("diagnosis") }))
        homeCard.addView(toolRow("🛠 Maintenance", { selectTab("maintenance") },
            "☁ Cloud", { selectTab("cloud") }))
        homeCard.addView(toolRow("⚙ Settings", { selectTab("settings") },
            "About S14", { showAboutUs() }))
        homePage.addView(homeCard, fullWidth())

        // MANUALS: import, browse and remove approved PDF manuals.
        val manualsCard = card()
        manualsCard.addView(sectionHeading("Your S14 manuals", "PDF LIBRARY"))
        manualsCard.addView(gap(8))
        documentsView = label("No manuals imported yet.", 14, muted)
        documentsView.setLineSpacing(dp(4).toFloat(), 1f)
        manualsCard.addView(documentsView, fullWidth())
        manualsCard.addView(gap(12))
        importButton = actionButton(
            if (isSupervisor) "＋  Import S14 PDF manuals"
            else "Manual import — Supervisorට පමණයි"
        )
        importButton.isEnabled = isSupervisor
        importButton.setOnClickListener { openPdfPicker() }
        manualsCard.addView(importButton, fullWidth())
        manualsPage.addView(manualsCard, fullWidth())

        manualsPage.addView(gap(12))
        val manualTools = card()
        manualTools.addView(sectionHeading("Manual controls", "PDF TOOLS"))
        manualTools.addView(gap(8))
        if (isSupervisor) {
            manualTools.addView(toolRow("Manual පිටු බලන්න", { openManualPicker() },
                "Manual ඉවත් කරන්න", { removeManualPicker() }))
        } else {
            manualTools.addView(actionButton("Manual පිටු බලන්න").apply {
                setOnClickListener { openManualPicker() }
            }, fullWidth())
        }
        manualsPage.addView(manualTools, fullWidth())

        // DIAGNOSIS: fault codes, guided diagnosis, AI model and evidence search.
        val diagnosisTools = card()
        diagnosisTools.addView(sectionHeading("දෝෂ විශ්ලේෂණ මෙවලම්", "DIAGNOSIS"))
        diagnosisTools.addView(gap(8))
        diagnosisTools.addView(toolRow("Fault Code ලැයිස්තුව", { browseFaultCodes() },
            "Guided Diagnosis", { startGuidedDiagnosis() }))
        diagnosisTools.addView(toolRow("Voice Input (offline)", { startOfflineVoiceInput() },
            "Manual search", {
                selectTab("diagnosis")
                queryInput.requestFocus()
            }))
        diagnosisPage.addView(diagnosisTools, fullWidth())

        val searchCard = card()
        searchCard.addView(sectionHeading("S14 දෝෂය විශ්ලේෂණය කරන්න", "MANUAL SEARCH"))
        searchCard.addView(gap(6))
        searchCard.addView(label(
            "දෝෂ ලක්ෂණය හෝ Alarm code එක සිංහලෙන් හෝ English වලින් ලියන්න.",
            13, muted
        ))
        diagnosisPage.addView(gap(12))
        diagnosisPage.addView(searchCard, fullWidth())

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
        searchPanel.addView(gap(10))
        searchButton = actionButton("සිංහලෙන් විශ්ලේෂණය කරන්න")
        searchButton.setOnClickListener { searchLocalKnowledge() }
        searchPanel.addView(searchButton, fullWidth())
        diagnosisPage.addView(searchPanel, fullWidth())

        val resultsCard = card()
        resultsCard.addView(sectionHeading("දෝෂ විශ්ලේෂණය", "MANUAL EVIDENCE"))
        resultsCard.addView(gap(8))
        resultsView = label(
            "ඔබගේ ප්‍රශ්නයට අදාළ Manual සාක්ෂි සහ සිංහල පැහැදිලි කිරීම මෙහි පෙන්වයි.",
            14, muted
        )
        resultsView.setLineSpacing(dp(4).toFloat(), 1f)
        resultsCard.addView(resultsView, fullWidth())
        diagramPreviewContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        resultsCard.addView(diagramPreviewContainer, fullWidth())
        diagnosisPage.addView(gap(12))
        diagnosisPage.addView(resultsCard, fullWidth())


        val modelCard = card()
        modelCard.addView(sectionHeading("Offline AI model", "GGUF MODEL"))
        modelCard.addView(gap(8))
        modelStatusView = label("AI model එක තවම import කරලා නැහැ.", 13, muted)
        modelStatusView.setLineSpacing(dp(3).toFloat(), 1f)
        modelCard.addView(modelStatusView, fullWidth())
        modelCard.addView(gap(10))
        modelButton = actionButton(
            if (isSupervisor) "＋  Import GGUF AI model"
            else "GGUF import — Supervisorට පමණයි"
        )
        modelButton.isEnabled = isSupervisor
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
        diagnosisPage.addView(gap(12))
        diagnosisPage.addView(modelCard, fullWidth())

        // MAINTENANCE: work records, knowledge tools and reports.
        val maintenanceTools = card()
        maintenanceTools.addView(sectionHeading("නඩත්තු සහ දැනුම", "WORKSPACE"))
        maintenanceTools.addView(gap(8))
        maintenanceTools.addView(toolRow("Maintenance සටහන්", { showMaintenanceMenu() },
            "Dictionary", { showDictionary() }))
        maintenanceTools.addView(toolRow("Maintenance Workspace", { openMaintenanceWorkspace() },
            "Knowledge Links", { openMaintenanceWorkspace(openKnowledge = true) }))
        if (isSupervisor) {
            maintenanceTools.addView(toolRow("PDF Report", { exportMaintenancePdf() },
                "Encrypted Backup", { showBackupMenu() }))
        } else {
            maintenanceTools.addView(actionButton("Maintenance History").apply {
                setOnClickListener { showMaintenanceHistory() }
            }, fullWidth())
        }
        maintenancePage.addView(maintenanceTools, fullWidth())

        // CLOUD: online account/device management and encrypted manual distribution.
        val cloudTools = card()
        cloudTools.addView(sectionHeading("S14 Cloud", "ACCESS CONTROL"))
        cloudTools.addView(gap(8))
        if (isSupervisor) {
            cloudTools.addView(actionButton("⏳  Pending device approvals").apply {
                setOnClickListener { managePendingDeviceApprovals() }
            }, fullWidth())
            cloudTools.addView(gap(8))
            cloudTools.addView(actionButton("✉  Manage invitations").apply {
                setOnClickListener { manageCloudInvitations() }
            }, fullWidth())
            cloudTools.addView(gap(8))
            cloudTools.addView(toolRow("Cloud users / devices", { manageCloudAccess() },
                "Invite S14 user", { showCreateAccountDialog() }))
            cloudTools.addView(toolRow("Share encrypted manual", { shareManualToDevices() },
                "Cloud documents", { manageCloudDocuments() }))
        } else {
            cloudTools.addView(toolRow("Sync assigned manuals", { syncAssignedDocuments() },
                "Cloud access status", { showCloudAccessStatus() }))
        }
        cloudPage.addView(cloudTools, fullWidth())

        // SETTINGS: security, privacy, OCR and app information.
        val settingsTools = card()
        settingsTools.addView(sectionHeading("App Settings", "SECURITY & PREFERENCES"))
        settingsTools.addView(gap(8))
        settingsTools.addView(toolRow("PIN වෙනස් කරන්න", { changeAppPin() },
            "Privacy විස්තර", { showPrivacyNotes() }))
        if (isSupervisor) {
            settingsTools.addView(toolRow("Biometric login", { toggleBiometricLogin() },
                "Local accounts", { manageUserAccounts() }))
            settingsTools.addView(toolRow("Sinhala OCR Model import", { openSinhalaOcrPicker() },
                "OCR තත්ත්වය", { showSinhalaOcrStatus() }))
        } else {
            settingsTools.addView(toolRow("Biometric login", { toggleBiometricLogin() },
                "OCR තත්ත්වය", { showSinhalaOcrStatus() }))
        }
        settingsTools.addView(toolRow("About S14", { showAboutUs() },
            "Switch account", { switchAccount() }))
        settingsPage.addView(settingsTools, fullWidth())

        val privacyCard = card().apply {
            setBackground(rounded(Color.rgb(235, 240, 247), 14))
        }
        privacyCard.addView(label("PRIVATE DOCUMENTS & PRIVACY", 12, ink, true))
        privacyCard.addView(gap(6))
        privacyCard.addView(label(
            "Imported PDFs and extracted text are encrypted on this phone. Internet access is used only for Cloud sign-in, device approval and encrypted document sync. Local PDF viewing, OCR, search and AI operate on this phone. Diagram previews are original PDF pages; local AI reads OCR/text only and does not visually inspect drawing pixels. Always verify wire labels against the original drawing and approved railway procedures.",
            12, muted
        ))
        settingsPage.addView(gap(12))
        settingsPage.addView(privacyCard, fullWidth())

        val pageHost = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            pages.forEach { (_, pageView) ->
                pageView.visibility = android.view.View.GONE
                addView(pageView, fullWidth())
            }
        }
        root.addView(pageHost, fullWidth())

        val scroll = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            addView(root, android.view.ViewGroup.LayoutParams(
                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.WRAP_CONTENT
            ))
        }

        val navBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(dp(6), dp(6), dp(6), dp(6))
            background = glassSurface(20)
            elevation = dp(8).toFloat()
        }
        val navCaptions = linkedMapOf(
            "home" to "⌂\nHome",
            "manuals" to "▤\nManuals",
            "diagnosis" to "⌕\nDiagnose",
            "maintenance" to "⚒\nMaintain",
            "cloud" to "☁\nCloud",
            "settings" to "⚙\nSettings"
        )
        val navViews = linkedMapOf<String, TextView>()
        selectTab = { selected ->
            pages.forEach { (key, pageView) ->
                pageView.visibility = if (key == selected) android.view.View.VISIBLE else android.view.View.GONE
            }
            navViews.forEach { (key, item) ->
                val active = key == selected
                item.setTextColor(if (active) blue else muted)
                item.typeface = Typeface.create(Typeface.DEFAULT, if (active) Typeface.BOLD else Typeface.NORMAL)
                item.background = if (active) rounded(Color.rgb(224, 236, 249), 14)
                    else android.graphics.drawable.ColorDrawable(Color.TRANSPARENT)
            }
            selectedMainTab = selected
            scroll.smoothScrollTo(0, 0)
        }
        mainTabSelector = selectTab
        navCaptions.forEach { (key, caption) ->
            val item = TextView(this).apply {
                text = caption
                textSize = 10f
                gravity = Gravity.CENTER
                textAlignment = TextView.TEXT_ALIGNMENT_CENTER
                maxLines = 2
                includeFontPadding = false
                contentDescription = caption.replace("\n", " ") + " tab"
                setPadding(dp(2), dp(8), dp(2), dp(8))
                isClickable = true
                isFocusable = true
                setOnClickListener { selectTab(key) }
            }
            navViews[key] = item
            navBar.addView(item, LinearLayout.LayoutParams(0, dp(58), 1f))
        }

        val screen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(page)
            addView(scroll, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
            ))
            addView(navBar, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                setMargins(dp(10), dp(4), dp(10), dp(8))
            })
            setOnApplyWindowInsetsListener { view, insets ->
                view.setPadding(0, insets.systemWindowInsetTop, 0, insets.systemWindowInsetBottom)
                insets
            }
        }
        setContentView(screen)
        selectTab("home")
        refreshDocuments()
        refreshModelStatus()
    }

    /**
     * Frosted, layered surface inspired by Liquid Glass.
     * Keeps S14's original light/navy/blue palette instead of replacing it.
     */
    private fun glassSurface(radiusDp: Int = 22): GradientDrawable =
        GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(
                Color.argb(249, 255, 255, 255),
                Color.argb(239, 250, 252, 255),
                Color.argb(229, 235, 243, 252)
            )
        ).apply {
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(1), Color.argb(220, 255, 255, 255))
        }

    private fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(17), dp(17), dp(17), dp(17))
        background = glassSurface()
        clipToOutline = true
        elevation = dp(6).toFloat()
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
        val buttonFace = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(
                Color.rgb(43, 104, 164),
                blue,
                Color.rgb(19, 67, 122)
            )
        ).apply {
            cornerRadius = dp(18).toFloat()
            setStroke(dp(1), Color.argb(135, 255, 255, 255))
        }
        backgroundTintList = null
        background = android.graphics.drawable.RippleDrawable(
            ColorStateList.valueOf(Color.argb(48, 255, 255, 255)),
            buttonFace,
            null
        )
        minHeight = dp(52)
        setPadding(dp(16), dp(10), dp(16), dp(10))
        elevation = dp(2).toFloat()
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
        if (!requireSupervisor("GGUF model import")) return
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/octet-stream"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(
                "application/octet-stream", "application/gzip", "application/x-gguf", "*/*"
            ))
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        openingSystemPicker = true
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

    private fun openSinhalaOcrPicker() {
        if (!requireSupervisor("Sinhala OCR model import")) return
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(
                "application/octet-stream", "application/x-traineddata", "*/*"
            ))
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        openingSystemPicker = true
        startActivityForResult(intent, REQUEST_SINHALA_OCR)
    }

    private fun showSinhalaOcrStatus() {
        val ready = SinhalaOcrModelVault.isAvailable(this)
        val message = if (ready) {
            "Sinhala OCR model එක මෙම දුරකථනයේ private storage එකේ ඇත. ඊළඟට import කරන scanned PDF පිටු සඳහා Sinhala OCR ද උත්සාහ කරයි. දැනටමත් import කළ PDF නැවත import කළ යුතුයි."
        } else {
            "Sinhala OCR model එක තවම import කරලා නැහැ. sin.traineddata file එකක් Import කරන්න. එය නැති විට දැනට තිබෙන Latin OCR පමණක් භාවිතා කරයි."
        }
        AlertDialog.Builder(this)
            .setTitle(if (ready) "Sinhala OCR සූදානම්" else "Sinhala OCR model නැහැ")
            .setMessage(message)
            .setPositiveButton("හරි", null)
            .show()
    }

    private fun openPdfPicker() {
        if (!requireSupervisor("Manual import")) return
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/pdf"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        openingSystemPicker = true
        startActivityForResult(intent, REQUEST_PDF)
    }

    @Deprecated("Handled for broad Android compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data == null) return

        if (requestCode == REQUEST_SINHALA_OCR) {
            val uri = data.data ?: return
            statusView.text = "●  IMPORTING SINHALA OCR MODEL"
            worker.execute {
                val result = runCatching {
                    SinhalaOcrModelVault.importModel(applicationContext, uri)
                }
                runOnUiThread {
                    result.onSuccess { bytes ->
                        statusView.text = "●  SINHALA OCR MODEL READY  •  " +
                            ModelVault.formatSize(bytes)
                        showSinhalaOcrStatus()
                    }.onFailure { error ->
                        statusView.text = "●  SINHALA OCR MODEL IMPORT FAILED"
                        resultsView.text = error.message ?: "Sinhala OCR model import failed."
                    }
                }
            }
            return
        }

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

        if (requestCode == REQUEST_REPORT_EXPORT) {
            val uri = data.data ?: return
            runCatching { MaintenancePdfReport.write(applicationContext, uri) }
                .onSuccess { statusView.text = "●  PDF REPORT EXPORTED" }
                .onFailure { resultsView.text = "PDF report error: " + (it.message ?: "unknown error") }
            return
        }
        if (requestCode == REQUEST_BACKUP_EXPORT) {
            val uri = data.data ?: return
            askPassphrase("Encrypted Backup එකට Password එකක් දෙන්න") { passphrase ->
                worker.execute {
                    val result = runCatching {
                        MaintenanceStore.exportEncryptedBackup(applicationContext, uri, passphrase)
                    }
                    runOnUiThread {
                        result.onSuccess { statusView.text = "●  ENCRYPTED BACKUP CREATED" }
                            .onFailure { resultsView.text = "Backup error: " + (it.message ?: "unknown error") }
                    }
                }
            }
            return
        }
        if (requestCode == REQUEST_BACKUP_IMPORT) {
            val uri = data.data ?: return
            askPassphrase("Backup එක decrypt කිරීමට Password එක ඇතුළත් කරන්න") { passphrase ->
                worker.execute {
                    val result = runCatching {
                        MaintenanceStore.restoreEncryptedBackup(applicationContext, uri, passphrase)
                    }
                    runOnUiThread {
                        result.onSuccess {
                            statusView.text = "●  BACKUP RESTORED"
                            showMaintenanceHistory()
                        }.onFailure {
                            resultsView.text = "Restore error: " + (it.message ?: "wrong password or damaged file")
                        }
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
                val name = runCatching { displayName(uri) }
                    .getOrDefault("S14 manual.pdf")
                try {
                    PdfIngestor(applicationContext).importPdf(uri, name)
                    imported++
                    val completed = imported
                    runOnUiThread {
                        if (!isFinishing && !isDestroyed) {
                            statusView.text = "●  IMPORTING  •  Indexed $completed of ${selected.size}"
                        }
                    }
                } catch (error: Exception) {
                    errors += "$name: ${error.message ?: "Import failed"}"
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
        runCatching { S14CloudDocumentCache.pruneExpired(applicationContext) }
        val docs = runCatching { DocumentVault.documents(this) }.getOrDefault(emptyList())
        documentsView.text = if (docs.isEmpty()) {
            "No manuals imported yet. Import your approved S14 PDF documents below."
        } else {
            "Encrypted local manuals (${docs.size})\n" +
                docs.joinToString("\n") { "•  ${it.name}  ·  ${it.pageCount} pages" }
        }
    }

    private fun toolRow(
        leftTitle: String,
        leftAction: () -> Unit,
        rightTitle: String,
        rightAction: () -> Unit
    ): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        val left = actionButton(leftTitle).apply {
            textSize = 12f
            gravity = Gravity.CENTER
            textAlignment = TextView.TEXT_ALIGNMENT_CENTER
            maxLines = 2
            ellipsize = android.text.TextUtils.TruncateAt.END
            setPadding(dp(6), dp(4), dp(6), dp(4))
            setOnClickListener { leftAction() }
        }
        val right = actionButton(rightTitle).apply {
            textSize = 12f
            gravity = Gravity.CENTER
            textAlignment = TextView.TEXT_ALIGNMENT_CENTER
            maxLines = 2
            ellipsize = android.text.TextUtils.TruncateAt.END
            setPadding(dp(6), dp(4), dp(6), dp(4))
            setOnClickListener { rightAction() }
        }
        // Allow two-line Sinhala/English labels without clipping on compact phones.
        addView(left, LinearLayout.LayoutParams(0, dp(56), 1f).apply { marginEnd = dp(5) })
        addView(right, LinearLayout.LayoutParams(0, dp(56), 1f).apply { marginStart = dp(5) })
    }

    private fun pinInput(hintText: String): EditText = EditText(this).apply {
        hint = hintText
        inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        setSingleLine(true)
        textSize = 18f
    }

    private fun showPinSetup() {
        val first = pinInput("අංක 6ක් හෝ වැඩි PIN එකක්")
        AlertDialog.Builder(this)
            .setTitle("S14 Supervisor account")
            .setMessage("පළමු Supervisor account එක සඳහා PIN එකක් සකස් කරන්න. පසුව Supervisor විසින් Technician accounts එකතු කළ හැකියි.")
            .setView(first)
            .setCancelable(false)
            .setPositiveButton("ඊළඟ") { _, _ ->
                val pin = first.text.toString().toCharArray()
                if (pin.size < 6 || pin.any { !it.isDigit() }) {
                    pin.fill('\u0000')
                    resultsViewOrToast("PIN එක අංක 6ක් හෝ වැඩි විය යුතුයි.")
                    showPinSetup()
                } else {
                    val confirm = pinInput("PIN එක නැවත ඇතුළත් කරන්න")
                    AlertDialog.Builder(this)
                        .setTitle("PIN තහවුරු කරන්න")
                        .setView(confirm)
                        .setCancelable(false)
                        .setPositiveButton("සුරකින්න") { _, _ ->
                            val second = confirm.text.toString().toCharArray()
                            if (!pin.contentEquals(second)) {
                                pin.fill('\u0000')
                                second.fill('\u0000')
                                resultsViewOrToast("PIN දෙක සමාන නැහැ.")
                                showPinSetup()
                            } else {
                                val created = runCatching {
                                    // Keep the old verifier as a one-time migration fallback.
                                    AppLock.setPin(this, pin.copyOf())
                                    UserAccountStore.create(
                                        applicationContext,
                                        "Supervisor",
                                        LocalUserAccount.ROLE_SUPERVISOR,
                                        pin.copyOf()
                                    )
                                }
                                pin.fill('\u0000')
                                second.fill('\u0000')
                                created.onSuccess {
                                    currentAccount = it
                                    buildMainScreen()
                                }.onFailure {
                                    resultsViewOrToast(it.message ?: "Account setup error")
                                    showPinSetup()
                                }
                            }
                        }
                        .setNegativeButton("අවලංගු කරන්න") { _, _ ->
                            pin.fill('\u0000')
                            finish()
                        }
                        .show()
                }
            }
            .setNegativeButton("අවලංගු කරන්න") { _, _ ->
                finish()
            }
            .show()
    }

    /** One-time migration from the previous single-PIN build without clearing the encrypted manual vault. */
    private fun showPinVerification() {
        val field = pinInput("දැනට භාවිතා කරන S14 PIN එක")
        AlertDialog.Builder(this)
            .setTitle("S14 account migration")
            .setMessage("පැරණි PIN එක තහවුරු කළ පසු එය පළමු Supervisor account එකට මාරු කරයි. Manuals සහ Maintenance දත්ත මකා නොදමයි.")
            .setView(field)
            .setCancelable(false)
            .setPositiveButton("තහවුරු කරන්න") { _, _ ->
                val entered = field.text.toString()
                val valid = runCatching { AppLock.verify(this, entered.toCharArray()) }
                    .getOrDefault(false)
                if (!valid) {
                    resultsViewOrToast("PIN එක වැරදියි.")
                    showPinVerification()
                } else {
                    val created = runCatching {
                        UserAccountStore.create(
                            applicationContext,
                            "Supervisor",
                            LocalUserAccount.ROLE_SUPERVISOR,
                            entered.toCharArray()
                        )
                    }
                    created.onSuccess {
                        currentAccount = it
                        buildMainScreen()
                    }.onFailure {
                        resultsViewOrToast("Account migration අසාර්ථකයි: " + (it.message ?: "unknown error"))
                        showPinVerification()
                    }
                }
            }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .show()
    }

    private fun showAccountStorageError(error: Throwable) {
        AlertDialog.Builder(this)
            .setTitle("S14 User Account Error")
            .setMessage(
                "ආරක්ෂිත User Account ගොනුව කියවිය නොහැක. Manuals හෝ encrypted records මකා නැහැ. " +
                    "App data clear කිරීම හෝ app uninstall කිරීම නොකරන්න.\n\n" +
                    (error.message ?: "Unknown account storage error")
            )
            .setPositiveButton("නැවත උත්සාහ කරන්න") { _, _ ->
                runCatching { UserAccountStore.all(applicationContext) }
                    .onSuccess { accounts ->
                        if (accounts.isEmpty()) {
                            openCloudGate()
                        } else {
                            showAccountLogin()
                        }
                    }
                    .onFailure { showAccountStorageError(it) }
            }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .setCancelable(false)
            .show()
    }

    private fun showAccountLogin() {
        val cloudIdentity = runCatching {
            S14CloudIdentityStore.all(applicationContext).values.firstOrNull()
        }.getOrNull()
        if (cloudIdentity == null || cloudIdentity.pendingApproval) {
            openCloudGate()
            return
        }
        val accounts = try {
            UserAccountStore.all(applicationContext)
                .filter { it.username.equals(cloudIdentity.username, true) }
        } catch (error: Exception) {
            showAccountStorageError(error)
            return
        }

        if (accounts.isEmpty()) {
            openCloudGate()
            return
        }

        currentAccount = null
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), dp(12))
            setBackgroundColor(Color.WHITE)
        }

        val heading = TextView(this).apply {
            text = "ඔබගේ S14 account එක තෝරන්න"
            textSize = 16f
            setTextColor(ink)
            setTypeface(typeface, Typeface.BOLD)
            setPadding(0, dp(4), 0, dp(10))
        }
        panel.addView(heading)

        if (accounts.size > 1) {
            val sharedDeviceNote = TextView(this).apply {
                text = "Shared device: එක් එක් සේවකයා තමන්ගේ වෙනම PIN එක භාවිතා කරන්න. Fingerprint එකෙන් සේවකයා හඳුනාගත නොහැක."
                textSize = 12f
                setTextColor(muted)
                setPadding(0, 0, 0, dp(10))
            }
            panel.addView(sharedDeviceNote)
        } else {
            panel.addView(TextView(this).apply {
                text = "පහත account button එක තෝරන්න."
                textSize = 13f
                setTextColor(muted)
                setPadding(0, 0, 0, dp(10))
            })
        }

        val dialog = AlertDialog.Builder(this)
            .setTitle("S14 — User Login")
            .setView(ScrollView(this).apply {
                isFillViewport = true
                addView(panel, LinearLayout.LayoutParams(-1, -2))
            })
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .setCancelable(false)
            .create()

        accounts.forEachIndexed { index, account ->
            val safeName = account.username.ifBlank { "Account ${index + 1}" }
            val label = "$safeName  •  ${account.roleLabel}" +
                if (account.biometricEnabled && accounts.size == 1) "  •  Biometric" else "  •  PIN"

            val selector = Button(this).apply {
                text = label
                isAllCaps = false
                textSize = 15f
                setTextColor(ink)
                minHeight = dp(52)
                setPadding(dp(12), dp(8), dp(12), dp(8))
                setOnClickListener {
                    dialog.dismiss()
                    if (accounts.size == 1 && account.biometricEnabled) {
                        authenticateWithBiometric(account, forEnrollment = false)
                    } else {
                        promptAccountPin(account)
                    }
                }
            }
            panel.addView(selector, LinearLayout.LayoutParams(-1, -2).apply {
                bottomMargin = dp(8)
            })
        }

        val count = TextView(this).apply {
            text = "මෙම දුරකථනයේ සුරැකි accounts: ${accounts.size}"
            textSize = 11f
            setTextColor(muted)
            setPadding(0, dp(4), 0, 0)
        }
        panel.addView(count)
        dialog.show()
    }

    private fun promptAccountPin(account: LocalUserAccount) {
        val field = pinInput(account.username + " — PIN")
        AlertDialog.Builder(this)
            .setTitle("S14 PIN Login")
            .setMessage(account.roleLabel + " account එකට PIN එක ඇතුළත් කරන්න.")
            .setView(field)
            .setCancelable(false)
            .setPositiveButton("Login") { _, _ ->
                val authenticated = runCatching {
                    UserAccountStore.authenticate(
                        applicationContext,
                        account.username,
                        field.text.toString().toCharArray()
                    )
                }.getOrNull()
                if (authenticated != null) {
                    authorizeCloudThenBuild(authenticated)
                } else {
                    resultsViewOrToast("Username හෝ PIN එක වැරදියි.")
                    showAccountLogin()
                }
            }
            .setNegativeButton("වෙනත් account", null)
            .setNeutralButton("පිටවන්න") { _, _ -> finish() }
            .show()
    }

    private fun biometricAvailable(): Boolean {
        return BiometricManager.from(this).canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG
        ) == BiometricManager.BIOMETRIC_SUCCESS
    }

    private fun authenticateWithBiometric(
        account: LocalUserAccount,
        forEnrollment: Boolean
    ) {
        if (!biometricAvailable()) {
            if (forEnrollment) {
                resultsViewOrToast("මෙම දුරකථනයේ ආරක්ෂිත biometric login එක සූදානම් නැහැ. PIN login භාවිතා කරන්න.")
            } else {
                promptAccountPin(account)
            }
            return
        }
        val prompt = BiometricPrompt(
            this,
            ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    super.onAuthenticationSucceeded(result)
                    if (forEnrollment) {
                        runCatching {
                            UserAccountStore.setBiometricEnabled(applicationContext, account.username, true)
                        }.onSuccess {
                            currentAccount = UserAccountStore.all(applicationContext)
                                .firstOrNull { it.username.equals(account.username, true) }
                            resultsView.text = "Biometric login මෙම account එකට සක්‍රිය කළා."
                        }.onFailure {
                            resultsViewOrToast("Biometric setting save කළ නොහැක: " + (it.message ?: "unknown error"))
                        }
                    } else {
                        authorizeCloudThenBuild(account)
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    super.onAuthenticationError(errorCode, errString)
                    if (forEnrollment) {
                        resultsViewOrToast("Biometric setup අවලංගු වුණා. PIN login දිගටම භාවිතා කළ හැකියි.")
                    } else {
                        promptAccountPin(account)
                    }
                }

                override fun onAuthenticationFailed() {
                    super.onAuthenticationFailed()
                }
            }
        )
        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle(if (forEnrollment) "Biometric login සක්‍රිය කරන්න" else "S14 biometric login")
            .setSubtitle(account.username + " — " + account.roleLabel)
            .setNegativeButtonText("PIN භාවිතා කරන්න")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .build()
        prompt.authenticate(promptInfo)
    }

    private fun toggleBiometricLogin() {
        val account = currentAccount ?: return
        val accountCount = runCatching { UserAccountStore.all(this).size }.getOrDefault(2)
        if (accountCount > 1 && !account.biometricEnabled) {
            resultsViewOrToast(
                "Shared phone එකක Android biometric එකෙන් fingerprint එක කුමන සේවකයාගේද කියලා වෙන්කර හඳුනාගත නොහැක. User accounts කිහිපයක් ඇති විට වෙන වෙනම PIN භාවිතා කිරීම අනිවාර්යයි."
            )
            return
        }
        if (account.biometricEnabled) {
            AlertDialog.Builder(this)
                .setTitle("Biometric login අක්‍රිය කරන්නද?")
                .setMessage("මෙම account එකට ඊළඟ login අවස්ථාවේ PIN එක භාවිතා කළ හැකියි.")
                .setPositiveButton("අක්‍රිය කරන්න") { _, _ ->
                    runCatching {
                        UserAccountStore.setBiometricEnabled(this, account.username, false)
                    }.onSuccess {
                        currentAccount = UserAccountStore.all(this)
                            .firstOrNull { it.username.equals(account.username, true) }
                        resultsView.text = "Biometric login අක්‍රිය කළා."
                    }.onFailure {
                        resultsViewOrToast(it.message ?: "Biometric setting update failed.")
                    }
                }
                .setNegativeButton("නැහැ", null)
                .show()
        } else {
            authenticateWithBiometric(account, forEnrollment = true)
        }
    }

    private fun manageUserAccounts() {
        if (!requireSupervisor("User accounts වෙනස් කිරීම")) return
        val accounts = runCatching { UserAccountStore.all(this) }.getOrDefault(emptyList())
        val labels = accounts.map { it.username + " — " + it.roleLabel }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Local User Accounts")
            .setItems(labels) { _, which ->
                val user = accounts[which]
                AlertDialog.Builder(this)
                    .setTitle(user.username)
                    .setMessage("Role: " + user.roleLabel + "\\nBiometric: " +
                        if (user.biometricEnabled) "Enabled" else "Disabled")
                    .setPositiveButton("හරි", null)
                    .show()
            }
            .setPositiveButton("නව account එකක්") { _, _ -> showCreateAccountDialog() }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun cloudIdentityOrGate(): S14CloudIdentity? {
        currentCloudIdentity?.let { return it }
        val identity = runCatching {
            S14CloudIdentityStore.all(applicationContext).values.firstOrNull()
        }.getOrNull()
        if (identity == null || identity.pendingApproval || identity.accessToken.isBlank()) {
            openCloudGate()
            return null
        }
        currentCloudIdentity = identity
        return identity
    }

    private fun showCloudAccessStatus() {
        val identity = cloudIdentityOrGate() ?: return
        val message = buildString {
            append("Cloud account: ").append(identity.username).append("\n")
            append("Role: ").append(identity.role).append("\n")
            append("Device: …").append(identity.deviceId.takeLast(8)).append("\n")
            append("Offline access lease: ")
            append(if (S14CloudApi.canUseOffline(identity)) "Valid" else "Expired / unavailable")
            append("\n\nLocal PDFs, OCR, search and AI stay on this phone.")
        }
        AlertDialog.Builder(this)
            .setTitle("S14 Cloud Security")
            .setMessage(message)
            .setPositiveButton("දැන් පරීක්ෂා කරන්න") { _, _ -> authorizeCloudThenBuild(currentAccount ?: return@setPositiveButton) }
            .setNegativeButton("හරි", null)
            .show()
    }

    private fun manageCloudAccess() {
        if (!requireSupervisor("Cloud users සහ devices කළමනාකරණය")) return
        val identity = cloudIdentityOrGate() ?: return
        worker.execute {
            val result = runCatching {
                Triple(
                    S14CloudApi.adminUsers(applicationContext, identity),
                    S14CloudApi.adminDevices(applicationContext, identity),
                    S14CloudApi.adminInvitations(applicationContext, identity)
                )
            }
            runOnUiThread {
                result.onSuccess { (users, devices, invitations) ->
                    AlertDialog.Builder(this)
                        .setTitle("S14 Cloud Administration")
                        .setItems(arrayOf(
                            "Pending device approvals (${pendingDeviceRows(devices).size})",
                            "Invitations (${invitations.optJSONArray("invitations")?.length() ?: 0})",
                            "Users (${users.optJSONArray("users")?.length() ?: 0})",
                            "All devices (${devices.optJSONArray("devices")?.length() ?: 0})",
                            "Create invitation"
                        )) { _, which ->
                            when (which) {
                                0 -> showPendingCloudDevices(devices)
                                1 -> showCloudInvitations(invitations)
                                2 -> showCloudUsers(users)
                                3 -> showCloudDevices(devices)
                                4 -> showCreateAccountDialog()
                            }
                        }
                        .setNegativeButton("වසන්න", null)
                        .show()
                }.onFailure {
                    resultsViewOrToast("Cloud admin data ලබාගත නොහැක: ${it.message}")
                }
            }
        }
    }

    private fun pendingDeviceRows(response: org.json.JSONObject): List<org.json.JSONObject> {
        val devices = response.optJSONArray("devices") ?: org.json.JSONArray()
        return (0 until devices.length())
            .mapNotNull { devices.optJSONObject(it) }
            .filter { it.optString("status") == "PENDING" }
    }

    private fun managePendingDeviceApprovals() {
        if (!requireSupervisor("Pending device approvals")) return
        val identity = cloudIdentityOrGate() ?: return
        worker.execute {
            val result = runCatching {
                S14CloudApi.adminDevices(applicationContext, identity)
            }
            runOnUiThread {
                result.onSuccess { response ->
                    showPendingCloudDevices(response)
                }.onFailure {
                    resultsViewOrToast("Pending approvals ලබාගත නොහැක: ${it.message}")
                }
            }
        }
    }

    private fun showPendingCloudDevices(response: org.json.JSONObject) {
        val rows = pendingDeviceRows(response)
        if (rows.isEmpty()) {
            resultsViewOrToast("දැනට අනුමැතිය බලාපොරොත්තු වන devices නැහැ.")
            return
        }
        val labels = rows.map {
            "${it.optString("username")} • ${it.optString("label")} • ${it.optString("role")} • APPROVAL REQUIRED"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Pending device approvals (${rows.size})")
            .setItems(labels) { _, which -> showCloudDeviceActions(rows[which]) }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun manageCloudInvitations() {
        if (!requireSupervisor("Cloud invitations කළමනාකරණය")) return
        val identity = cloudIdentityOrGate() ?: return
        worker.execute {
            val result = runCatching { S14CloudApi.adminInvitations(applicationContext, identity) }
            runOnUiThread {
                result.onSuccess { showCloudInvitations(it) }
                    .onFailure { resultsViewOrToast("Invitations ලබාගත නොහැක: ${it.message}") }
            }
        }
    }

    private fun showCloudInvitations(response: org.json.JSONObject) {
        val identity = cloudIdentityOrGate() ?: return
        val items = response.optJSONArray("invitations") ?: org.json.JSONArray()
        val rows = (0 until items.length()).mapNotNull { items.optJSONObject(it) }
        if (rows.isEmpty()) {
            resultsViewOrToast("අවලංගු නොකළ invitations හෝ pending requests නැහැ.")
            return
        }
        val labels = rows.map {
            "${it.optString("username")} • ${it.optString("role")} • ${it.optString("status")}"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("S14 Invitations (${rows.size})")
            .setItems(labels) { _, which ->
                val item = rows[which]
                AlertDialog.Builder(this)
                    .setTitle(item.optString("username"))
                    .setMessage("Role: ${item.optString("role")}\\nStatus: ${item.optString("status")}\\nExpires: ${item.optLong("expiresAt")}")
                    .setPositiveButton("Delete invitation") { _, _ ->
                        AlertDialog.Builder(this)
                            .setTitle("Invitation එක delete කරන්නද?")
                            .setMessage("මෙම invitation එක තවදුරටත් භාවිත කළ නොහැක. claim කර ඇති pending device එකක් තිබේ නම් එයත් අවලංගු වේ.")
                            .setPositiveButton("Delete") { _, _ ->
                                worker.execute {
                                    val result = runCatching {
                                        S14CloudApi.cancelInvitation(applicationContext, identity, item.optString("id"))
                                    }
                                    runOnUiThread {
                                        result.onSuccess {
                                            resultsViewOrToast("Invitation එක delete කළා.")
                                            manageCloudInvitations()
                                        }.onFailure {
                                            resultsViewOrToast("Invitation delete අසාර්ථකයි: ${it.message}")
                                        }
                                    }
                                }
                            }
                            .setNegativeButton("අවලංගු කරන්න", null)
                            .show()
                    }
                    .setNegativeButton("වසන්න", null)
                    .show()
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun showCloudUsers(response: org.json.JSONObject) {
        val users = response.optJSONArray("users") ?: org.json.JSONArray()
        if (users.length() == 0) {
            resultsViewOrToast("Cloud users හමු වුණේ නැහැ.")
            return
        }
        val rows = (0 until users.length()).mapNotNull { users.optJSONObject(it) }
        val labels = rows.map {
            "${it.optString("username")}  •  ${it.optString("role")}  •  ${it.optString("status")}"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("S14 Cloud Users")
            .setItems(labels) { _, which -> showCloudUserActions(rows[which]) }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun showCloudUserActions(user: org.json.JSONObject) {
        val identity = cloudIdentityOrGate() ?: return
        val userId = user.optString("id")
        val protected = user.optString("role") == "master_admin" || userId == identity.userId
        val actions = if (protected) {
            arrayOf("Protected account — view only")
        } else {
            arrayOf("Change role", "Disable user")
        }
        AlertDialog.Builder(this)
            .setTitle(user.optString("username"))
            .setMessage("Role: ${user.optString("role")}\nStatus: ${user.optString("status")}")
            .setItems(actions) { _, which ->
                if (protected) return@setItems
                if (which == 0) {
                    val roleOptions = if (identity.role == "master_admin") {
                        arrayOf("Technician", "Supervisor")
                    } else {
                        arrayOf("Technician")
                    }
                    AlertDialog.Builder(this)
                        .setTitle("නව server role එක")
                        .setItems(roleOptions) { _, selected ->
                            val role = if (roleOptions[selected] == "Supervisor") "supervisor" else "technician"
                            worker.execute {
                                val result = runCatching {
                                    S14CloudApi.changeUserRole(applicationContext, identity, userId, role)
                                }
                                runOnUiThread {
                                    result.onSuccess { resultsViewOrToast("Role එක server එකේ update කළා.") }
                                        .onFailure { resultsViewOrToast("Role update අසාර්ථකයි: ${it.message}") }
                                }
                            }
                        }
                        .setNegativeButton("අවලංගු කරන්න", null)
                        .show()
                } else {
                    AlertDialog.Builder(this)
                        .setTitle("User access අක්‍රිය කරන්නද?")
                        .setMessage("මෙම user එකේ sessions සහ devices server එකෙන් revoke කරයි.")
                        .setPositiveButton("අක්‍රිය කරන්න") { _, _ ->
                            worker.execute {
                                val result = runCatching {
                                    S14CloudApi.disableUser(applicationContext, identity, userId)
                                }
                                runOnUiThread {
                                    result.onSuccess { resultsViewOrToast("User access අක්‍රිය කළා.") }
                                        .onFailure { resultsViewOrToast("Disable අසාර්ථකයි: ${it.message}") }
                                }
                            }
                        }
                        .setNegativeButton("නැහැ", null)
                        .show()
                }
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun showCloudDevices(response: org.json.JSONObject) {
        val devices = response.optJSONArray("devices") ?: org.json.JSONArray()
        if (devices.length() == 0) {
            resultsViewOrToast("Registered devices තවම නැහැ.")
            return
        }
        val rows = (0 until devices.length()).mapNotNull { devices.optJSONObject(it) }
        val labels = rows.map {
            val status = it.optString("status")
            val statusLabel = if (status == "PENDING") "⏳ APPROVAL REQUIRED" else status
            "${it.optString("username")} • ${it.optString("label")} • $statusLabel"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("S14 Registered Devices")
            .setItems(labels) { _, which -> showCloudDeviceActions(rows[which]) }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun showCloudDeviceActions(device: org.json.JSONObject) {
        val identity = cloudIdentityOrGate() ?: return
        val id = device.optString("id")
        val pending = device.optString("status") == "PENDING"
        val actions = if (pending) arrayOf("Approve device", "Delete pending request")
            else arrayOf("Revoke device")
        AlertDialog.Builder(this)
            .setTitle(device.optString("label"))
            .setMessage("User: ${device.optString("username")}\\nRole: ${device.optString("role")}\\nStatus: ${device.optString("status")}")
            .setItems(actions) { _, which ->
                if (pending && which == 1) {
                    AlertDialog.Builder(this)
                        .setTitle("Pending request එක ඉවත් කරන්නද?")
                        .setMessage("මෙම device request එක අවලංගු කරයි. අවශ්‍ය නම් පසුව අලුත් invitation එකක් සාදාගත හැක.")
                        .setPositiveButton("ඉවත් කරන්න") { _, _ ->
                            worker.execute {
                                val result = runCatching { S14CloudApi.cancelPendingDevice(applicationContext, identity, id) }
                                runOnUiThread {
                                    result.onSuccess {
                                        resultsViewOrToast("Pending device request එක ඉවත් කළා.")
                                        managePendingDeviceApprovals()
                                    }.onFailure {
                                        resultsViewOrToast("Request ඉවත් කිරීම අසාර්ථකයි: ${it.message}")
                                    }
                                }
                            }
                        }
                        .setNegativeButton("නැහැ", null)
                        .show()
                } else {
                    AlertDialog.Builder(this)
                        .setTitle(if (pending) "Device එක approve කරන්නද?" else "Device access revoke කරන්නද?")
                        .setPositiveButton("තහවුරු කරන්න") { _, _ ->
                            worker.execute {
                                val result = runCatching {
                                    if (pending) S14CloudApi.approveDevice(applicationContext, identity, id)
                                    else S14CloudApi.revokeDevice(applicationContext, identity, id)
                                }
                                runOnUiThread {
                                    result.onSuccess {
                                        resultsViewOrToast(if (pending) "Device එක approve කළා." else "Device එක revoke කළා.")
                                        if (pending) managePendingDeviceApprovals()
                                    }.onFailure {
                                        resultsViewOrToast("Device action අසාර්ථකයි: ${it.message}")
                                    }
                                }
                            }
                        }
                        .setNegativeButton("අවලංගු කරන්න", null)
                        .show()
                }
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun manageCloudDocuments() {
        if (!requireSupervisor("Cloud documents කළමනාකරණය")) return
        val identity = cloudIdentityOrGate() ?: return
        worker.execute {
            val result = runCatching { S14CloudApi.listAdminDocuments(applicationContext, identity) }
            runOnUiThread {
                result.onSuccess { response ->
                    val documents = response.optJSONArray("documents") ?: org.json.JSONArray()
                    if (documents.length() == 0) {
                        resultsViewOrToast("Cloud documents තවම නැහැ.")
                        return@onSuccess
                    }
                    val rows = (0 until documents.length()).mapNotNull { documents.optJSONObject(it) }
                    val labels = rows.map {
                        "${it.optString("name")} • ${it.optString("status")} • assigned ${it.optInt("activeDeviceCount")}"
                    }.toTypedArray()
                    AlertDialog.Builder(this)
                        .setTitle("Cloud Documents")
                        .setItems(labels) { _, which -> showCloudDocumentActions(rows[which]) }
                        .setNegativeButton("වසන්න", null)
                        .show()
                }.onFailure {
                    resultsViewOrToast("Cloud document list ලබාගත නොහැක: ${it.message}")
                }
            }
        }
    }

    private fun showCloudDocumentActions(document: org.json.JSONObject) {
        val identity = cloudIdentityOrGate() ?: return
        val id = document.optString("id")
        AlertDialog.Builder(this)
            .setTitle(document.optString("name"))
            .setItems(arrayOf("Revoke සියලු devices", "Delete encrypted server copy")) { _, which ->
                val title = if (which == 0) "Document access revoke කරන්නද?" else "Server ciphertext මකා දමන්නද?"
                AlertDialog.Builder(this)
                    .setTitle(title)
                    .setMessage("මෙය server access එකට පමණක් බලපායි. දැනටමත් download කර ඇති device එකක lease එක 72 පැය දක්වා වලංගු විය හැකියි.")
                    .setPositiveButton("තහවුරු කරන්න") { _, _ ->
                        worker.execute {
                            val result = runCatching {
                                if (which == 0) S14CloudApi.revokeDocument(applicationContext, identity, id)
                                else S14CloudApi.deleteDocument(applicationContext, identity, id)
                            }
                            runOnUiThread {
                                result.onSuccess { resultsViewOrToast("Cloud document action සාර්ථකයි.") }
                                    .onFailure { resultsViewOrToast("Cloud document action අසාර්ථකයි: ${it.message}") }
                            }
                        }
                    }
                    .setNegativeButton("අවලංගු කරන්න", null)
                    .show()
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun shareManualToDevices() {
        if (!requireSupervisor("රහස්‍ය manual බෙදාහැරීම")) return
        val identity = cloudIdentityOrGate() ?: return
        val manuals = runCatching { DocumentVault.documents(applicationContext) }.getOrDefault(emptyList())
        if (manuals.isEmpty()) {
            resultsViewOrToast("Share කිරීමට local encrypted vault එකේ Manual එකක් නැහැ.")
            return
        }
        val labels = manuals.map { "${it.name} • ${it.pageCount} pages" }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("බෙදාහැරීමට Manual එක තෝරන්න")
            .setItems(labels) { _, which ->
                val selected = manuals[which]
                worker.execute {
                    val result = runCatching {
                        S14CloudApi.documentTargets(applicationContext, identity)
                    }
                    runOnUiThread {
                        result.onSuccess { response ->
                            val targets = response.optJSONArray("devices") ?: org.json.JSONArray()
                            if (targets.length() == 0) {
                                resultsViewOrToast("අනුමත recipient devices නැහැ. මුලින් device approval කරන්න.")
                                return@onSuccess
                            }
                            chooseDocumentRecipients(identity, selected, targets)
                        }.onFailure {
                            resultsViewOrToast("Approved devices ලබාගත නොහැක: ${it.message}")
                        }
                    }
                }
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun chooseDocumentRecipients(
        identity: S14CloudIdentity,
        manual: VaultDocument,
        targets: org.json.JSONArray
    ) {
        val rows = (0 until targets.length()).mapNotNull { targets.optJSONObject(it) }
        if (rows.isEmpty()) {
            resultsViewOrToast("අනුමත recipient devices නැහැ.")
            return
        }
        val labels = rows.map {
            "${it.optString("username")} • ${it.optString("deviceLabel")} • ${it.optString("role")}"
        }.toTypedArray()
        val checked = BooleanArray(rows.size) { true }
        AlertDialog.Builder(this)
            .setTitle("Manual එකට ප්‍රවේශය ලබාදෙන devices")
            .setMultiChoiceItems(labels, checked) { _, which, isChecked -> checked[which] = isChecked }
            .setPositiveButton("Encrypt and share") { _, _ ->
                val recipients = rows.indices.filter { checked[it] }.map { index ->
                    val item = rows[index]
                    S14DocumentRecipient(
                        item.getString("deviceId"),
                        item.getJSONObject("encryptionPublicJwk")
                    )
                }
                if (recipients.isEmpty()) {
                    resultsViewOrToast("අවම වශයෙන් device එකක් තෝරන්න.")
                    return@setPositiveButton
                }
                uploadEncryptedManual(identity, manual, recipients)
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun uploadEncryptedManual(
        identity: S14CloudIdentity,
        manual: VaultDocument,
        recipients: List<S14DocumentRecipient>
    ) {
        statusView.text = "●  ENCRYPTING MANUAL FOR APPROVED DEVICES"
        worker.execute {
            var plainPdf: java.io.File? = null
            var encryptedFile: java.io.File? = null
            var encryptedBytes: ByteArray? = null
            val result = runCatching {
                plainPdf = DocumentVault.decryptPdfToCache(applicationContext, manual.id)
                val documentId = UUID.randomUUID().toString()
                encryptedFile = java.io.File(cacheDir, "s14-share-$documentId.s14")
                val packageData = S14DocumentCrypto.encryptForDevices(
                    applicationContext,
                    plainPdf!!,
                    encryptedFile!!,
                    identity.organizationId,
                    documentId,
                    recipients
                )
                val envelopeArray = org.json.JSONArray()
                packageData.envelopesByDevice.forEach { (deviceId, envelope) ->
                    envelopeArray.put(org.json.JSONObject().put("deviceId", deviceId).put("envelope", envelope))
                }
                val manifest = org.json.JSONObject()
                    .put("documentId", documentId)
                    .put("name", manual.name.take(160))
                    .put("description", "Encrypted S14 manual")
                    .put("mimeType", "application/pdf")
                    .put("plaintextSize", packageData.plaintextSize)
                    .put("ciphertextSize", packageData.ciphertextSize)
                    .put("ciphertextSha256", packageData.ciphertextSha256)
                    .put("envelopes", envelopeArray)
                S14CloudApi.createDocumentManifest(applicationContext, identity, manifest)
                encryptedBytes = encryptedFile!!.readBytes()
                S14CloudApi.uploadDocumentCiphertext(applicationContext, identity, documentId, encryptedBytes!!)
                documentId
            }
            encryptedBytes?.fill(0)
            plainPdf?.delete()
            encryptedFile?.delete()
            runOnUiThread {
                result.onSuccess {
                    statusView.text = "●  ENCRYPTED MANUAL SHARED TO APPROVED DEVICES"
                    resultsViewOrToast("Manual එක encrypted කරලා තෝරාගත් approved devices වෙත යැව්වා.")
                }.onFailure {
                    statusView.text = "●  SECURE MANUAL SHARE FAILED"
                    resultsViewOrToast("Manual share අසාර්ථකයි: ${it.message}")
                }
            }
        }
    }

    private fun syncAssignedDocuments() {
        val identity = cloudIdentityOrGate() ?: return
        statusView.text = "●  CHECKING ASSIGNED CLOUD MANUALS"
        worker.execute {
            val result = runCatching {
                val response = S14CloudApi.listUserDocuments(applicationContext, identity)
                val documents = response.optJSONArray("documents") ?: org.json.JSONArray()
                S14CloudDocumentCache.pruneAgainstServer(applicationContext, identity, documents)
                S14CloudDocumentCache.pruneExpired(applicationContext)
                documents
            }
            runOnUiThread {
                result.onSuccess { documents ->
                    if (documents.length() == 0) {
                        refreshDocuments()
                        resultsViewOrToast("ඔබට දැනට assign කර ඇති cloud manuals නැහැ.")
                        return@onSuccess
                    }
                    val labels = (0 until documents.length()).map { index ->
                        val item = documents.getJSONObject(index)
                        val cached = S14CloudDocumentCache.localDocumentId(applicationContext, item.optString("documentId")) != null
                        (if (cached) "✓  " else "↓  ") + item.optString("name")
                    }.toTypedArray()
                    AlertDialog.Builder(this)
                        .setTitle("Assigned S14 Manuals")
                        .setItems(labels) { _, which ->
                            val selected = documents.optJSONObject(which) ?: return@setItems
                            downloadAssignedDocument(identity, selected)
                        }
                        .setNegativeButton("වසන්න", null)
                        .show()
                }.onFailure {
                    statusView.text = "●  CLOUD DOCUMENT SYNC UNAVAILABLE"
                    resultsViewOrToast("Assigned manuals sync අසාර්ථකයි: ${it.message}")
                }
            }
        }
    }

    private fun downloadAssignedDocument(identity: S14CloudIdentity, remote: org.json.JSONObject) {
        val serverId = remote.optString("documentId")
        val cachedId = S14CloudDocumentCache.localDocumentId(applicationContext, serverId)
        if (cachedId != null) {
            val access = runCatching {
                S14DocumentCrypto.remoteAccessFromJson(
                    identity.organizationId, identity.userId, identity.deviceId, remote
                )
            }.getOrNull()
            if (access != null && S14DocumentCrypto.verifyDocumentLease(access)) {
                resultsViewOrToast("මෙම manual එක දැනටමත් local encrypted vault එකේ තිබෙනවා.")
                return
            }
        }
        statusView.text = "●  DOWNLOADING ENCRYPTED CIPHERTEXT"
        worker.execute {
            var encryptedFile: java.io.File? = null
            var plainFile: java.io.File? = null
            var downloaded: ByteArray? = null
            val result = runCatching {
                val access = S14DocumentCrypto.remoteAccessFromJson(
                    identity.organizationId, identity.userId, identity.deviceId, remote
                )
                require(S14DocumentCrypto.verifyDocumentLease(access)) {
                    "මෙම ලේඛනයේ signed offline lease එක වලංගු නැහැ හෝ කල් ඉකුත් වී ඇත."
                }
                downloaded = S14CloudApi.downloadUserDocument(applicationContext, identity, serverId)
                require(downloaded!!.size.toLong() == remote.getLong("ciphertextSize")) {
                    "Encrypted file size mismatch."
                }
                encryptedFile = java.io.File.createTempFile("s14-cloud-cipher-", ".s14", cacheDir)
                plainFile = java.io.File.createTempFile("s14-cloud-plain-", ".pdf", cacheDir)
                encryptedFile!!.writeBytes(downloaded!!)
                S14DocumentCrypto.decryptForThisDevice(
                    applicationContext,
                    encryptedFile!!,
                    plainFile!!,
                    remote.getString("ciphertextSha256"),
                    remote.getLong("plaintextSize"),
                    identity.organizationId,
                    serverId,
                    identity.deviceId,
                    remote.getJSONObject("envelope")
                )
                val local = PdfIngestor(applicationContext).importPdf(
                    plainFile!!,
                    remote.optString("name", "S14 cloud manual.pdf")
                )
                S14CloudDocumentCache.record(applicationContext, identity, remote, local)
                local.name
            }
            downloaded?.fill(0)
            encryptedFile?.delete()
            plainFile?.delete()
            runOnUiThread {
                result.onSuccess {
                    statusView.text = "●  CLOUD MANUAL CACHED ENCRYPTED LOCALLY"
                    refreshDocuments()
                    resultsViewOrToast("Manual එක සත්‍යාපනය කරලා local encrypted vault එකට import කළා: $it")
                }.onFailure {
                    statusView.text = "●  CLOUD DOCUMENT SYNC FAILED"
                    resultsViewOrToast("Manual download/decrypt අසාර්ථකයි: ${it.message}")
                }
            }
        }
    }

    private fun showCreateAccountDialog() {
        if (!requireSupervisor("නව cloud user invitation")) return
        val identity = currentCloudIdentity ?: return openCloudGate()
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(8), dp(18), dp(4))
        }
        val username = EditText(this).apply {
            hint = "Username (අකුරු 3–32)"
            setSingleLine(true)
        }
        val displayName = EditText(this).apply {
            hint = "සේවකයාගේ නම"
            setSingleLine(true)
        }
        val role = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@MainActivity,
                android.R.layout.simple_spinner_dropdown_item,
                listOf("Technician", "Supervisor")
            )
        }
        form.addView(username)
        form.addView(displayName)
        form.addView(role)
        AlertDialog.Builder(this)
            .setTitle("S14 Secure Invitation")
            .setMessage("මෙයින් cloud invitation එකක් පමණක් සෑදේ. සේවකයාගේ phone එක device approval ලැබෙන තුරු Dashboard විවෘත නොකරයි.")
            .setView(form)
            .setPositiveButton("Invitation එක සාදන්න") { _, _ ->
                val user = username.text.toString().trim().lowercase()
                val name = displayName.text.toString().trim()
                val roleCode = if (role.selectedItemPosition == 0) "technician" else "supervisor"
                if (user.length !in 3..32 || name.length !in 2..100) {
                    resultsViewOrToast("Username සහ නම නිවැරදිව ඇතුළත් කරන්න.")
                    return@setPositiveButton
                }
                worker.execute {
                    val result = runCatching {
                        S14CloudApi.createInvitation(applicationContext, identity, user, name, roleCode)
                    }
                    runOnUiThread {
                        result.onSuccess { response ->
                            val invitation = response.optJSONObject("invitation")
                            val token = invitation?.optString("activationToken").orEmpty()
                            val expiry = invitation?.optLong("expiresAt") ?: 0L
                            showInvitationResult(user, roleCode, token, expiry)
                        }.onFailure {
                            resultsViewOrToast("Invitation create අසාර්ථකයි: " + (it.message ?: "unknown error"))
                        }
                    }
                }
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun showInvitationResult(username: String, role: String, token: String, expiresAt: Long) {
        if (token.isBlank()) {
            resultsViewOrToast("Invitation එක සෑදුණත් activation code එක ලබාගත නොහැක.")
            return
        }
        val qrPayload = runCatching {
            S14InvitationPayload.encode(username, token)
        }.getOrElse {
            resultsViewOrToast("Invitation QR එක සෑදිය නොහැක: ${it.message}")
            return
        }
        val expiryText = if (expiresAt > 0L) {
            java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.getDefault())
                .format(java.util.Date(expiresAt * 1000L))
        } else {
            "Server expiry"
        }

        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(8), dp(18), dp(8))
        }
        panel.addView(label("Username: $username", 14, ink, true))
        panel.addView(label("Role: $role", 13, muted))
        panel.addView(label("Expires: $expiryText", 13, muted))
        panel.addView(gap(8))

        val qrBitmap = createInvitationQrBitmap(qrPayload)
        val qrImage = ImageView(this).apply {
            setImageBitmap(qrBitmap)
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = "S14 one-time invitation QR code"
            setBackgroundColor(Color.WHITE)
            setPadding(dp(8), dp(8), dp(8), dp(8))
        }
        panel.addView(qrImage, LinearLayout.LayoutParams(dp(232), dp(232)).apply {
            gravity = Gravity.CENTER
            topMargin = dp(4)
            bottomMargin = dp(8)
        })
        panel.addView(label("Activation code", 12, muted, true))
        val codeText = TextView(this).apply {
            text = token
            textSize = 13f
            setTextColor(ink)
            setTextIsSelectable(true)
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(Color.WHITE, 12, Color.rgb(204, 215, 228), dp(1))
        }
        panel.addView(codeText, fullWidth())
        panel.addView(gap(8))

        val copyButton = actionButton("Copy activation code").apply {
            setOnClickListener {
                val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(ClipData.newPlainText("S14 one-time activation code", token))
                Toast.makeText(this@MainActivity, "Activation code copy කළා.", Toast.LENGTH_SHORT).show()
            }
        }
        panel.addView(copyButton, fullWidth())
        panel.addView(gap(6))

        val copyFullInvitationButton = actionButton("Copy full invitation for paste").apply {
            setOnClickListener {
                val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(
                    ClipData.newPlainText("S14 complete invitation", qrPayload)
                )
                Toast.makeText(
                    this@MainActivity,
                    "Username සහ activation code දෙකම copy කළා.",
                    Toast.LENGTH_SHORT
                ).show()
            }
        }
        panel.addView(copyFullInvitationButton, fullWidth())
        panel.addView(gap(6))

        val shareButton = actionButton("Share invitation").apply {
            setOnClickListener {
                val shareText = buildString {
                    appendLine("S14 Secure Invitation")
                    appendLine("Username: $username")
                    appendLine("Role: $role")
                    appendLine("Activation code: $token")
                    appendLine("Expires: $expiryText")
                    append("මෙම code එක අදාළ සේවකයාට පමණක් දෙන්න. එක් වරක් පමණක් භාවිත කළ හැකි අතර expiry පසු වලංගු නොවේ.")
                }
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, "S14 Secure Invitation")
                    putExtra(Intent.EXTRA_TEXT, shareText)
                }
                runCatching {
                    startActivity(Intent.createChooser(sendIntent, "S14 invitation share කරන්න"))
                }.onFailure {
                    resultsViewOrToast("Share menu එක විවෘත කළ නොහැක.")
                }
            }
        }
        panel.addView(shareButton, fullWidth())
        panel.addView(gap(8))
        panel.addView(label(
            "QR scan, Copy activation code හෝ Share invitation භාවිත කරන්න. මේ code එක අදාළ සේවකයාට පමණක් ලබාදෙන්න; public group වලට share කරන්න එපා.",
            12, muted
        ))

        val dialog = AlertDialog.Builder(this)
            .setTitle("Invitation සාර්ථකයි")
            .setView(ScrollView(this).apply { addView(panel) })
            .setPositiveButton("හරි", null)
            .create()
        dialog.setOnDismissListener { qrBitmap.recycle() }
        dialog.show()
    }

    private fun createInvitationQrBitmap(payload: String): Bitmap {
        val size = dp(240).coerceAtLeast(480)
        val hints = mapOf(
            EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
            EncodeHintType.MARGIN to 2
        )
        val matrix = QRCodeWriter().encode(payload, BarcodeFormat.QR_CODE, size, size, hints)
        val pixels = IntArray(size * size)
        for (y in 0 until size) {
            for (x in 0 until size) {
                pixels[y * size + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
            }
        }
        return Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888)
    }

    private fun changeAppPin() {
        val account = currentAccount ?: return
        val current = pinInput("දැනට භාවිතා කරන account PIN එක")
        AlertDialog.Builder(this)
            .setTitle("PIN වෙනස් කිරීම — " + account.username)
            .setView(current)
            .setPositiveButton("තහවුරු කරන්න") { _, _ ->
                val authenticated = runCatching {
                    UserAccountStore.authenticate(
                        applicationContext,
                        account.username,
                        current.text.toString().toCharArray()
                    )
                }.getOrNull()
                if (authenticated == null) {
                    resultsView.text = "දැනට ඇති PIN එක වැරදියි."
                } else {
                    showNewPinFields(account)
                }
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun showNewPinFields(account: LocalUserAccount) {
        val first = pinInput("අලුත් PIN එක — අංක 6ක් හෝ වැඩි")
        AlertDialog.Builder(this)
            .setTitle("අලුත් PIN එක")
            .setView(first)
            .setPositiveButton("ඊළඟ") { _, _ ->
                val pin = first.text.toString().toCharArray()
                if (pin.size < 6 || pin.any { !it.isDigit() }) {
                    pin.fill('\u0000')
                    resultsView.text = "PIN එක අංක 6ක් හෝ වැඩි විය යුතුයි."
                } else {
                    val confirm = pinInput("අලුත් PIN එක නැවත ඇතුළත් කරන්න")
                    AlertDialog.Builder(this)
                        .setTitle("අලුත් PIN එක තහවුරු කරන්න")
                        .setView(confirm)
                        .setPositiveButton("සුරකින්න") { _, _ ->
                            val second = confirm.text.toString().toCharArray()
                            if (!pin.contentEquals(second)) {
                                pin.fill('\u0000')
                                second.fill('\u0000')
                                resultsView.text = "PIN දෙක සමාන නැහැ."
                            } else {
                                val update = runCatching {
                                    UserAccountStore.updatePin(
                                        applicationContext,
                                        account.username,
                                        pin.copyOf()
                                    )
                                    // Keep the legacy verifier synchronized for recovery migration.
                                    if (account.isSupervisor) {
                                        AppLock.setPin(applicationContext, pin.copyOf())
                                    }
                                }
                                pin.fill('\u0000')
                                second.fill('\u0000')
                                update.onSuccess {
                                    currentAccount = UserAccountStore.all(applicationContext)
                                        .firstOrNull { it.username.equals(account.username, true) }
                                    resultsView.text = "අලුත් PIN එක සුරක්ෂිතව සුරැකුණා."
                                }.onFailure {
                                    resultsView.text = "PIN වෙනස් කිරීම අසාර්ථකයි: " + (it.message ?: "unknown error")
                                }
                            }
                        }
                        .setNegativeButton("අවලංගු කරන්න") { _, _ -> pin.fill('\u0000') }
                        .show()
                }
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun openMaintenanceWorkspace(openKnowledge: Boolean = false) {
        val account = currentAccount ?: return
        openingLocalViewer = true
        startActivity(
            Intent(this, MaintenanceWorkspaceActivity::class.java).apply {
                putExtra(MaintenanceWorkspaceActivity.EXTRA_USERNAME, account.username)
                putExtra(MaintenanceWorkspaceActivity.EXTRA_SUPERVISOR, account.isSupervisor)
                putExtra(MaintenanceWorkspaceActivity.EXTRA_OPEN_KNOWLEDGE, openKnowledge)
            }
        )
    }

    private fun switchAccount() {
        currentAccount = null
        reauthenticateOnResume = false
        statusView.text = "LOCAL AI unload කරමින් account login සකස් කරයි..."
        worker.execute {
            runCatching { LocalLlamaRuntime.shutdown() }
            runOnUiThread { showAccountLogin() }
        }
    }

    private fun requireSupervisor(action: String): Boolean {
        if (currentAccount?.isSupervisor == true) return true
        resultsViewOrToast(action + " සඳහා Supervisor අවසරය අවශ්‍යයි.")
        return false
    }

    private fun showAboutUs() {
        val versionName = runCatching {
            packageManager.getPackageInfo(packageName, 0).versionName
        }.getOrNull() ?: "Beta"

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(12), dp(20), dp(14))
            background = glassSurface(20)
        }
        content.addView(label("S14 AI MAINTENANCE ENGINEER", 12, blue, true).apply {
            letterSpacing = 0.08f
        })
        content.addView(gap(8))
        content.addView(label("Offline-first technical support", 21, ink, true))
        content.addView(gap(10))
        content.addView(label(
            "S14 locomotives සඳහා manual-based fault lookup, guided troubleshooting, wiring-diagram reference, maintenance notes සහ on-device AI සහාය එකම ස්ථානයක ලබාදීමට නිර්මාණය කළ offline-first Android application එකකි.",
            14, ink
        ).apply { setLineSpacing(dp(4).toFloat(), 1f) })
        content.addView(gap(16))
        content.addView(label("FOUNDER & DEVELOPER", 11, blue, true))
        content.addView(gap(4))
        content.addView(label("Sahan Induwara", 20, ink, true))
        content.addView(gap(10))
        content.addView(actionButton("✉  sahaninduwara28@gmail.com").apply {
            textSize = 13f
            setOnClickListener {
                val emailIntent = Intent(
                    Intent.ACTION_SENDTO,
                    Uri.parse("mailto:sahaninduwara28@gmail.com")
                )
                runCatching { startActivity(emailIntent) }
                    .onFailure { resultsViewOrToast("Email app එකක් හමු වුණේ නැහැ.") }
            }
        }, fullWidth())
        content.addView(gap(8))
        content.addView(actionButton("f   Facebook Page").apply {
            textSize = 14f
            setOnClickListener {
                val facebookIntent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://www.facebook.com/share/1FrQX6WVPr/")
                )
                runCatching { startActivity(facebookIntent) }
                    .onFailure { resultsViewOrToast("Facebook link එක විවෘත කළ නොහැක.") }
            }
        }, fullWidth())
        content.addView(gap(14))
        content.addView(label("PROJECT", 11, blue, true))
        content.addView(gap(4))
        content.addView(label(
            "S14 Offline AI Maintenance Engineer\nVersion $versionName",
            14, ink, true
        ))
        content.addView(gap(14))
        content.addView(label("IMPORTANT NOTICE", 11, blue, true))
        content.addView(gap(4))
        content.addView(label(
            "මෙය ස්වාධීනව සංවර්ධනය කරන ලද සහායක application එකකි. Sri Lanka Railways විසින් නිකුත් කළ නිල publication එකක්, engineering instruction එකක් හෝ maintenance approval එකක් නොවේ. AI/keyword ප්‍රතිඵල පමණක් මත maintenance කටයුතු නොකරන්න. සෑම විටම අදාළ, වර්තමාන approved S14/OEM manuals සහ බලයලත් procedures අනුව තහවුරු කරන්න.",
            13, muted
        ).apply { setLineSpacing(dp(3).toFloat(), 1f) })

        AlertDialog.Builder(this)
            .setTitle("About S14")
            .setView(ScrollView(this).apply {
                setPadding(dp(2), dp(2), dp(2), dp(2))
                addView(content)
            })
            .setPositiveButton("හරි", null)
            .show()
    }

    private fun showPrivacyNotes() {
        AlertDialog.Builder(this)
            .setTitle("S14 Local Privacy")
            .setMessage(
                "• Local Manual PDF සහ text index Android Keystore AES-GCM මගින් encrypt කරයි.\n" +
                "• INTERNET permission භාවිතා කරන්නේ Cloudflare sign-in, device approval සහ encrypted document sync සඳහා පමණයි. ACCESS_NETWORK_STATE permission එක ඉල්ලන්නේ නැහැ.\n" +
                "• Local PDF viewing, OCR, search, diagnostics, maintenance records සහ on-device AI offline ක්‍රියාකරයි.\n" +
                "• Cloud manuals download කරන්නේ ciphertext ලෙසයි; decryption key එක recipient device එකට වෙනම wrap කරයි.\n" +
                "• Cloud manual copy එකේ signed 72-hour lease එක අවසන් වූ විට හෝ server grant එක ඉවත් කළ විට local encrypted copy එක ඉවත් කරයි.\n" +
                "• Maintenance backup එකට Manual PDF හෝ GGUF model ඇතුළත් නොවේ.\n" +
                "• PIN, bootstrap secret හෝ API secret වෙනත් අය සමඟ හුවමාරු නොකරන්න; screen recording වල රහස් ඇතුළත් නොකරන්න."
            )
            .setPositiveButton("හරි", null)
            .show()
    }

    private fun resultsViewOrToast(message: String) {
        android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show()
    }

    private fun browseFaultCodes() {
        worker.execute {
            val records = runCatching { FaultCodeIndex.all(applicationContext) }.getOrDefault(emptyList())
            runOnUiThread {
                if (records.isEmpty()) {
                    AlertDialog.Builder(this)
                        .setTitle("Fault Code Database")
                        .setMessage("තවම Fault Code හමු වී නැහැ. අදාළ S14 Fault PDF එක App එකට import කර තිබෙන බව තහවුරු කරන්න.")
                        .setPositiveButton("හරි", null).show()
                    return@runOnUiThread
                }
                val visible = records.take(250)
                val labels = visible.map {
                    it.code + " — " + it.description.take(110) + "  (PDF p." + it.pageNumber + ")"
                }.toTypedArray()
                AlertDialog.Builder(this)
                    .setTitle("Manual වලින් සොයාගත් Fault Codes (" + records.size + ")")
                    .setItems(labels) { _, which ->
                        val record = visible[which]
                        openManualPage(record.documentId, record.documentName, record.pageNumber)
                    }
                    .setNegativeButton("වසන්න", null)
                    .show()
            }
        }
    }

    private fun openManualPicker() {
        runCatching { S14CloudDocumentCache.pruneExpired(applicationContext) }
        val docs = DocumentVault.documents(this)
        if (docs.isEmpty()) {
            resultsView.text = "මුලින්ම අනුමත S14 Manual PDF එක import කරන්න."
            return
        }
        AlertDialog.Builder(this)
            .setTitle("විවෘත කළ යුතු Manual එක තෝරන්න")
            .setItems(docs.map { it.name + " (" + it.pageCount + " pages)" }.toTypedArray()) { _, which ->
                val doc = docs[which]
                val pageField = EditText(this).apply {
                    hint = "Page number"
                    inputType = InputType.TYPE_CLASS_NUMBER
                    setText("1")
                }
                AlertDialog.Builder(this)
                    .setTitle("PDF පිටු අංකය")
                    .setView(pageField)
                    .setPositiveButton("විවෘත කරන්න") { _, _ ->
                        val page = pageField.text.toString().toIntOrNull()?.coerceIn(1, doc.pageCount) ?: 1
                        openManualPage(doc.id, doc.name, page)
                    }
                    .setNegativeButton("අවලංගු කරන්න", null)
                    .show()
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun openManualPage(id: String, name: String, page: Int) {
        openingLocalViewer = true
        startActivity(Intent(this, ManualViewerActivity::class.java).apply {
            putExtra(ManualViewerActivity.EXTRA_ID, id)
            putExtra(ManualViewerActivity.EXTRA_NAME, name)
            putExtra(ManualViewerActivity.EXTRA_PAGE, page)
            putExtra(ManualViewerActivity.EXTRA_USERNAME, currentAccount?.username.orEmpty())
            putExtra(ManualViewerActivity.EXTRA_SUPERVISOR, currentAccount?.isSupervisor == true)
        })
    }

    private fun removeManualPicker() {
        if (!requireSupervisor("Manual ඉවත් කිරීම")) return
        val docs = DocumentVault.documents(this)
        if (docs.isEmpty()) {
            resultsView.text = "ඉවත් කිරීමට Manual එකක් නැහැ."
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Encrypted vault එකෙන් ඉවත් කරන්න")
            .setItems(docs.map { it.name }.toTypedArray()) { _, which ->
                val doc = docs[which]
                AlertDialog.Builder(this)
                    .setTitle("Manual එක ඉවත් කරන්නද?")
                    .setMessage(doc.name + " සහ එහි local text index එක ඉවත් කරයි. මෙය secure overwrite කිරීමක් නොවේ.")
                    .setPositiveButton("ඉවත් කරන්න") { _, _ ->
                        runCatching { DocumentVault.deleteDocument(this, doc.id) }
                            .onSuccess { refreshDocuments(); resultsView.text = "Manual එක local vault එකෙන් ඉවත් කළා." }
                            .onFailure { resultsView.text = it.message ?: "Delete failed" }
                    }
                    .setNegativeButton("නැහැ", null).show()
            }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun startGuidedDiagnosis() {
        val questions = listOf(
            "Engine එක start වෙන්නේ නැති විට Starter එක Engine එක crank කරනවාද?" to
                listOf("ඔව් — crank වෙනවා", "නැහැ — crank වෙන්නේ නැහැ", "තහවුරු නැහැ"),
            "PAU / ECU display එකේ Alarm code එකක් පෙන්වනවාද?" to
                listOf("ඔව් — code එක තිබෙනවා", "නැහැ", "තහවුරු නැහැ"),
            "ගැටලුව ඇති Power Car එක කුමක්ද?" to
                listOf("210", "212", "දෙකේම", "දන්නේ නැහැ"),
            "Engine එක start වී වහාම නවතිනවාද?" to
                listOf("ඔව්", "නැහැ", "තහවුරු නැහැ")
        )
        val answers = mutableListOf<String>()
        fun ask(index: Int) {
            if (index >= questions.size) {
                val summary = buildString {
                    append("ඔබ ලබාදුන් පිළිතුරු:\n\n")
                    questions.forEachIndexed { i, q ->
                        append((i + 1).toString()).append(". ").append(q.first).append("\n")
                        append("   ").append(answers[i]).append("\n\n")
                    }
                    append("මෙය දෝෂය සීමා කිරීමට උපකාරී වන තොරතුරු සටහනක් පමණයි. ")
                    append("මෙයින් පමණක් component එකක් හෝ repair procedure එකක් තහවුරු වන්නේ නැහැ. ")
                    append("සම්පූර්ණ Alarm code එක සහ අදාළ Manual/Wiring Diagram එක පරීක්ෂා කරන්න.")
                }
                AlertDialog.Builder(this)
                    .setTitle("Guided Diagnosis — සාරාංශය")
                    .setMessage(summary)
                    .setPositiveButton("Search වෙත යන්න") { _, _ ->
                        queryInput.setText("Engine start නොවීම " + answers.joinToString(" / "))
                        queryInput.requestFocus()
                    }
                    .setNegativeButton("වසන්න", null)
                    .show()
                return
            }
            val item = questions[index]
            AlertDialog.Builder(this)
                .setTitle("ප්‍රශ්නය " + (index + 1) + " / " + questions.size)
                .setMessage(item.first)
                .setItems(item.second.toTypedArray()) { _, which ->
                    answers += item.second[which]
                    ask(index + 1)
                }
                .setNegativeButton("නවත්වන්න", null)
                .show()
        }
        ask(0)
    }

    private fun showDictionary() {
        val search = EditText(this).apply { hint = "උදා: Starter, Fuel, ECU, CAN" }
        AlertDialog.Builder(this)
            .setTitle("Sinhala / English Technical Dictionary")
            .setView(search)
            .setPositiveButton("සොයන්න") { _, _ ->
                val matches = S14Dictionary.search(search.text.toString())
                val text = if (matches.isEmpty()) "මෙම වචනය සඳහා local dictionary entry එකක් නැහැ." else
                    matches.joinToString("\n\n") { it.first + "\n" + it.second }
                AlertDialog.Builder(this).setTitle("වචන අර්ථය").setMessage(text)
                    .setPositiveButton("හරි", null).show()
            }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun showMaintenanceMenu() {
        AlertDialog.Builder(this)
            .setTitle("Local Maintenance History")
            .setItems(arrayOf("නව Maintenance සටහනක්", "පෙර සටහන් බලන්න")) { _, which ->
                if (which == 0) addMaintenanceRecord() else showMaintenanceHistory()
            }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun addMaintenanceRecord() {
        val fields = listOf(
            "දිනය (YYYY-MM-DD)" to LocalDate.now().toString(),
            "Power Car (210 / 212)" to "",
            "Fault Code" to "",
            "දෝෂ ලක්ෂණය" to "",
            "කළ පරීක්ෂණය / ක්‍රියාව" to "",
            "ප්‍රතිඵලය" to "",
            "අමතර සටහන්" to ""
        )
        val editors = fields.map { (hintText, value) ->
            EditText(this).apply {
                hint = hintText
                setText(value)
                textSize = 14f
                setSingleLine(false)
                minLines = 1
                maxLines = 3
            }
        }
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(6), dp(18), dp(6))
            editors.forEach { addView(it, LinearLayout.LayoutParams(-1, -2)) }
        }
        val scroll = ScrollView(this).apply { addView(form) }
        AlertDialog.Builder(this)
            .setTitle("Maintenance Record එකක්")
            .setView(scroll)
            .setPositiveButton("Encrypted ලෙස සුරකින්න") { _, _ ->
                val values = editors.map { it.text.toString().trim() }
                if (values[3].isBlank()) {
                    resultsView.text = "දෝෂ ලක්ෂණය ඇතුළත් කරන්න."
                } else {
                    val record = MaintenanceRecord(
                        id = UUID.randomUUID().toString(),
                        date = values[0],
                        powerCar = values[1],
                        faultCode = values[2],
                        symptom = values[3],
                        action = values[4],
                        result = values[5],
                        notes = values[6],
                        createdAt = System.currentTimeMillis()
                    )
                    runCatching { MaintenanceStore.add(applicationContext, record) }
                        .onSuccess {
                            val accountName = currentAccount?.username ?: "Unknown"
                            val approval = runCatching {
                                MaintenanceWorkspaceStore.submitForApproval(
                                    applicationContext,
                                    "MAINTENANCE",
                                    record.id,
                                    "Maintenance record • ${record.date} • Car ${record.powerCar} • Fault ${record.faultCode}",
                                    accountName
                                )
                            }
                            resultsView.text = if (approval.isSuccess) {
                                "Maintenance සටහන encrypted ලෙස සුරැකුණා. Supervisor approval සඳහා ඉදිරිපත් කළා."
                            } else {
                                "Maintenance සටහන සුරැකුණා; approval record එක සෑදීම අසාර්ථකයි: " +
                                    (approval.exceptionOrNull()?.message ?: "unknown error")
                            }
                        }
                        .onFailure { resultsView.text = "Save error: " + (it.message ?: "unknown error") }
                }
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun showMaintenanceHistory() {
        val records = runCatching { MaintenanceStore.all(applicationContext) }.getOrDefault(emptyList())
        if (records.isEmpty()) {
            AlertDialog.Builder(this).setTitle("Maintenance History")
                .setMessage("තවම Maintenance සටහන් නැහැ.")
                .setPositiveButton("හරි", null).show()
            return
        }
        val labels = records.take(200).map {
            it.date + " | " + it.powerCar + " | " + it.faultCode + " | " + it.symptom.take(55)
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Encrypted Maintenance History (" + records.size + ")")
            .setItems(labels) { _, which ->
                val item = records[which]
                val detail = "දිනය: " + item.date + "\nPower Car: " + item.powerCar +
                    "\nFault Code: " + item.faultCode + "\nදෝෂය: " + item.symptom +
                    "\nපරීක්ෂණය: " + item.action + "\nප්‍රතිඵලය: " + item.result +
                    "\nසටහන්: " + item.notes
                AlertDialog.Builder(this).setTitle("Maintenance Record")
                    .setMessage(detail).setPositiveButton("හරි", null).show()
            }
            .setPositiveButton("නව සටහනක්") { _, _ -> addMaintenanceRecord() }
            .setNegativeButton("වසන්න", null)
            .show()
    }

    private fun exportMaintenancePdf() {
        if (!requireSupervisor("PDF Report export")) return
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/pdf"
            putExtra(Intent.EXTRA_TITLE, "S14-Maintenance-History.pdf")
        }
        openingSystemPicker = true
        startActivityForResult(intent, REQUEST_REPORT_EXPORT)
    }

    private fun showBackupMenu() {
        if (!requireSupervisor("Encrypted Backup")) return
        AlertDialog.Builder(this)
            .setTitle("Encrypted Backup")
            .setMessage("මෙම backup එකට Maintenance History සටහන් පමණක් ඇතුළත් වේ. Import කළ රහස් Manual PDF ගොනු මෙම backup එකට ඇතුළත් නොවේ; නව install එකකදී ඒවා නැවත import කළ යුතුයි.")
            .setItems(arrayOf("Encrypted backup export", "Restore encrypted backup")) { _, which ->
                if (which == 0) {
                    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "application/octet-stream"
                        putExtra(Intent.EXTRA_TITLE, "S14-Maintenance-Backup.s14backup")
                    }
                    openingSystemPicker = true
                    startActivityForResult(intent, REQUEST_BACKUP_EXPORT)
                } else {
                    AlertDialog.Builder(this)
                        .setTitle("Backup Restore — වැදගත්")
                        .setMessage(
                            "Restore කිරීමෙන් මෙම phone එකේ දැනට ඇති Maintenance History සටහන් backup එකේ දත්තවලින් ප්‍රතිස්ථාපනය කරයි. " +
                                "දැනට ඇති සටහන් අවශ්‍ය නම් පළමුව Export කරන්න. Manual PDF සහ GGUF model කිසිවක් මෙයින් මකා හෝ restore නොකරයි."
                        )
                        .setPositiveButton("Backup file තෝරන්න") { _, _ ->
                            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "*/*"
                            }
                            openingSystemPicker = true
                            startActivityForResult(intent, REQUEST_BACKUP_IMPORT)
                        }
                        .setNegativeButton("අවලංගු කරන්න", null)
                        .show()
                }
            }
            .setNegativeButton("වසන්න", null).show()
    }

    private fun askPassphrase(title: String, onPassphrase: (CharArray) -> Unit) {
        val field = EditText(this).apply {
            hint = "අවම වශයෙන් අකුරු 10ක්"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setSingleLine(true)
        }
        AlertDialog.Builder(this)
            .setTitle(title)
            .setView(field)
            .setPositiveButton("ඉදිරියට") { _, _ ->
                val password = field.text.toString().toCharArray()
                if (password.size < 10) {
                    password.fill('\u0000')
                    resultsView.text = "Backup password එක අකුරු 10කට වඩා දිග විය යුතුයි."
                } else onPassphrase(password)
            }
            .setNegativeButton("අවලංගු කරන්න", null)
            .show()
    }

    private fun startOfflineVoiceInput() {
        if (Build.VERSION.SDK_INT < 31) {
            resultsView.text = "On-device voice input සඳහා Android 12/API 31 හෝ ඉහළ අවශ්‍යයි."
            return
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_RECORD_AUDIO)
            return
        }
        if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            resultsView.text = "මෙම දුරකථනයේ on-device speech recognition service එක නොමැත. Privacy නිසා online recognition භාවිතා කරන්නේ නැහැ."
            return
        }
        runCatching {
            speechRecognizer?.destroy()
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
            speechRecognizer = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: android.os.Bundle?) {
                    runOnUiThread { resultsView.text = "Offline Sinhala voice input අහගෙන ඉන්නවා..." }
                }
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {
                    runOnUiThread { resultsView.text = "හඬ සකස් කරමින්..." }
                }
                override fun onError(error: Int) {
                    runOnUiThread {
                        resultsView.text = "On-device voice recognition අසාර්ථකයි (code " + error + "). Sinhala offline language model එක නොමැති හෝ හඬ පැහැදිලි නැති විය හැකියි. Text එකෙන් ඇතුළත් කරන්න."
                        speechRecognizer?.destroy()
                        speechRecognizer = null
                    }
                }
                override fun onResults(results: android.os.Bundle?) {
                    val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    runOnUiThread {
                        speechRecognizer?.destroy()
                        speechRecognizer = null
                        if (!text.isNullOrBlank()) {
                            queryInput.setText(text)
                            searchLocalKnowledge()
                        } else resultsView.text = "හඬ හඳුනාගත නොහැකි වුණා. Text එකෙන් ඇතුළත් කරන්න."
                    }
                }
                override fun onPartialResults(partialResults: android.os.Bundle?) {}
                override fun onEvent(eventType: Int, params: android.os.Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "si-LK")
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            }

            if (Build.VERSION.SDK_INT >= 33) {
                resultsView.text = "මෙම phone එකේ Sinhala on-device language model එක පරීක්ෂා කරමින්..."
                recognizer.checkRecognitionSupport(
                    intent,
                    mainExecutor,
                    object : android.speech.RecognitionSupportCallback {
                        override fun onSupportResult(support: android.speech.RecognitionSupport) {
                            val installed = support.installedOnDeviceLanguages.orEmpty()
                            val sinhalaAvailable = installed.any {
                                it.equals("si", ignoreCase = true) ||
                                    it.equals("si-LK", ignoreCase = true) ||
                                    it.startsWith("si-", ignoreCase = true)
                            }
                            if (sinhalaAvailable) {
                                recognizer.startListening(intent)
                            } else {
                                resultsView.text = "මෙම phone එකේ Sinhala offline speech model එක install වී නැහැ. Android voice/language settings වල Sinhala offline model එක තිබේද බලන්න. Online recognition වෙත මාරු වන්නේ නැහැ."
                                recognizer.destroy()
                                if (speechRecognizer === recognizer) speechRecognizer = null
                            }
                        }

                        override fun onError(error: Int) {
                            // The recognizer is still explicitly on-device; this fallback never uses a cloud service.
                            resultsView.text = "Sinhala language support එක කලින් තහවුරු කළ නොහැකි වුණා. On-device Sinhala recognition එක පමණක් උත්සාහ කරමින්..."
                            recognizer.startListening(intent)
                        }
                    }
                )
            } else {
                // Android 12/12L does not expose installed-language support checks.
                // createOnDeviceSpeechRecognizer still prevents a cloud recognizer fallback.
                recognizer.startListening(intent)
            }
        }.onFailure {
            resultsView.text = "Offline voice input ආරම්භ කළ නොහැක: " + (it.message ?: "unknown error")
            speechRecognizer?.destroy()
            speechRecognizer = null
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_RECORD_AUDIO) {
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startOfflineVoiceInput()
            } else {
                resultsView.text = "Voice input සඳහා microphone අවසරය ලබාදී නැහැ. Text search භාවිතා කරන්න."
            }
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
            val result = runCatching { LocalLlamaRuntime.load(applicationContext, model.file.absolutePath) }
            runOnUiThread {
                modelLoadButton.isEnabled = true
                result.onSuccess { message ->
                    modelStatusView.text = if (message.startsWith("OK|")) {
                        "● LOCAL AI READY\n${model.name}\n${ModelVault.formatSize(model.sizeBytes)}\n" +
                            "Runtime profile: " + message.removePrefix("OK|") + "\n" +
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
            """\b(?:starter(?:\s+motor)?|starting\s+(?:circuit|system|procedure|sequence)|no\s+start|start(?:ing)?\s+failure|cranking\s+(?:failure|speed))\b""",
            RegexOption.IGNORE_CASE
        )
        val evidence = if (hits.isEmpty()) {
            "අදාළ S14 Manual සාක්ෂි සොයාගත නොහැකි විය."
        } else hits.take(8).joinToString("\n\n") {
            val direct = !noStartQuery || directStartEvidence.containsMatchIn(it.snippet)
            val evidenceType = if (direct) "සෘජු ගැළපීම" else "පසුබිම් සඳහන පමණයි; දෝෂයට හේතුවක් ලෙස භාවිතා නොකරන්න"
            "[සාක්ෂි වර්ගය: $evidenceType | ලේඛනය: ${it.documentName} | පිටුව: ${it.pageNumber} | ${it.extraction}]\n${it.snippet}"
        }
        val system = """
ඔබ ශ්‍රී ලංකා දුම්රිය සේවයේ S14 DEMU සඳහා සහායක නඩත්තු ඉංජිනේරු AI පද්ධතියකි.
පහත ලබාදෙන Manual සාක්ෂි පමණක් භාවිතා කර පැහැදිලි සිංහලෙන් පිළිතුරු දෙන්න. තාක්ෂණික නම් English වලින්ද වරහන් තුළ දෙන්න.
App එක original PDF පිටුවේ image preview එක පෙන්විය හැකි නමුත් ඔබට image pixels සෘජුව දැකීමට නොහැක; ඔබට ලැබෙන්නේ PDF text/OCR පමණයි. Wire colour, connector pin, symbol හෝ physical location එකක් ඔබ දැක තහවුරු කළා ලෙස නොකියන්න; userට original page image එක තමන්ම බලන්න කියන්න.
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

    private data class RenderedManualPage(
        val hit: SearchHit,
        val bitmap: Bitmap,
        val isDiagramPage: Boolean
    )

    private fun clearDiagramPreviewBitmaps() {
        diagramPreviewContainer.removeAllViews()
        previewBitmaps.forEach { bitmap ->
            if (!bitmap.isRecycled) bitmap.recycle()
        }
        previewBitmaps.clear()
    }

    private fun renderManualPagePreviews(hits: List<SearchHit>): List<RenderedManualPage> {
        val rendered = mutableListOf<RenderedManualPage>()
        val uniqueHits = hits
            .filter { it.documentId.isNotBlank() && it.pageNumber > 0 }
            .distinctBy { it.documentId to it.pageNumber }
            .take(MAX_DIAGRAM_PREVIEWS)
        val byDocument = uniqueHits.groupBy { it.documentId }

        byDocument.forEach { (documentId, documentHits) ->
            var decryptedPdf: java.io.File? = null
            var descriptor: ParcelFileDescriptor? = null
            var renderer: PdfRenderer? = null
            try {
                decryptedPdf = DocumentVault.decryptPdfToCache(applicationContext, documentId)
                descriptor = ParcelFileDescriptor.open(
                    decryptedPdf,
                    ParcelFileDescriptor.MODE_READ_ONLY
                )
                renderer = PdfRenderer(descriptor)

                documentHits.forEach hitLoop@{ hit ->
                    if (hit.pageNumber !in 1..renderer!!.pageCount) return@hitLoop
                    runCatching {
                        val pdfPage = renderer!!.openPage(hit.pageNumber - 1)
                        try {
                            val width = pdfPage.width.coerceAtLeast(1)
                            val height = pdfPage.height.coerceAtLeast(1)
                            val edgeScale = MAX_PREVIEW_EDGE.toFloat() / maxOf(width, height)
                            val pixelScale = sqrt(
                                MAX_PREVIEW_PIXELS.toDouble() / (width.toDouble() * height.toDouble())
                            ).toFloat()
                            val scale = minOf(1f, edgeScale, pixelScale)
                            val bitmap = Bitmap.createBitmap(
                                (width * scale).toInt().coerceAtLeast(1),
                                (height * scale).toInt().coerceAtLeast(1),
                                Bitmap.Config.ARGB_8888
                            )
                            try {
                                bitmap.eraseColor(Color.WHITE)
                                pdfPage.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                                val hasDiagramText = Regex(
                                    """wiring|diagram|electrical|schematic|circuit|connector|pinout|starter|starting circuit|relay|harness""",
                                    RegexOption.IGNORE_CASE
                                ).containsMatchIn(hit.snippet) &&
                                    !hit.snippet.contains("text/OCR සාක්ෂි නොමැත")
                                RenderedManualPage(hit, bitmap, hasDiagramText)
                            } catch (error: Exception) {
                                bitmap.recycle()
                                throw error
                            }
                        } finally {
                            pdfPage.close()
                        }
                    }.onSuccess { rendered += it }
                }
            } catch (_: Exception) {
                // A corrupt or missing manual must not prevent the text diagnosis from being shown.
            } finally {
                runCatching { renderer?.close() }
                runCatching { descriptor?.close() }
                runCatching { decryptedPdf?.delete() }
            }
        }
        return rendered
    }

    private fun showDiagramPreviews(
        previews: List<RenderedManualPage>,
        diagramPageWasFound: Boolean
    ) {
        clearDiagramPreviewBitmaps()
        if (previews.isEmpty()) {
            val message = if (diagramPageWasFound) {
                "අදාළ PDF පිටුව සොයාගත් නමුත් preview render කිරීමට නොහැකි වුණා. Manual Viewer එකෙන් එම පිටුව විවෘත කරන්න."
            } else {
                "OCR/Text සාක්ෂි මගින් නිශ්චිත wiring-diagram පිටුවක් තහවුරු කළ නොහැකි වුණා. එබැවින් AI විසින් diagram එක විශ්ලේෂණය කළා ලෙස නොකියයි. Manual Viewer එකෙන් මුල් wiring manual එක විවෘත කර පිටුව ඔබම පරීක්ෂා කරන්න."
            }
            diagramPreviewContainer.addView(label(message, 12, muted))
            return
        }

        diagramPreviewContainer.addView(gap(12))
        diagramPreviewContainer.addView(
            sectionHeading("අදාළ Wiring Diagram / Manual පිටු", "ORIGINAL PDF PAGE IMAGES")
        )
        if (!diagramPageWasFound) {
            diagramPreviewContainer.addView(
                label(
                    "OCR/Text index එකෙන් තහවුරු වූ wiring-diagram පිටුවක් නැහැ. පහත පින්තූර අදාළ Manual evidence පිටු පමණයි; ඒවා නිශ්චිත wiring diagram එකක් ලෙස නොසලකන්න.",
                    12, muted
                )
            )
        }
        previews.forEach { item ->
            previewBitmaps += item.bitmap
            val previewCard = card()
            previewCard.addView(
                label(
                    if (item.isDiagramPage) "Wiring diagram / electrical drawing" else "Manual evidence page",
                    13, blue, true
                )
            )
            previewCard.addView(gap(4))
            previewCard.addView(
                label(item.hit.documentName + "  •  PDF පිටුව " + item.hit.pageNumber, 12, muted)
            )
            previewCard.addView(gap(8))
            val image = ImageView(this).apply {
                setImageBitmap(item.bitmap)
                scaleType = ImageView.ScaleType.FIT_CENTER
                adjustViewBounds = true
                maxHeight = dp(340)
                setBackgroundColor(Color.WHITE)
                contentDescription = item.hit.documentName + ", PDF page " + item.hit.pageNumber
            }
            previewCard.addView(image, LinearLayout.LayoutParams(-1, dp(250)))
            previewCard.addView(gap(8))
            val openButton = actionButton("සම්පූර්ණ PDF පිටුව Zoom කර බලන්න")
            openButton.setOnClickListener {
                openManualPage(item.hit.documentId, item.hit.documentName, item.hit.pageNumber)
            }
            previewCard.addView(openButton, fullWidth())
            diagramPreviewContainer.addView(previewCard, fullWidth())
            diagramPreviewContainer.addView(gap(8))
        }
    }

    private fun searchLocalKnowledge() {
        val query = queryInput.text?.toString().orEmpty().trim()
        if (query.isBlank()) {
            resultsView.text = "දෝෂ ලක්ෂණයක් හෝ Alarm code එකක් ඇතුළත් කරන්න."
            queryInput.requestFocus()
            return
        }
        clearDiagramPreviewBitmaps()
        diagramPreviewContainer.addView(label("අදාළ Manual සහ wiring-diagram පිටු සොයමින්...", 12, muted))
        searchButton.isEnabled = false
        resultsView.text = "Manual පිටු සොයමින් සිංහල විශ්ලේෂණය සකස් කරමින්..."
        worker.execute {
            runCatching { S14CloudDocumentCache.pruneExpired(applicationContext) }
            val requestedCodes = Regex("""(?<!\d)\d{6}(?!\d)""")
                .findAll(query)
                .map { it.value }
                .toSet()
            val privateHits = runCatching {
                DocumentVault.search(applicationContext, query, limit = 12)
            }.getOrElse { emptyList() }
            var visualEvidenceHits: List<SearchHit> = emptyList()

            val report = if (requestedCodes.isNotEmpty()) {
                val exactHits = FaultCodeIndex.onlyExactCodeHits(privateHits, requestedCodes)
                visualEvidenceHits = exactHits.take(3)
                val exactRecords = runCatching {
                    FaultCodeIndex.find(applicationContext, requestedCodes.joinToString(" "), 20)
                        .filter { it.code in requestedCodes }
                }.getOrDefault(emptyList())

                if (exactHits.isEmpty() && exactRecords.isEmpty()) {
                    buildString {
                        append("ඉල්ලූ Fault Code එක Manual සෙවුමෙන් හමු වුණේ නැහැ.\n\n")
                        append("සෙවූ Code: ").append(requestedCodes.joinToString(", ")).append("\n\n")
                        append("මෙම code එක අදාළ imported S14 Manual වල text index තුළ තහවුරු කළ නොහැකි වුණා. ")
                        append("වෙනත් Engine / PAU Engine පිටු මෙයට අදාළ සාක්ෂි ලෙස පෙන්වන්නේ නැහැ.\n\n")
                        append("කරුණාකර display එකේ code අංකය නැවත පරීක්ෂා කරන්න. ")
                        append("අදාළ PDF එක import කර තිබෙනවාද බලන්න. Scanned page එකක් නම් OCR මගින් අංකය වැරදිව කියවා තිබිය හැකි නිසා මුල් PDF පිටුවත් බලන්න.")
                    }
                } else {
                    buildString {
                        append("EXACT FAULT CODE MATCH — MANUAL LOOKUP\n\n")
                        exactRecords.forEach { record ->
                            append("Fault Code: ").append(record.code).append("\n")
                            append("Manual text description: ").append(record.description).append("\n")
                            append("Source: ").append(record.documentName)
                                .append(" — PDF පිටුව ").append(record.pageNumber)
                                .append(" (").append(record.extraction).append(")\n\n")
                        }
                        if (exactRecords.isEmpty()) {
                            append("Code අංකය අඩංගු Manual excerpt එක හමු වුණා; ")
                            append("නමුත් ව්‍යුහගත Fault Code description එකක් ස්වයංක්‍රීයව වෙන්කරගත නොහැකි වුණා.\n\n")
                        }
                        if (exactHits.isNotEmpty()) {
                            append("Exact code අඩංගු මුල් Manual excerpt:\n")
                            exactHits.take(4).forEach { hit ->
                                append("• ").append(hit.documentName)
                                    .append(" — පිටුව ").append(hit.pageNumber)
                                    .append(" (").append(hit.extraction).append(")\n")
                                append(hit.snippet.take(320)).append("\n\n")
                            }
                        }
                        append("වැදගත්: මෙය Manual එකේ Alarm/Fault description එක සොයාගැනීම පමණයි. ")
                        append("මෙය දෝෂයේ මූලික හේතුව, පරීක්ෂණ අනුපිළිවෙළ හෝ repair instruction එකක් ලෙස සලකන්න එපා. ")
                        append("ඒවා සඳහා අදාළ S14/OEM අනුමත maintenance procedure එක තහවුරු කළ යුතුයි.")
                    }
                }
            } else {
                visualEvidenceHits = privateHits.take(3)
                if (LocalLlamaRuntime.isLoaded()) {
                    val generated = runCatching {
                        LocalLlamaRuntime.generate(buildAiPrompt(query, privateHits), 256)
                    }.getOrNull()
                    if (generated.isNullOrBlank() ||
                        generated.contains("context", ignoreCase = true) ||
                        generated.contains("දිග වැඩියි")
                    ) {
                        "LOCAL AI සඳහා context/RAM සීමාවක් ඇති වුණා. Manual සාක්ෂි මත සාරාංශය පෙන්වයි.\n\n" +
                            SinhalaDiagnosisFormatter.format(query, privateHits)
                    } else generated
                } else {
                    SinhalaDiagnosisFormatter.format(query, privateHits)
                }
            }

            val diagramHits = runCatching {
                DocumentVault.relatedDiagramPages(
                    applicationContext,
                    query,
                    visualEvidenceHits,
                    limit = 3
                )
            }.getOrDefault(emptyList())
            val hasConfirmedDiagramText = diagramHits.any {
                !it.snippet.contains("Text/OCR සාක්ෂි නොමැති") &&
                    !it.snippet.contains("query එකට text/OCR මගින් තහවුරු කර නැත")
            }
            val previewCandidates = (diagramHits + visualEvidenceHits)
                .distinctBy { it.documentId to it.pageNumber }
                .take(MAX_DIAGRAM_PREVIEWS)
            val renderedPreviews = renderManualPagePreviews(previewCandidates)

            runOnUiThread {
                if (isFinishing || isDestroyed) {
                    renderedPreviews.forEach { if (!it.bitmap.isRecycled) it.bitmap.recycle() }
                    return@runOnUiThread
                }
                searchButton.isEnabled = true
                resultsView.text = if (requestedCodes.isEmpty() && LocalLlamaRuntime.isLoaded()) {
                    "LOCAL AI පිළිතුර (Manual සාක්ෂි සමඟ)\n\n$report"
                } else report
                showDiagramPreviews(
                    renderedPreviews,
                    hasConfirmedDiagramText
                )
            }
        }
    }

    override fun onDestroy() {
        speechRecognizer?.destroy()
        speechRecognizer = null
        previewBitmaps.forEach { if (!it.isRecycled) it.recycle() }
        previewBitmaps.clear()
        // Model inference shares this worker. Queue native cleanup after any
        // active inference/import task to avoid freeing llama.cpp concurrently.
        runCatching { worker.execute { runCatching { LocalLlamaRuntime.shutdown() } } }
        worker.shutdown()
        super.onDestroy()
    }

    companion object {
        private const val REQUEST_PDF = 1401
        private const val REQUEST_MODEL = 1402
        private const val REQUEST_REPORT_EXPORT = 1403
        private const val REQUEST_BACKUP_EXPORT = 1404
        private const val REQUEST_BACKUP_IMPORT = 1405
        private const val REQUEST_RECORD_AUDIO = 1406
        private const val REQUEST_SINHALA_OCR = 1407
        private const val MAX_DIAGRAM_PREVIEWS = 4
        private const val MAX_PREVIEW_EDGE = 1100
        private const val MAX_PREVIEW_PIXELS = 850_000
    }
}
