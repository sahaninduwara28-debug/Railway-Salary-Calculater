package lk.s14.offlineai

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.content.ClipboardManager
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.widget.EditText
import android.widget.Button
import android.widget.Toast
import com.google.zxing.integration.android.IntentIntegrator
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.concurrent.Executors

/**
 * First-run and device-approval gate.
 * No dashboard is started until a cloud-issued identity and approved device exist.
 */
class S14CloudGateActivity : Activity() {
    private val executor = Executors.newSingleThreadExecutor()
    private var busy = false
    private var invitationUsernameInput: EditText? = null
    private var invitationActivationInput: EditText? = null

    companion object {
        private const val CAMERA_PERMISSION_REQUEST = 4107
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(244, 247, 251)
        window.navigationBarColor = android.graphics.Color.rgb(244, 247, 251)
        routeStartup()
    }

    private fun routeStartup() {
        val identity = runCatching {
            S14CloudIdentityStore.all(applicationContext).values.firstOrNull()
        }.getOrElse {
            showError("ආරක්ෂිත Cloud identity file එක කියවිය නොහැක: ${it.message}")
            return
        }
        if (identity != null) {
            if (identity.pendingApproval || identity.accessToken.isBlank()) {
                showPendingApproval(identity)
            } else {
                ensureLocalAccount(identity)
            }
            return
        }

        busy = true
        executor.execute {
            val result = runCatching { S14CloudApi.bootstrapStatus() }
            runOnUiThread {
                busy = false
                result.onSuccess { status ->
                    showEnrollmentOptions(status.optBoolean("initialized", true))
                }.onFailure {
                    showError(
                        "S14 Cloud server එකට සම්බන්ධ විය නොහැක. අන්තර්ජාල සම්බන්ධතාව පරීක්ෂා කර නැවත උත්සාහ කරන්න.\n\n" +
                            (it.message ?: "Network error")
                    )
                }
            }
        }
    }

    private fun showEnrollmentOptions(initialized: Boolean) {
        val builder = AlertDialog.Builder(this)
            .setTitle("S14 Secure Registration")
            .setMessage(
                if (initialized) {
                    "මෙම S14 organization එක සකස් කරලා තියෙනවා. Dashboard එකට ඇතුළුවීමට Admin විසින් නිකුත් කළ invitation code එකක් අවශ්‍යයි."
                } else {
                    "මෙම S14 organization එක තවම ආරම්භ කර නැහැ. පළමු Master Admin account එක පමණක් bootstrap secret එකෙන් සකස් කළ හැකියි."
                }
            )
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .setCancelable(false)

        if (initialized) {
            builder.setPositiveButton("මගේ Master Admin phone එක නැවත සම්බන්ධ කරන්න") { _, _ ->
                showMasterAdminRecovery()
            }
            builder.setNeutralButton("Invitation code එකෙන් සම්බන්ධ වන්න") { _, _ ->
                showInvitationSetup()
            }
        } else {
            builder.setPositiveButton("පළමු Master Admin account එක සකස් කරන්න") { _, _ ->
                showMasterAdminSetup()
            }
            builder.setNeutralButton("Invitation code එකෙන් සම්බන්ධ වන්න") { _, _ ->
                showInvitationSetup()
            }
        }
        builder.show()
    }

