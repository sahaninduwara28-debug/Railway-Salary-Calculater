package lk.s14.offlineai

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.ByteArrayInputStream
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.SecretKeySpec
import javax.crypto.spec.PBEKeySpec
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Device-local encrypted store for checklists, shift handovers, parts, photo evidence,
 * training scores and their metadata. No cloud sync or network access is used.
 */
object MaintenanceWorkspaceStore {
    private const val KEY_ALIAS = "s14_workspace_v1"
    private const val STATE_FILE = "s14-workspace.enc"
    private const val IV_BYTES = 12
    private const val MAX_PHOTO_BYTES = 15L * 1024L * 1024L
    private const val MAX_PHOTO_PIXELS = 50_000_000L

    private fun root(context: Context): File =
        File(context.filesDir, "s14-workspace").apply { mkdirs() }

    private fun photosDirectory(context: Context): File =
        File(root(context), "photos").apply { mkdirs() }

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

    private fun encrypt(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return cipher.iv + cipher.doFinal(plain)
    }

    private fun decrypt(encrypted: ByteArray): ByteArray {
        require(encrypted.size > IV_BYTES + 16) { "Encrypted workspace data is incomplete." }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            Cipher.DECRYPT_MODE,
            key(),
            GCMParameterSpec(128, encrypted.copyOfRange(0, IV_BYTES))
        )
        return cipher.doFinal(encrypted, IV_BYTES, encrypted.size - IV_BYTES)
    }

    private fun readState(context: Context): JSONObject {
        val directory = root(context)
        val file = File(directory, STATE_FILE)
        val backup = File(directory, "$STATE_FILE.backup")
        if (!file.isFile && backup.isFile) {
            check(backup.renameTo(file)) { "Previous encrypted workspace data could not be restored." }
        }
        if (file.isFile && backup.exists()) backup.delete()
        if (!file.isFile) return JSONObject()
        val encrypted = file.readBytes()
        val plain = try {
            decrypt(encrypted)
        } finally {
            encrypted.fill(0)
        }
        return try {
            JSONObject(String(plain, Charsets.UTF_8))
        } finally {
            plain.fill(0)
        }
    }

    private fun writeState(context: Context, state: JSONObject) {
        val directory = root(context)
        val destination = File(directory, STATE_FILE)
        val temporary = File(directory, "$STATE_FILE.tmp")
        val backup = File(directory, "$STATE_FILE.backup")
        val plain = state.toString().toByteArray(Charsets.UTF_8)
        val encrypted = try {
            encrypt(plain)
        } finally {
            plain.fill(0)
        }
        try {
            FileOutputStream(temporary).use { output ->
                output.write(encrypted)
                output.fd.sync()
            }
            backup.delete()
            if (destination.exists()) {
                check(destination.renameTo(backup)) {
                    "පැරණි workspace data එක ආරක්ෂිතව තබාගත නොහැක."
                }
            }
            if (!temporary.renameTo(destination)) {
                if (backup.exists()) backup.renameTo(destination)
                throw IllegalStateException("Workspace data එක සුරැකීමට නොහැකි වුණා.")
            }
            backup.delete()
        } finally {
            encrypted.fill(0)
            temporary.delete()
        }
    }

    private fun array(state: JSONObject, name: String): JSONArray =
        state.optJSONArray(name) ?: JSONArray().also { state.put(name, it) }

    @Synchronized
    fun allChecklists(context: Context): List<DailyChecklistRecord> {
        val items = array(readState(context), "checklists")
        return (0 until items.length()).mapNotNull { index ->
            runCatching {
                val row = items.getJSONObject(index)
                val checks = row.optJSONArray("items") ?: JSONArray()
                DailyChecklistRecord(
                    id = row.getString("id"),
                    date = row.getString("date"),
                    powerCar = row.getString("powerCar"),
                    technician = row.getString("technician"),
                    items = (0 until checks.length()).mapNotNull { j ->
                        checks.optJSONObject(j)?.let { check ->
                            ChecklistItemStatus(
                                itemId = check.getString("itemId"),
                                label = check.getString("label"),
                                status = check.getString("status")
                            )
                        }
                    },
                    notes = row.optString("notes"),
                    createdAt = row.optLong("createdAt")
                )
            }.getOrNull()
        }.sortedByDescending { it.createdAt }
    }

    @Synchronized
    fun saveChecklist(context: Context, record: DailyChecklistRecord) {
        require(record.id.isNotBlank() && record.date.length <= 20)
        require(record.powerCar in setOf("210", "212", "Unknown"))
        require(record.items.size in 1..40)
        require(record.items.all {
            it.itemId.length <= 64 && it.label.length <= 240 &&
                it.status in WorkspaceDefaults.checklistStatuses
        })
        val state = readState(context)
        val records = array(state, "checklists")
        records.put(
            JSONObject()
                .put("id", record.id)
                .put("date", record.date)
                .put("powerCar", record.powerCar)
                .put("technician", record.technician.take(80))
                .put("items", JSONArray().also { list ->
                    record.items.forEach { item ->
                        list.put(
                            JSONObject()
                                .put("itemId", item.itemId)
                                .put("label", item.label)
                                .put("status", item.status)
                        )
                    }
                })
                .put("notes", record.notes.take(3000))
                .put("createdAt", record.createdAt)
        )
        trimArray(records, MAX_CHECKLISTS)
        writeState(context, state)
    }

    @Synchronized
    fun allHandovers(context: Context): List<ShiftHandoverRecord> {
        val items = array(readState(context), "handovers")
        return (0 until items.length()).mapNotNull { index ->
            runCatching {
                val row = items.getJSONObject(index)
                ShiftHandoverRecord(
                    id = row.getString("id"),
                    date = row.getString("date"),
                    powerCar = row.getString("powerCar"),
                    fromShift = row.getString("fromShift"),
                    toShift = row.getString("toShift"),
                    handedBy = row.getString("handedBy"),
                    receivedBy = row.getString("receivedBy"),
                    completedWork = row.optString("completedWork"),
                    pendingWork = row.optString("pendingWork"),
                    activeFaults = row.optString("activeFaults"),
                    safetyNotes = row.optString("safetyNotes"),
                    createdAt = row.optLong("createdAt")
                )
            }.getOrNull()
        }.sortedByDescending { it.createdAt }
    }

    @Synchronized
    fun saveHandover(context: Context, record: ShiftHandoverRecord) {
        require(record.id.isNotBlank() && record.date.length <= 20)
        require(record.powerCar in setOf("210", "212", "Unknown"))
        require(record.fromShift.length <= 80 && record.toShift.length <= 80)
        val state = readState(context)
        val records = array(state, "handovers")
        records.put(
            JSONObject()
                .put("id", record.id)
                .put("date", record.date)
                .put("powerCar", record.powerCar)
                .put("fromShift", record.fromShift.take(80))
                .put("toShift", record.toShift.take(80))
                .put("handedBy", record.handedBy.take(80))
                .put("receivedBy", record.receivedBy.take(80))
                .put("completedWork", record.completedWork.take(5000))
                .put("pendingWork", record.pendingWork.take(5000))
                .put("activeFaults", record.activeFaults.take(3000))
                .put("safetyNotes", record.safetyNotes.take(3000))
                .put("createdAt", record.createdAt)
        )
        trimArray(records, MAX_HANDOVERS)
        writeState(context, state)
    }

    @Synchronized
    fun allParts(context: Context): List<SparePartRecord> {
        val items = array(readState(context), "parts")
        return (0 until items.length()).mapNotNull { index ->
            runCatching {
                val row = items.getJSONObject(index)
                SparePartRecord(
                    id = row.getString("id"),
                    partNumber = row.getString("partNumber"),
                    name = row.getString("name"),
                    system = row.optString("system"),
                    powerCar = row.optString("powerCar", "Unknown"),
                    stockQuantity = row.optInt("stockQuantity"),
                    faultCode = row.optString("faultCode"),
                    documentId = row.optString("documentId"),
                    documentName = row.optString("documentName"),
                    pageNumber = row.optInt("pageNumber"),
                    notes = row.optString("notes"),
                    updatedAt = row.optLong("updatedAt")
                )
            }.getOrNull()
        }.sortedBy { it.partNumber.lowercase() }
    }

    @Synchronized
    fun savePart(context: Context, record: SparePartRecord) {
        require(record.id.isNotBlank())
        require(record.partNumber.isNotBlank() && record.partNumber.length <= 100)
        require(record.name.isNotBlank() && record.name.length <= 180)
        require(record.stockQuantity in 0..1_000_000)
        require(record.powerCar in setOf("210", "212", "Unknown"))
        val state = readState(context)
        val records = array(state, "parts")
        val replacement = JSONObject()
            .put("id", record.id)
            .put("partNumber", record.partNumber.trim().take(100))
            .put("name", record.name.trim().take(180))
            .put("system", record.system.take(120))
            .put("powerCar", record.powerCar)
            .put("stockQuantity", record.stockQuantity)
            .put("faultCode", record.faultCode.take(20))
            .put("documentId", record.documentId.take(64))
            .put("documentName", record.documentName.take(180))
            .put("pageNumber", record.pageNumber.coerceIn(0, 10000))
            .put("notes", record.notes.take(2000))
            .put("updatedAt", record.updatedAt)
        var replaced = false
        for (index in 0 until records.length()) {
            val existing = records.optJSONObject(index) ?: continue
            if (existing.optString("id") == record.id ||
                existing.optString("partNumber").equals(record.partNumber.trim(), ignoreCase = true)
            ) {
                records.put(index, replacement)
                replaced = true
                break
            }
        }
        if (!replaced) records.put(replacement)
        trimArray(records, MAX_PARTS)
        writeState(context, state)
    }

    @Synchronized
    fun deletePart(context: Context, id: String): Boolean {
        val state = readState(context)
        val records = array(state, "parts")
        val kept = JSONArray()
        var deleted = false
        for (index in 0 until records.length()) {
            val item = records.optJSONObject(index) ?: continue
            if (item.optString("id") == id) deleted = true else kept.put(item)
        }
        if (deleted) {
            state.put("parts", kept)
            writeState(context, state)
        }
        return deleted
    }

    @Synchronized
    fun allPhotos(context: Context): List<PhotoEvidenceRecord> {
        val items = array(readState(context), "photos")
        return (0 until items.length()).mapNotNull { index ->
            runCatching {
                val row = items.getJSONObject(index)
                PhotoEvidenceRecord(
                    id = row.getString("id"),
                    date = row.getString("date"),
                    powerCar = row.getString("powerCar"),
                    faultCode = row.optString("faultCode"),
                    description = row.getString("description"),
                    fileName = row.getString("fileName"),
                    mimeType = row.getString("mimeType"),
                    sizeBytes = row.getLong("sizeBytes"),
                    sha256 = row.getString("sha256"),
                    createdBy = row.getString("createdBy"),
                    createdAt = row.optLong("createdAt")
                )
            }.getOrNull()
        }.sortedByDescending { it.createdAt }
    }

    @Synchronized
    fun importPhoto(
        context: Context,
        uri: Uri,
        date: String,
        powerCar: String,
        faultCode: String,
        description: String,
        createdBy: String
    ): PhotoEvidenceRecord {
        require(powerCar in setOf("210", "212", "Unknown"))
        require(date.length <= 20 && description.isNotBlank() && description.length <= 1000)
        val resolver = context.contentResolver
        val mime = resolver.getType(uri)?.lowercase() ?: "image/jpeg"
        require(mime.startsWith("image/")) { "ඡායාරූප ගොනුවක් තෝරන්න." }

        val originalName = resolver.query(uri, null, null, null, null)?.use { cursor ->
            val column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (column >= 0 && cursor.moveToFirst()) cursor.getString(column) else null
        } ?: "maintenance-photo"
        val plain = resolver.openInputStream(uri)?.use { input ->
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(64 * 1024)
            var total = 0L
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                if (count == 0) continue
                total += count
                require(total <= MAX_PHOTO_BYTES) {
                    "ඡායාරූපය විශාලයි. උපරිමය 15MB."
                }
                output.write(buffer, 0, count)
            }
            output.toByteArray()
        } ?: throw IllegalStateException("ඡායාරූපය කියවිය නොහැක.")

        val encryptedFile = File(photosDirectory(context), UUID.randomUUID().toString() + ".enc")
        try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(plain, 0, plain.size, bounds)
            require(bounds.outWidth > 0 && bounds.outHeight > 0) {
                "මෙම image file එක විවෘත කළ නොහැක."
            }
            require(bounds.outWidth.toLong() * bounds.outHeight.toLong() <= MAX_PHOTO_PIXELS) {
                "Image resolution එක ඉතා විශාලයි."
            }

            val digest = MessageDigest.getInstance("SHA-256")
                .digest(plain).joinToString("") { "%02x".format(it) }
            val encrypted = encrypt(plain)
            try {
                FileOutputStream(encryptedFile).use { output ->
                    output.write(encrypted)
                    output.fd.sync()
                }
            } finally {
                encrypted.fill(0)
            }

            val record = PhotoEvidenceRecord(
                id = encryptedFile.name.removeSuffix(".enc"),
                date = date,
                powerCar = powerCar,
                faultCode = faultCode.trim().take(20),
                description = description.trim().take(1000),
                fileName = originalName.replace(Regex("[^A-Za-z0-9._ -]"), "_").take(120),
                mimeType = mime.take(80),
                sizeBytes = plain.size.toLong(),
                sha256 = digest,
                createdBy = createdBy.take(80),
                createdAt = System.currentTimeMillis()
            )
            val state = readState(context)
            val photos = array(state, "photos")
            val expiredIds = mutableListOf<String>()
            while (photos.length() >= MAX_PHOTOS) {
                photos.optJSONObject(0)?.optString("id")?.takeIf { it.isNotBlank() }?.let(expiredIds::add)
                photos.remove(0)
            }
            photos.put(photoToJson(record))
            writeState(context, state)
            expiredIds.forEach { expiredId ->
                File(photosDirectory(context), "$expiredId.enc").delete()
            }
            return record
        } catch (error: Exception) {
            encryptedFile.delete()
            throw error
        } finally {
            plain.fill(0)
        }
    }

    @Synchronized
    fun decryptPhotoToCache(context: Context, id: String): File {
        require(id.matches(Regex("[A-Fa-f0-9-]{20,40}"))) { "Invalid photo reference." }
        val encryptedFile = File(photosDirectory(context), "$id.enc")
        require(encryptedFile.isFile) { "Encrypted photo not found." }
        require(encryptedFile.length() <= MAX_PHOTO_BYTES + IV_BYTES + 16) {
            "Encrypted photo exceeds the supported size."
        }
        val encrypted = encryptedFile.readBytes()
        val plain = try {
            decrypt(encrypted)
        } finally {
            encrypted.fill(0)
        }
        val temporary = File.createTempFile("s14-photo-", ".img", context.cacheDir)
        try {
            FileOutputStream(temporary).use { output ->
                output.write(plain)
                output.fd.sync()
            }
            return temporary
        } catch (error: Exception) {
            temporary.delete()
            throw error
        } finally {
            plain.fill(0)
        }
    }

    @Synchronized
    fun deletePhoto(context: Context, id: String): Boolean {
        require(id.matches(Regex("[A-Fa-f0-9-]{20,40}"))) { "Invalid photo reference." }
        val state = readState(context)
        val records = array(state, "photos")
        val kept = JSONArray()
        var deleted = false
        for (index in 0 until records.length()) {
            val item = records.optJSONObject(index) ?: continue
            if (item.optString("id") == id) deleted = true else kept.put(item)
        }
        if (!deleted) return false
        val file = File(photosDirectory(context), "$id.enc")
        val pendingDelete = File(file.parentFile, "$id.enc.delete-pending")
        pendingDelete.delete()
        var fileMoved = false
        try {
            if (file.exists()) {
                check(file.renameTo(pendingDelete)) {
                    "Encrypted photo could not be staged for removal."
                }
                fileMoved = true
            }
            state.put("photos", kept)
            writeState(context, state)
            if (fileMoved && !pendingDelete.delete()) {
                throw IllegalStateException("Encrypted photo cleanup is pending; reopen Workspace to retry.")
            }
            return true
        } catch (error: Exception) {
            if (fileMoved && pendingDelete.exists() && !file.exists()) {
                pendingDelete.renameTo(file)
            }
            throw error
        }
    }

    @Synchronized
    fun allTrainingAttempts(context: Context): List<TrainingAttempt> {
        val items = array(readState(context), "training")
        return (0 until items.length()).mapNotNull { index ->
            runCatching {
                val row = items.getJSONObject(index)
                TrainingAttempt(
                    id = row.getString("id"),
                    date = row.getString("date"),
                    username = row.optString("username"),
                    questionCode = row.getString("questionCode"),
                    selectedCode = row.getString("selectedCode"),
                    correct = row.getBoolean("correct"),
                    documentName = row.optString("documentName"),
                    pageNumber = row.optInt("pageNumber"),
                    createdAt = row.optLong("createdAt")
                )
            }.getOrNull()
        }.sortedByDescending { it.createdAt }
    }

    @Synchronized
    fun saveTrainingAttempt(context: Context, record: TrainingAttempt) {
        require(record.questionCode.matches(Regex("\\d{6}")))
        require(record.selectedCode.matches(Regex("\\d{6}")))
        val state = readState(context)
        val records = array(state, "training")
        records.put(
            JSONObject()
                .put("id", record.id)
                .put("date", record.date)
                .put("username", record.username.take(80))
                .put("questionCode", record.questionCode)
                .put("selectedCode", record.selectedCode)
                .put("correct", record.correct)
                .put("documentName", record.documentName.take(180))
                .put("pageNumber", record.pageNumber.coerceAtLeast(0))
                .put("createdAt", record.createdAt)
        )
        trimArray(records, MAX_TRAINING)
        writeState(context, state)
    }


    /**
     * Portable password-encrypted backup for Workspace records and photo evidence.
     * Confidential source PDFs, GGUF weights, app accounts and Maintenance History
     * are intentionally kept in their own stores and are not included here.
     */
    @Synchronized
    fun exportEncryptedBackup(context: Context, uri: Uri, passphrase: CharArray) {
        var salt = ByteArray(0)
        var iv = ByteArray(0)
        var derived = ByteArray(0)
        var spec: PBEKeySpec? = null
        val archive = File.createTempFile("s14-workspace-backup-", ".zip", context.cacheDir)
        try {
            require(passphrase.size >= 10) { "Backup password එක අකුරු 10ක් හෝ වැඩි විය යුතුයි." }
            val state = readState(context)
            ZipOutputStream(FileOutputStream(archive)).use { zip ->
                val metadata = state.toString().toByteArray(Charsets.UTF_8)
                require(metadata.size <= MAX_WORKSPACE_STATE_BYTES) {
                    "Workspace metadata size එක backup සීමාව ඉක්මවයි."
                }
                try {
                    zip.putNextEntry(ZipEntry("workspace.json"))
                    zip.write(metadata)
                    zip.closeEntry()
                } finally {
                    metadata.fill(0)
                }

                val photoRows = state.optJSONArray("photos") ?: JSONArray()
                var totalPhotoBytes = 0L
                for (index in 0 until photoRows.length()) {
                    val row = photoRows.getJSONObject(index)
                    val id = row.getString("id")
                    require(id.matches(Regex("[A-Fa-f0-9-]{20,40}"))) {
                        "Workspace backup contains an invalid photo reference."
                    }
                    val file = File(photosDirectory(context), "$id.enc")
                    require(file.isFile) { "Photo evidence file is missing: $id" }
                    val encryptedLocal = file.readBytes()
                    val photoBytes = try {
                        decrypt(encryptedLocal)
                    } finally {
                        encryptedLocal.fill(0)
                    }
                    try {
                        totalPhotoBytes += photoBytes.size
                        require(totalPhotoBytes <= MAX_BACKUP_PHOTO_BYTES) {
                            "Photo evidence backup එක 32MB ඉක්මවයි. අඩු ඡායාරූප ප්‍රමාණයක් තෝරන්න."
                        }
                        zip.putNextEntry(ZipEntry("photos/$id.bin"))
                        zip.write(photoBytes)
                        zip.closeEntry()
                    } finally {
                        photoBytes.fill(0)
                    }
                }
            }
            require(archive.length() > 0L && archive.length() <= MAX_WORKSPACE_BACKUP_BYTES) {
                "Workspace backup එක විශාලයි. Photos අඩු කර නැවත උත්සාහ කරන්න."
            }

            salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
            iv = ByteArray(IV_BYTES).also { SecureRandom().nextBytes(it) }
            spec = PBEKeySpec(passphrase, salt, BACKUP_ITERATIONS, 256)
            derived = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(spec).encoded
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.ENCRYPT_MODE,
                SecretKeySpec(derived, "AES"),
                GCMParameterSpec(128, iv)
            )
            val raw = context.contentResolver.openOutputStream(uri, "w")
                ?: throw IllegalStateException("Backup output file එක විවෘත කළ නොහැක.")
            raw.use { output ->
                output.write(WORKSPACE_BACKUP_MAGIC)
                output.write(salt)
                output.write(iv)
                javax.crypto.CipherOutputStream(output, cipher).use { encryptedOutput ->
                    FileInputStream(archive).use { input ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            if (count == 0) continue
                            encryptedOutput.write(buffer, 0, count)
                        }
                    }
                }
            }
        } finally {
            passphrase.fill('\u0000')
            spec?.clearPassword()
            salt.fill(0)
            iv.fill(0)
            derived.fill(0)
            archive.delete()
        }
    }

    @Synchronized
    fun restoreEncryptedBackup(context: Context, uri: Uri, passphrase: CharArray) {
        var encryptedBackup = ByteArray(0)
        var salt = ByteArray(0)
        var iv = ByteArray(0)
        var derived = ByteArray(0)
        var archiveBytes = ByteArray(0)
        var spec: PBEKeySpec? = null
        val staging = File(root(context), "photos-restore-${UUID.randomUUID()}")
        val rootDirectory = root(context)
        val currentPhotos = File(rootDirectory, "photos")
        val previousPhotos = File(rootDirectory, "photos.previous")
        var oldPhotosMoved = false
        var newPhotosInstalled = false
        var restoreSucceeded = false
        try {
            if (!currentPhotos.exists() && previousPhotos.exists()) {
                check(previousPhotos.renameTo(currentPhotos)) {
                    "Previous photo evidence could not be recovered."
                }
            }
            require(passphrase.size >= 10) { "Backup password එක අකුරු 10ක් හෝ වැඩි විය යුතුයි." }
            encryptedBackup = context.contentResolver.openInputStream(uri)?.use { input ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(64 * 1024)
                var total = 0L
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    if (count == 0) continue
                    total += count
                    require(total <= MAX_WORKSPACE_BACKUP_BYTES + 128) {
                        "Workspace backup file එක උපරිම size එක ඉක්මවයි."
                    }
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            } ?: throw IllegalStateException("Workspace backup file එක කියවිය නොහැක.")

            val headerLength = WORKSPACE_BACKUP_MAGIC.size + 16 + IV_BYTES
            require(encryptedBackup.size > headerLength + 16) { "Workspace backup file එක අසම්පූර්ණයි." }
            require(
                encryptedBackup.copyOfRange(0, WORKSPACE_BACKUP_MAGIC.size)
                    .contentEquals(WORKSPACE_BACKUP_MAGIC)
            ) { "මෙය S14 Workspace backup එකක් නොවේ." }

            var offset = WORKSPACE_BACKUP_MAGIC.size
            salt = encryptedBackup.copyOfRange(offset, offset + 16)
            offset += 16
            iv = encryptedBackup.copyOfRange(offset, offset + IV_BYTES)
            offset += IV_BYTES
            spec = PBEKeySpec(passphrase, salt, BACKUP_ITERATIONS, 256)
            derived = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(spec).encoded
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                SecretKeySpec(derived, "AES"),
                GCMParameterSpec(128, iv)
            )
            archiveBytes = cipher.doFinal(
                encryptedBackup,
                offset,
                encryptedBackup.size - offset
            )
            require(archiveBytes.size <= MAX_WORKSPACE_BACKUP_BYTES) {
                "Decrypted workspace archive එක size limit එක ඉක්මවයි."
            }

            check(staging.mkdirs()) { "Workspace restore staging directory එක සෑදිය නොහැක." }
            var restoredState: JSONObject? = null
            val restoredPhotoIds = mutableSetOf<String>()
            var uncompressedBytes = 0L
            ZipInputStream(ByteArrayInputStream(archiveBytes)).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    require(!entry.isDirectory) { "Workspace backup contains an unexpected directory." }
                    when {
                        entry.name == "workspace.json" -> {
                            require(restoredState == null) { "Duplicate workspace metadata entry." }
                            val metadata = readZipEntryBounded(zip, MAX_WORKSPACE_STATE_BYTES)
                            try {
                                restoredState = JSONObject(String(metadata, Charsets.UTF_8))
                            } finally {
                                metadata.fill(0)
                            }
                        }
                        entry.name.startsWith("photos/") && entry.name.endsWith(".bin") -> {
                            val id = entry.name.removePrefix("photos/").removeSuffix(".bin")
                            require(id.matches(Regex("[A-Fa-f0-9-]{20,40}"))) {
                                "Workspace backup contains an unsafe photo path."
                            }
                            require(restoredPhotoIds.add(id)) { "Duplicate photo file in backup." }
                            val photo = readZipEntryBounded(zip, MAX_PHOTO_BYTES)
                            try {
                                uncompressedBytes += photo.size
                                require(uncompressedBytes <= MAX_BACKUP_PHOTO_BYTES) {
                                    "Workspace backup photo data exceeds the size limit."
                                }
                                val encryptedLocal = encrypt(photo)
                                try {
                                    FileOutputStream(File(staging, "$id.enc")).use { output ->
                                        output.write(encryptedLocal)
                                        output.fd.sync()
                                    }
                                } finally {
                                    encryptedLocal.fill(0)
                                }
                            } finally {
                                photo.fill(0)
                            }
                        }
                        else -> throw IllegalArgumentException("Workspace backup contains an unsupported entry.")
                    }
                    zip.closeEntry()
                }
            }

            val state = restoredState
                ?: throw IllegalArgumentException("Workspace backup metadata is missing.")
            validateRestoredState(state, restoredPhotoIds)

            previousPhotos.deleteRecursively()
            if (currentPhotos.exists()) {
                check(currentPhotos.renameTo(previousPhotos)) {
                    "Existing photo evidence could not be protected before restore."
                }
                oldPhotosMoved = true
            }
            check(staging.renameTo(currentPhotos)) {
                "Restored photo evidence could not be installed."
            }
            newPhotosInstalled = true
            writeState(context, state)
            restoreSucceeded = true
            previousPhotos.deleteRecursively()
        } catch (error: Exception) {
            if (newPhotosInstalled) currentPhotos.deleteRecursively()
            if (oldPhotosMoved && previousPhotos.exists()) {
                previousPhotos.renameTo(currentPhotos)
            }
            throw error
        } finally {
            passphrase.fill('\u0000')
            spec?.clearPassword()
            salt.fill(0)
            iv.fill(0)
            derived.fill(0)
            encryptedBackup.fill(0)
            archiveBytes.fill(0)
            staging.deleteRecursively()
            if (restoreSucceeded) previousPhotos.deleteRecursively()
        }
    }

    private fun readZipEntryBounded(input: ZipInputStream, maximum: Long): ByteArray {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(64 * 1024)
        var total = 0L
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            if (count == 0) continue
            total += count
            require(total <= maximum) { "Workspace backup entry exceeds its allowed size." }
            output.write(buffer, 0, count)
        }
        return output.toByteArray()
    }

    private fun validateRestoredState(state: JSONObject, photoIds: Set<String>) {
        val limits = mapOf(
            "checklists" to MAX_CHECKLISTS,
            "handovers" to MAX_HANDOVERS,
            "parts" to MAX_PARTS,
            "photos" to MAX_PHOTOS,
            "training" to MAX_TRAINING,
            "approvals" to MAX_APPROVALS
        )
        limits.forEach { (name, maximum) ->
            val rows = state.optJSONArray(name) ?: JSONArray()
            require(rows.length() <= maximum) { "Workspace backup has too many $name records." }
            state.put(name, rows)
        }
        val metadataPhotoIds = (0 until state.getJSONArray("photos").length()).map { index ->
            state.getJSONArray("photos").getJSONObject(index).getString("id").also { id ->
                require(id.matches(Regex("[A-Fa-f0-9-]{20,40}"))) {
                    "Workspace backup contains invalid photo metadata."
                }
            }
        }.toSet()
        require(metadataPhotoIds.size == state.getJSONArray("photos").length()) {
            "Workspace backup contains duplicate photo metadata."
        }
        require(metadataPhotoIds == photoIds) {
            "Workspace backup metadata and photo files do not match."
        }
    }


    @Synchronized
    fun allApprovals(context: Context): List<SupervisorApprovalRecord> {
        val items = array(readState(context), "approvals")
        return (0 until items.length()).mapNotNull { index ->
            runCatching {
                val row = items.getJSONObject(index)
                SupervisorApprovalRecord(
                    id = row.getString("id"),
                    recordType = row.getString("recordType"),
                    recordId = row.getString("recordId"),
                    description = row.optString("description"),
                    submittedBy = row.getString("submittedBy"),
                    submittedAt = row.optLong("submittedAt"),
                    status = row.optString("status", ApprovalWorkflow.PENDING),
                    reviewedBy = row.optString("reviewedBy"),
                    reviewedAt = row.optLong("reviewedAt"),
                    reviewNotes = row.optString("reviewNotes")
                )
            }.getOrNull()
        }.sortedByDescending { it.submittedAt }
    }

    @Synchronized
    fun submitForApproval(
        context: Context,
        recordType: String,
        recordId: String,
        description: String,
        submittedBy: String
    ): SupervisorApprovalRecord {
        require(recordType in setOf("CHECKLIST", "HANDOVER", "PHOTO"))
        require(recordId.isNotBlank() && submittedBy.isNotBlank())
        val state = readState(context)
        val records = array(state, "approvals")
        for (index in 0 until records.length()) {
            val existing = records.optJSONObject(index) ?: continue
            if (existing.optString("recordType") == recordType &&
                existing.optString("recordId") == recordId
            ) {
                return SupervisorApprovalRecord(
                    id = existing.getString("id"),
                    recordType = existing.getString("recordType"),
                    recordId = existing.getString("recordId"),
                    description = existing.optString("description"),
                    submittedBy = existing.getString("submittedBy"),
                    submittedAt = existing.optLong("submittedAt"),
                    status = existing.optString("status", ApprovalWorkflow.PENDING),
                    reviewedBy = existing.optString("reviewedBy"),
                    reviewedAt = existing.optLong("reviewedAt"),
                    reviewNotes = existing.optString("reviewNotes")
                )
            }
        }
        val record = SupervisorApprovalRecord(
            id = UUID.randomUUID().toString(),
            recordType = recordType,
            recordId = recordId,
            description = description.take(500),
            submittedBy = submittedBy.take(80),
            submittedAt = System.currentTimeMillis(),
            status = ApprovalWorkflow.PENDING,
            reviewedBy = "",
            reviewedAt = 0L,
            reviewNotes = ""
        )
        records.put(approvalToJson(record))
        trimArray(records, MAX_APPROVALS)
        writeState(context, state)
        return record
    }

    @Synchronized
    fun reviewApproval(
        context: Context,
        approvalId: String,
        reviewer: String,
        isSupervisor: Boolean,
        newStatus: String,
        notes: String
    ) {
        require(newStatus == ApprovalWorkflow.APPROVED || newStatus == ApprovalWorkflow.RETURNED)
        val state = readState(context)
        val records = array(state, "approvals")
        var found = false
        for (index in 0 until records.length()) {
            val row = records.optJSONObject(index) ?: continue
            if (row.optString("id") != approvalId) continue
            require(
                ApprovalWorkflow.canReview(
                    row.optString("status"),
                    row.optString("submittedBy"),
                    reviewer,
                    isSupervisor
                )
            ) { "මෙම record එක ඔබට approve කරන්න අවසර නැහැ. වෙනත් Supervisor කෙනෙකු අවශ්‍යයි." }
            row.put("status", newStatus)
            row.put("reviewedBy", reviewer.take(80))
            row.put("reviewedAt", System.currentTimeMillis())
            row.put("reviewNotes", notes.take(1000))
            found = true
            break
        }
        require(found) { "Approval record එක හමු වුණේ නැහැ." }
        writeState(context, state)
    }

    private fun approvalToJson(record: SupervisorApprovalRecord) =
        JSONObject()
            .put("id", record.id)
            .put("recordType", record.recordType)
            .put("recordId", record.recordId)
            .put("description", record.description)
            .put("submittedBy", record.submittedBy)
            .put("submittedAt", record.submittedAt)
            .put("status", record.status)
            .put("reviewedBy", record.reviewedBy)
            .put("reviewedAt", record.reviewedAt)
            .put("reviewNotes", record.reviewNotes)

    private fun photoToJson(record: PhotoEvidenceRecord) =
        JSONObject()
            .put("id", record.id)
            .put("date", record.date)
            .put("powerCar", record.powerCar)
            .put("faultCode", record.faultCode)
            .put("description", record.description)
            .put("fileName", record.fileName)
            .put("mimeType", record.mimeType)
            .put("sizeBytes", record.sizeBytes)
            .put("sha256", record.sha256)
            .put("createdBy", record.createdBy)
            .put("createdAt", record.createdAt)

    private fun trimArray(array: JSONArray, maximum: Int) {
        while (array.length() > maximum) array.remove(0)
    }

    private const val MAX_CHECKLISTS = 1000
    private const val MAX_HANDOVERS = 1000
    private const val MAX_PARTS = 3000
    private const val MAX_PHOTOS = 1000
    private const val MAX_TRAINING = 3000
    private const val MAX_APPROVALS = 3000
    private const val BACKUP_ITERATIONS = 180_000
    private val WORKSPACE_BACKUP_MAGIC = "S14WSB1".toByteArray(Charsets.US_ASCII)
    private const val MAX_BACKUP_PHOTO_BYTES = 32L * 1024L * 1024L
    private const val MAX_WORKSPACE_BACKUP_BYTES = 40L * 1024L * 1024L
    private const val MAX_WORKSPACE_STATE_BYTES = 8L * 1024L * 1024L
}
