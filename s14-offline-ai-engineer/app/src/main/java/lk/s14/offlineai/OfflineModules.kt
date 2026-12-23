package lk.s14.offlineai

import android.content.Context
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.KeyGenerator

data class FaultCodeRecord(
    val code: String,
    val description: String,
    val documentName: String,
    val pageNumber: Int,
    val extraction: String,
    val documentId: String
)

data class MaintenanceRecord(
    val id: String,
    val date: String,
    val powerCar: String,
    val faultCode: String,
    val symptom: String,
    val action: String,
    val result: String,
    val notes: String,
    val createdAt: Long
)

object FaultCodeIndex {
    private val codePattern = Regex(
        """(?<!\d)(\d{6})(?!\d)\s*:?\s*(.+?)(?=\s+(?<!\d)\d{6}(?!\d)\s*:?\s*|$)""",
        setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
    )

    fun all(context: Context): List<FaultCodeRecord> =
        extract(DocumentVault.allIndexedPages(context))

    /** Pure parser so code extraction rules can be tested without confidential manuals. */
    fun extract(pages: List<IndexedPageRef>): List<FaultCodeRecord> {
        val records = mutableMapOf<String, FaultCodeRecord>()
        pages.forEach { page ->
            codePattern.findAll(page.text).forEach codeLoop@{ match ->
                val code = match.groupValues[1]
                val description = match.groupValues[2]
                    .replace(Regex("\\s+"), " ")
                    .trim()
                    .trim('-', ':', ';', '.', ' ')
                    .take(320)
                val firstColon = description.indexOf(':')
                // Fault-code rows in the indexed fault-code tables use a component
                // label before a colon. This rejects document IDs and unrelated
                // six-digit numbers elsewhere on a PDF page.
                if (description.length < 5 || firstColon !in 1..80) return@codeLoop
                val existing = records[code]
                if (existing == null || description.length > existing.description.length) {
                    records[code] = FaultCodeRecord(
                        code = code,
                        description = description,
                        documentName = page.documentName,
                        pageNumber = page.pageNumber,
                        extraction = page.extraction,
                        documentId = page.documentId
                    )
                }
            }
        }
        return records.values.sortedBy { it.code }
    }

    /** Keep only excerpts containing the exact requested fault-code number. */
    fun onlyExactCodeHits(hits: List<SearchHit>, codes: Set<String>): List<SearchHit> {
        if (codes.isEmpty()) return hits
        return hits.filter { hit ->
            codes.any { code ->
                Regex("""(?<!\\d)${Regex.escape(code)}(?!\\d)""")
                    .containsMatchIn(hit.snippet)
            }
        }
    }

    fun find(context: Context, query: String, limit: Int = 30): List<FaultCodeRecord> {
        val records = all(context)
        val normalized = query.trim().lowercase()
        if (normalized.isBlank()) return records.take(limit)
        val exactCodes = Regex("""\b\d{6}\b""").findAll(normalized).map { it.value }.toSet()
        return records.filter { record ->
            (exactCodes.isNotEmpty() && record.code in exactCodes) ||
                record.code.contains(normalized) ||
                record.description.lowercase().contains(normalized)
        }.take(limit)
    }
}

object MaintenanceStore {
    private const val KEY_ALIAS = "s14_maintenance_history_v1"
    private const val FILE_NAME = "s14-maintenance-history.enc"
    private const val IV_BYTES = 12
    private const val MAX_BACKUP_BYTES = 20L * 1024L * 1024L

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

    private fun parseRecord(json: JSONObject) = MaintenanceRecord(
        id = json.getString("id"),
        date = json.optString("date"),
        powerCar = json.optString("powerCar"),
        faultCode = json.optString("faultCode"),
        symptom = json.optString("symptom"),
        action = json.optString("action"),
        result = json.optString("result"),
        notes = json.optString("notes"),
        createdAt = json.optLong("createdAt")
    )

    private fun recordJson(record: MaintenanceRecord) = JSONObject()
        .put("id", record.id)
        .put("date", record.date)
        .put("powerCar", record.powerCar)
        .put("faultCode", record.faultCode)
        .put("symptom", record.symptom)
        .put("action", record.action)
        .put("result", record.result)
        .put("notes", record.notes)
        .put("createdAt", record.createdAt)

    private fun readRecords(file: File): List<MaintenanceRecord> {
        val encrypted = file.readBytes()
        val plain = try {
            decrypt(encrypted, key())
        } finally {
            encrypted.fill(0)
        }
        return try {
            val array = JSONArray(String(plain, Charsets.UTF_8))
            (0 until array.length()).map { index ->
                parseRecord(array.getJSONObject(index))
            }.sortedByDescending { it.createdAt }
        } finally {
            plain.fill(0)
        }
    }