    private fun showMasterAdminSetup() {
        val form = formPanel()
        val organization = field("Organization name", "S14 Railway Systems")
        val username = field("Admin username (3–32)", "")
        val displayName = field("Admin display name", "")
        val bootstrapSecret = field("Cloudflare BOOTSTRAP_SECRET", "", password = true)
        val pin = field("Local PIN (digits, 6+)", "", password = true)
        val confirm = field("Confirm local PIN", "", password = true)
        listOf(organization, username, displayName, bootstrapSecret, pin, confirm).forEach(form::addView)

        AlertDialog.Builder(this)
            .setTitle("Initial Master Admin")
            .setMessage(
                "BOOTSTRAP_SECRET අගය Cloudflare Worker → Settings → Variables and Secrets තුළ සුරැකි අගයම විය යුතුයි. එය GitHub හෝ වෙනත් තැනක සුරකින්න එපා."
            )
            .setView(ScrollView(this).apply { addView(form) })
            .setPositiveButton("Securely initialize") { _, _ ->
                val org = organization.text.toString().trim()
                val user = username.text.toString().trim().lowercase()
                val display = displayName.text.toString().trim()
                val secret = bootstrapSecret.text.toString()
                val firstPin = pin.text.toString().toCharArray()
                val secondPin = confirm.text.toString().toCharArray()
                if (secret.length < 32 || firstPin.size < 6 || firstPin.any { !it.isDigit() } ||
                    !firstPin.contentEquals(secondPin)
                ) {
                    firstPin.fill('\u0000')
                    secondPin.fill('\u0000')
                    showError("Bootstrap secret එක සහ PIN දෙක පරීක්ෂා කරන්න. PIN එක අංක 6ක් හෝ වැඩි විය යුතුයි.")
                    return@setPositiveButton
                }
                val pinForWorker = firstPin.copyOf()
                firstPin.fill('\u0000')
                secondPin.fill('\u0000')
                runSecure {
                    try {
                        val identity = S14CloudApi.bootstrap(
                            applicationContext,
                            secret,
                            org,
                            user,
                            display,
                            deviceLabel()
                        )
                        saveLocalAccount(identity, pinForWorker)
                        identity
                    } finally {
                        pinForWorker.fill('\u0000')
                    }
                }
            }
            .setNegativeButton("අවලංගු කරන්න") { _, _ -> routeStartup() }
            .setCancelable(false)
            .show()
    }

    private fun showMasterAdminRecovery() {
        val form = formPanel()
        val username = field("ඔබගේ Master Admin username", "")
        form.addView(username)

        AlertDialog.Builder(this)
            .setTitle("Master Admin – Existing Device Sign-in")
            .setMessage(
                "ඔබගේ phone එක Cloudflare හි දැනටමත් APPROVED කරලා තියෙනවා. එම phone එකේ තිබෙන Android Keystore private keys දෙකෙන්ම proof එකක් ලබාගෙන sign-in කරනවා. Recovery code එක නැවත අවශ්‍ය නැහැ; අලුත් device එකක් හෝ invitation එකක් සාදන්නේ නැහැ."
            )
            .setView(ScrollView(this).apply { addView(form) })
            .setPositiveButton("මෙම approved phone එකෙන් Sign in වන්න") { _, _ ->
                val user = username.text.toString().trim().lowercase()
                if (user.length !in 3..32) {
                    showError("Master Admin username එක නිවැරදිව ඇතුළත් කරන්න.")
                    return@setPositiveButton
                }
                runSecure {
                    S14CloudApi.recoverExistingMasterAdmin(applicationContext, user)
                }
            }
            .setNeutralButton("ආපසු") { _, _ -> routeStartup() }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .setCancelable(false)
            .show()
    }

    private fun showInvitationSetup() {
        val form = formPanel()
        val username = field("Username supplied by Admin", "")
        val activation = field("Invitation activation code", "", password = true)
        invitationUsernameInput = username
        invitationActivationInput = activation

        val scanButton = Button(this).apply {
            text = "📷  Scan invitation QR"
            isAllCaps = false
            setOnClickListener { startInvitationQrScan() }
        }
        val pasteButton = Button(this).apply {
            text = "Paste activation code"
            isAllCaps = false
            setOnClickListener {
                val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                val pasted = clipboard.primaryClip?.takeIf { it.itemCount > 0 }
                    ?.getItemAt(0)?.coerceToText(this@S14CloudGateActivity)?.toString()?.trim()
                if (pasted.isNullOrBlank()) {
                    Toast.makeText(this@S14CloudGateActivity, "Clipboard එකේ code එකක් නැහැ.", Toast.LENGTH_SHORT).show()
                } else {
                    val invitation = S14InvitationPayload.decode(pasted)
                    if (invitation != null) {
                        username.setText(invitation.username)
                        activation.setText(invitation.activationToken)
                    } else {
                        activation.setText(pasted)
                    }
                    Toast.makeText(this@S14CloudGateActivity, "Activation code paste කළා.", Toast.LENGTH_SHORT).show()
                }
            }
        }
        form.addView(username)
        form.addView(scanButton)
        form.addView(activation)
        form.addView(pasteButton)
        AlertDialog.Builder(this)
            .setTitle("Join S14 organization")
            .setMessage("Admin/Supervisor විසින් ලබාදුන් QR code එක scan කරන්න, activation code එක paste කරන්න, නැතිනම් අතින් ඇතුළත් කරන්න. Device approval ලැබෙන තුරු Dashboard එක විවෘත නොවේ.")
            .setView(ScrollView(this).apply { addView(form) })
            .setPositiveButton("Request device approval") { _, _ ->
                val user = username.text.toString().trim().lowercase()
                val token = activation.text.toString().trim()
                runSecure {
                    S14CloudApi.claimInvitation(applicationContext, user, token, deviceLabel())
                }
            }
            .setNegativeButton("අවලංගු කරන්න") { _, _ -> routeStartup() }
            .setCancelable(false)
            .show()
    }