    @Synchronized
    fun all(context: Context): List<MaintenanceRecord> {
        val file = File(context.filesDir, FILE_NAME)
        val backup = File(context.filesDir, "$FILE_NAME.backup")
        if (!file.exists() && backup.isFile) {
            check(backup.renameTo(file)) { "Maintenance history backup could not be recovered." }
        }
        if (!file.isFile) return emptyList()
        return try {
            readRecords(file)
        } catch (primaryError: Exception) {
            if (!backup.isFile) throw primaryError
            file.delete()
            check(backup.renameTo(file)) { "Maintenance history backup restore failed." }
            readRecords(file)
        }
    }

    @Synchronized
    fun add(context: Context, record: MaintenanceRecord) {
        val updated = (all(context) + record).distinctBy { it.id }.take(5000)
        save(context, updated)
    }

    @Synchronized
    fun replace(context: Context, records: List<MaintenanceRecord>) {
        save(context, records.distinctBy { it.id }.take(5000))
    }

    private fun save(context: Context, records: List<MaintenanceRecord>) {
        val array = JSONArray()
        records.forEach { array.put(recordJson(it)) }
        val plain = array.toString().toByteArray(Charsets.UTF_8)
        val encrypted = try {
            encrypt(plain, key())
        } finally {
            plain.fill(0)
        }
        val destination = File(context.filesDir, FILE_NAME)
        val temporary = File(context.filesDir, "$FILE_NAME.tmp")
        val backup = File(context.filesDir, "$FILE_NAME.backup")
        try {
            FileOutputStream(temporary).use { it.write(encrypted) }
            backup.delete()
            if (destination.exists()) {
                check(destination.renameTo(backup)) {
                    "Existing maintenance history could not be backed up."
                }
            }
            if (!temporary.renameTo(destination)) {
                if (backup.exists()) {
                    check(backup.renameTo(destination)) {
                        "New history save failed and previous history could not be restored."
                    }
                }
                throw IllegalStateException("Maintenance history save failed.")
            }
            backup.delete()
        } finally {
            encrypted.fill(0)
            temporary.delete()
        }
    }

    private fun encrypt(plain: ByteArray, secret: SecretKey): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secret)
        return cipher.iv + cipher.doFinal(plain)
    }

    private fun decrypt(encrypted: ByteArray, secret: SecretKey): ByteArray {
        require(encrypted.size > IV_BYTES + 16) { "Encrypted history file is too small." }
        val iv = encrypted.copyOfRange(0, IV_BYTES)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, iv))
        return cipher.doFinal(encrypted, IV_BYTES, encrypted.size - IV_BYTES)
    }

    fun exportEncryptedBackup(context: Context, uri: Uri, passphrase: CharArray) {
        var plain = ByteArray(0)
        var salt = ByteArray(0)
        var iv = ByteArray(0)
        var derived = ByteArray(0)
        var encrypted = ByteArray(0)
        var spec: PBEKeySpec? = null
        try {
            require(passphrase.size >= 10) { "Backup password must contain at least 10 characters." }
            plain = JSONArray().also { array ->
                all(context).forEach { array.put(recordJson(it)) }
            }.toString().toByteArray(Charsets.UTF_8)
            val random = SecureRandom()
            salt = ByteArray(16).also(random::nextBytes)
            iv = ByteArray(IV_BYTES).also(random::nextBytes)
            spec = PBEKeySpec(passphrase, salt, 180_000, 256)
            derived = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(spec).encoded
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.ENCRYPT_MODE,
                javax.crypto.spec.SecretKeySpec(derived, "AES"),
                GCMParameterSpec(128, iv)
            )
            encrypted = cipher.doFinal(plain)
            context.contentResolver.openOutputStream(uri, "w")?.use { output ->
                output.write("S14BKP1".toByteArray(Charsets.US_ASCII))
                output.write(salt)
                output.write(iv)
                output.write(encrypted)
            } ?: throw IllegalStateException("Could not save backup file.")
        } finally {
            spec?.clearPassword()
            plain.fill(0)
            salt.fill(0)
            iv.fill(0)
            derived.fill(0)
            encrypted.fill(0)
            passphrase.fill('\u0000')
        }
    }

    fun restoreEncryptedBackup(context: Context, uri: Uri, passphrase: CharArray) {
        var bytes = ByteArray(0)
        var salt = ByteArray(0)
        var iv = ByteArray(0)
        var encrypted = ByteArray(0)
        var derived = ByteArray(0)
        var plain = ByteArray(0)
        var spec: PBEKeySpec? = null
        try {
            require(passphrase.size >= 10) { "Backup password must contain at least 10 characters." }
            bytes = context.contentResolver.openInputStream(uri)?.use { input ->
                val output = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(64 * 1024)
                var total = 0L
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    if (count == 0) continue
                    total += count
                    require(total <= MAX_BACKUP_BYTES) {
                        "Backup file එක විශාලයි. උපරිම restore size එක 20MB."
                    }
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            } ?: throw IllegalStateException("Could not read backup file.")

            val magic = "S14BKP1".toByteArray(Charsets.US_ASCII)
            require(bytes.size > magic.size + 16 + IV_BYTES + 16) { "Backup file is incomplete." }
            require(bytes.copyOfRange(0, magic.size).contentEquals(magic)) {
                "This is not an S14 backup file."
            }
            val saltStart = magic.size
            salt = bytes.copyOfRange(saltStart, saltStart + 16)
            iv = bytes.copyOfRange(saltStart + 16, saltStart + 16 + IV_BYTES)
            encrypted = bytes.copyOfRange(saltStart + 16 + IV_BYTES, bytes.size)
            spec = PBEKeySpec(passphrase, salt, 180_000, 256)
            derived = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(spec).encoded
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                javax.crypto.spec.SecretKeySpec(derived, "AES"),
                GCMParameterSpec(128, iv)
            )
            plain = cipher.doFinal(encrypted)
            val array = JSONArray(String(plain, Charsets.UTF_8))
            require(array.length() <= 5000) { "Backup has too many records." }
            val records = (0 until array.length()).map { parseRecord(array.getJSONObject(it)) }
            // Save only after all records and the GCM authentication tag are valid.
            replace(context, records)
        } finally {
            spec?.clearPassword()
            bytes.fill(0)
            salt.fill(0)
            iv.fill(0)
            encrypted.fill(0)
            derived.fill(0)
            plain.fill(0)
            passphrase.fill('\u0000')
        }
    }

}

object S14Dictionary {
    val entries = listOf(
        "Starter Motor" to "එන්ජිම ආරම්භයේදී crank කිරීමට භාවිතා කරන විදුලි මෝටරය.",
        "Starting Circuit" to "එන්ජිම ආරම්භ කිරීමට අදාළ පාලන හා විදුලි පරිපථය.",
        "Fuel Injection" to "ඉන්ධන නියමිත පීඩනයෙන් හා ප්‍රමාණයෙන් එන්ජිමට විදීම.",
        "Lubrication" to "චලනය වන කොටස් අතර ඝර්ෂණය අඩු කිරීමට තෙල් සැපයීම.",
        "Alternator" to "එන්ජිමෙන් ලැබෙන යාන්ත්‍රික ශක්තියෙන් විදුලිය නිපදවන උපාංගය.",
        "Cooling System" to "එන්ජිමේ උෂ්ණත්වය පාලනය කරන සිසිලන පද්ධතිය.",
        "CAN Communication" to "පාලන ඒකක අතර දත්ත හුවමාරු කරන සන්නිවේදන ජාලය.",
        "ECU" to "Engine හෝ වෙනත් පද්ධතියක් පාලනය කරන Electronic Control Unit එක.",
        "PAU Engine" to "Manual එකේ භාවිතා වන පද්ධති නාමය; නිශ්චිත ක්‍රියාකාරීත්වය අදාළ OEM ලේඛනයෙන් තහවුරු කළ යුතුයි.",
        "Fault Code" to "පාලන පද්ධතියක හඳුනාගත් දෝෂයක් සඳහා පෙන්වන හඳුනාගැනීමේ අංකය.",
        "Cranking" to "Starter මඟින් එන්ජිම හැරවීම; එය එන්ජිම පණගැන්වීම සමඟ එකම දෙයක් නොවේ.",
        "LOTO" to "Lockout/Tagout — උපකරණය ආරක්ෂිතව වෙන් කර අහඹු නැවත energize වීම වැළැක්වීමේ ක්‍රමය."
    )

    fun search(query: String): List<Pair<String, String>> {
        val q = query.trim().lowercase()
        if (q.isBlank()) return entries
        return entries.filter { (term, meaning) ->
            term.lowercase().contains(q) || meaning.lowercase().contains(q)
        }
    }
}