    private fun startInvitationQrScan() {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA_PERMISSION_REQUEST)
            return
        }
        launchPortraitInvitationScanner()
    }

    private fun launchPortraitInvitationScanner() {
        runCatching {
            IntentIntegrator(this)
                .setCaptureActivity(S14PortraitCaptureActivity::class.java)
                .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
                .setPrompt("S14 invitation QR එක වෙනත් phone එකක හෝ print කළ පිටුවක පෙන්වා scan කරන්න.")
                .setBeepEnabled(false)
                .setOrientationLocked(true)
                .setCameraId(0)
                .initiateScan()
        }.onFailure {
            showError("QR scanner එක ආරම්භ කළ නොහැක: ${it.message ?: "unknown error"}")
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != CAMERA_PERMISSION_REQUEST) return
        if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            launchPortraitInvitationScanner()
        } else {
            showError("Invitation QR scan කිරීමට Camera අවසරය අවශ්‍යයි. App Settings → Permissions → Camera සක්‍රිය කර නැවත උත්සාහ කරන්න.")
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val scan = IntentIntegrator.parseActivityResult(requestCode, resultCode, data) ?: return
        val contents = scan.contents ?: return
        val invitation = S14InvitationPayload.decode(contents)
        if (invitation == null) {
            showError("මෙය වලංගු S14 invitation QR code එකක් නොවේ.")
            return
        }
        invitationUsernameInput?.setText(invitation.username)
        invitationActivationInput?.setText(invitation.activationToken)
        Toast.makeText(this, "QR එක කියවා ගත්තා. දැන් Request device approval ඔබන්න.", Toast.LENGTH_LONG).show()
    }

    private fun showPendingApproval(identity: S14CloudIdentity) {
        AlertDialog.Builder(this)
            .setTitle("S14 Device Approval Pending")
            .setMessage(
                "Username: ${identity.username}\nDevice ID: ${identity.deviceId}\n\n" +
                    "Admin/Supervisor විසින් මෙම device එක approve කරන තුරු Dashboard, Manuals සහ රහස්‍ය ලේඛන වෙත ප්‍රවේශය ලබා නොදේ."
            )
            .setPositiveButton("Approval තහවුරු කරන්න") { _, _ -> checkApproval(identity) }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .setNeutralButton("Status නැවත බලන්න") { _, _ -> checkApproval(identity) }
            .setCancelable(false)
            .show()
    }

    private fun checkApproval(identity: S14CloudIdentity) {
        runSecure {
            val approved = S14CloudApi.authenticate(applicationContext, identity)
            S14CloudIdentityStore.put(applicationContext, approved)
            approved
        }
    }

    private fun ensureLocalAccount(identity: S14CloudIdentity) {
        if (identity.pendingApproval) {
            showPendingApproval(identity)
            return
        }
        val existing = runCatching { UserAccountStore.all(applicationContext) }
            .getOrDefault(emptyList())
            .firstOrNull { it.username.equals(identity.username, true) }
        if (existing != null) {
            runCatching {
                UserAccountStore.setServerRole(applicationContext, existing.username, localRole(identity.role))
            }.onFailure { showError("Local account role update failed: ${it.message}") ; return }
            openDashboard()
        } else {
            showLocalPinSetup(identity)
        }
    }

    private fun showLocalPinSetup(identity: S14CloudIdentity) {
        val form = formPanel()
        val pin = field("Local PIN (digits, 6+)", "", password = true)
        val confirm = field("Confirm local PIN", "", password = true)
        form.addView(pin)
        form.addView(confirm)
        AlertDialog.Builder(this)
            .setTitle("Create local account PIN")
            .setMessage(
                "Cloud account එක ${identity.username} ලෙස approve කර ඇත. PIN එක මෙම phone එකේ Android Keystore මගින් ආරක්ෂිතව සුරකිනවා; Cloud වෙත යවන්නේ නැහැ."
            )
            .setView(form)
            .setPositiveButton("Create local PIN") { _, _ ->
                val a = pin.text.toString().toCharArray()
                val b = confirm.text.toString().toCharArray()
                if (a.size < 6 || a.any { !it.isDigit() } || !a.contentEquals(b)) {
                    a.fill('\u0000'); b.fill('\u0000')
                    showError("PIN දෙක සමාන විය යුතු අතර අවම වශයෙන් අංක 6ක් තිබිය යුතුයි.")
                    return@setPositiveButton
                }
                val created = runCatching {
                    saveLocalAccount(identity, a)
                }
                a.fill('\u0000'); b.fill('\u0000')
                created.onSuccess { openDashboard() }
                    .onFailure { showError("Local account එක සෑදිය නොහැක: ${it.message}") }
            }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .setCancelable(false)
            .show()
    }

    private fun saveLocalAccount(identity: S14CloudIdentity, pin: CharArray) {
        val role = localRole(identity.role)
        val users = UserAccountStore.all(applicationContext)
        val existing = users.firstOrNull { it.username.equals(identity.username, true) }
        if (existing == null) {
            UserAccountStore.create(applicationContext, identity.username, role, pin.copyOf())
        } else {
            UserAccountStore.setServerRole(applicationContext, identity.username, role)
            UserAccountStore.updatePin(applicationContext, identity.username, pin.copyOf())
        }
        S14CloudIdentityStore.put(applicationContext, identity)
    }

    private fun localRole(serverRole: String): String = when (serverRole.lowercase()) {
        "master_admin" -> LocalUserAccount.ROLE_MASTER_ADMIN
        "supervisor" -> LocalUserAccount.ROLE_SUPERVISOR
        "technician" -> LocalUserAccount.ROLE_TECHNICIAN
        else -> throw IllegalArgumentException("Unsupported S14 server role.")
    }

    private fun deviceLabel(): String =
        "${Build.MANUFACTURER} ${Build.MODEL}".trim().take(80).ifBlank { "Android device" }

    private fun formPanel() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(20, 12, 20, 12)
    }

    private fun field(hintText: String, initial: String, password: Boolean = false): EditText =
        EditText(this).apply {
            hint = hintText
            setText(initial)
            textSize = 15f
            setSingleLine(true)
            inputType = if (password) {
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            } else {
                InputType.TYPE_CLASS_TEXT
            }
        }

    private fun runSecure(task: () -> Any) {
        if (busy) return
        busy = true
        executor.execute {
            val result = runCatching(task)
            runOnUiThread {
                busy = false
                result.onSuccess {
                    when (it) {
                        is S14CloudIdentity -> {
                            if (it.pendingApproval || it.accessToken.isBlank()) showPendingApproval(it)
                            else ensureLocalAccount(it)
                        }
                        else -> openDashboard()
                    }
                }.onFailure { error ->
                    val message = when (error) {
                        is S14ApiException -> error.message + " (" + error.errorCode + ")"
                        else -> error.message ?: "S14 secure registration failed."
                    }
                    showError(message)
                }
            }
        }
    }

    private fun showError(message: String) {
        AlertDialog.Builder(this)
            .setTitle("S14 Secure Access")
            .setMessage(message)
            .setPositiveButton("නැවත උත්සාහ කරන්න") { _, _ -> routeStartup() }
            .setNegativeButton("පිටවන්න") { _, _ -> finish() }
            .setCancelable(false)
            .show()
    }

    private fun openDashboard() {
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }
}