object MaintenancePdfReport {
    fun write(context: Context, uri: Uri) {
        val records = MaintenanceStore.all(context)
        val document = PdfDocument()
        val pageWidth = 595
        val pageHeight = 842
        val margin = 40f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 11f
            typeface = Typeface.create("sans-serif", Typeface.NORMAL)
            color = android.graphics.Color.BLACK
        }
        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 18f
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            color = android.graphics.Color.BLACK
        }
        val lines = mutableListOf<String>()
        lines += "S14 Maintenance History Report"
        lines += "Generated locally on this device"
        lines += "Records: " + records.size
        lines += ""
        if (records.isEmpty()) lines += "No maintenance records have been saved."
        records.forEachIndexed { index, record ->
            lines += (index + 1).toString() + ". " + record.date + " | Power Car: " +
                record.powerCar.ifBlank { "Not entered" }
            lines += "Fault Code: " + record.faultCode.ifBlank { "Not entered" }
            lines += "Symptom: " + record.symptom
            lines += "Inspection / Action: " + record.action
            lines += "Result: " + record.result
            if (record.notes.isNotBlank()) lines += "Notes: " + record.notes
            lines += ""
        }
        val wrapped = mutableListOf<String>()
        lines.forEach { line ->
            if (line.isBlank()) {
                wrapped += ""
            } else {
                var current = ""
                line.split(Regex("\\s+")).forEach { word ->
                    val next = if (current.isEmpty()) word else current + " " + word
                    if (paint.measureText(next) > pageWidth - margin * 2 && current.isNotEmpty()) {
                        wrapped += current
                        current = word
                    } else current = next
                }
                if (current.isNotEmpty()) wrapped += current
            }
        }

        var pageNumber = 1
        var lineIndex = 0
        try {
            while (lineIndex < wrapped.size) {
                val info = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNumber).create()
                val page = document.startPage(info)
                val canvas = page.canvas
                var y = margin + 24f
                if (pageNumber == 1) {
                    canvas.drawText(wrapped.firstOrNull().orEmpty(), margin, y, titlePaint)
                    lineIndex++
                    y += 26f
                }
                while (lineIndex < wrapped.size && y < pageHeight - margin) {
                    canvas.drawText(wrapped[lineIndex], margin, y, paint)
                    y += 17f
                    lineIndex++
                }
                document.finishPage(page)
                pageNumber++
            }
            context.contentResolver.openOutputStream(uri, "w")?.use { document.writeTo(it) }
                ?: throw IllegalStateException("Could not save PDF report.")
        } finally {
            document.close()
        }
    }
}


object AppLock {
    private const val PREFS = "s14_private_access"
    private const val SALT_KEY = "pin_salt"
    private const val HASH_KEY = "pin_hash"
    private const val ITERATIONS = 150_000

    fun isConfigured(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).contains(HASH_KEY)

    fun setPin(context: Context, pin: CharArray) {
        var salt = ByteArray(0)
        var spec: PBEKeySpec? = null
        try {
            require(pin.size >= 6 && pin.all { it.isDigit() }) {
                "PIN එක අංක 6ක් හෝ ඊට වැඩි විය යුතුයි."
            }
            salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
            spec = PBEKeySpec(pin, salt, ITERATIONS, 256)
            val hash = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(spec).encoded
            try {
                val saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putString(SALT_KEY, android.util.Base64.encodeToString(salt, android.util.Base64.NO_WRAP))
                    .putString(HASH_KEY, android.util.Base64.encodeToString(hash, android.util.Base64.NO_WRAP))
                    .commit()
                check(saved) { "PIN එක ආරක්ෂිතව සුරැකීමට නොහැකි වුණා." }
            } finally {
                hash.fill(0)
            }
        } finally {
            spec?.clearPassword()
            pin.fill('\u0000')
            salt.fill(0)
        }
    }

    fun verify(context: Context, pin: CharArray): Boolean {
        var salt = ByteArray(0)
        var expected = ByteArray(0)
        var spec: PBEKeySpec? = null
        return try {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val saltText = prefs.getString(SALT_KEY, null) ?: return false
            val hashText = prefs.getString(HASH_KEY, null) ?: return false
            salt = android.util.Base64.decode(saltText, android.util.Base64.NO_WRAP)
            expected = android.util.Base64.decode(hashText, android.util.Base64.NO_WRAP)
            spec = PBEKeySpec(pin, salt, ITERATIONS, 256)
            val actual = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(spec).encoded
            try {
                java.security.MessageDigest.isEqual(expected, actual)
            } finally {
                actual.fill(0)
            }
        } finally {
            spec?.clearPassword()
            pin.fill('\u0000')
            salt.fill(0)
            expected.fill(0)
        }
    }
}
