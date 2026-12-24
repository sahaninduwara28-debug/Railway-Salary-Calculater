package lk.s14.offlineai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Keeps only grant metadata for already-encrypted local vault copies.
 * A locally synced cloud document is removed when its signed 72-hour lease
 * expires or the server no longer assigns it to this user/device.
 */
object S14CloudDocumentCache {
    private const val FILE_NAME = "s14-cloud-document-grants.enc"
    private const val KEY_ALIAS = "s14_cloud_document_grants_v1"
    private const val IV_BYTES = 12

    private fun file(context: Context) = File(context.noBackupFilesDir, FILE_NAME)

    @Synchronized
    fun record(
        context: Context,
        identity: S14CloudIdentity,
        remoteDocument: JSONObject,
        localDocument: VaultDocument
    ) {
        val access = S14DocumentCrypto.remoteAccessFromJson(
            identity.organizationId,
            identity.userId,
            identity.deviceId,
            remoteDocument
        )
        require(S14DocumentCrypto.verifyDocumentLease(access)) {
            "Cloud document lease is invalid or expired."
        }
        val all = read(context)
        all.put(access.serverDocumentId, JSONObject()
            .put("serverDocumentId", access.serverDocumentId)
            .put("localDocumentId", localDocument.id)
            .put("localName", localDocument.name)
            .put("organizationId", access.organizationId)
            .put("userId", access.userId)
            .put("deviceId", access.deviceId)
            .put("grantId", access.grantId)
            .put("ciphertextSha256", access.ciphertextSha256)
            .put("offlineLease", access.offlineLease)
            .put("leaseExpiresAt", access.leaseExpiresAt)
        )
        write(context, all)
    }

    @Synchronized
    fun localDocumentId(context: Context, serverDocumentId: String): String? =
        read(context).optJSONObject(serverDocumentId)?.optString("localDocumentId")?.takeIf { it.isNotBlank() }

    @Synchronized
    fun pruneExpired(context: Context): Int {
        val all = read(context)
        val expired = mutableListOf<String>()
        val keys = all.keys()
        while (keys.hasNext()) {
            val id = keys.next()
            val item = all.optJSONObject(id)
            if (item == null || !isValidLease(item)) expired += id
        }
        return removeAndDelete(context, all, expired)
    }

    @Synchronized
    fun pruneAgainstServer(
        context: Context,
        identity: S14CloudIdentity,
        remoteDocuments: JSONArray
    ): Int {
        val active = mutableMapOf<String, JSONObject>()
        for (i in 0 until remoteDocuments.length()) {
            val item = remoteDocuments.optJSONObject(i) ?: continue
            val id = item.optString("documentId")
            if (id.isNotBlank()) active[id] = item
        }

        val all = read(context)
        val remove = mutableListOf<String>()
        val update = mutableListOf<JSONObject>()
        val keys = all.keys()
        while (keys.hasNext()) {
            val id = keys.next()
            val local = all.optJSONObject(id)
            if (local == null) {
                remove += id
                continue
            }
            val remote = active[id]
            if (remote == null ||
                local.optString("organizationId") != identity.organizationId ||
                local.optString("userId") != identity.userId ||
                local.optString("deviceId") != identity.deviceId ||
                local.optString("grantId") != remote.optString("grantId") ||
                !local.optString("ciphertextSha256").equals(remote.optString("ciphertextSha256"), true)
            ) {
                remove += id
            } else {
                val fresh = runCatching {
                    S14DocumentCrypto.remoteAccessFromJson(
                        identity.organizationId, identity.userId, identity.deviceId, remote
                    )
                }.getOrNull()
                if (fresh == null || !S14DocumentCrypto.verifyDocumentLease(fresh)) {
                    remove += id
                } else {
                    local.put("offlineLease", fresh.offlineLease)
                        .put("leaseExpiresAt", fresh.leaseExpiresAt)
                    update += local
                }
            }
        }
        update.forEach { all.put(it.getString("serverDocumentId"), it) }
        return removeAndDelete(context, all, remove)
    }

    @Synchronized
    fun isLocalDocumentAllowed(context: Context, localDocumentId: String): Boolean {
        val all = read(context)
        val keys = all.keys()
        while (keys.hasNext()) {
            val serverId = keys.next()
            val item = all.optJSONObject(serverId) ?: continue
            if (item.optString("localDocumentId") == localDocumentId) {
                if (isValidLease(item)) return true
                removeAndDelete(context, all, listOf(serverId))
                return false
            }
        }
        return true
    }

    @Synchronized
    fun remove(context: Context, serverDocumentId: String): Boolean {
        val all = read(context)
        val item = all.optJSONObject(serverDocumentId) ?: return false
        val localId = item.optString("localDocumentId")
        all.remove(serverDocumentId)
        write(context, all)
        if (localId.isNotBlank()) DocumentVault.deleteDocument(context, localId)
        return true
    }

    private fun isValidLease(item: JSONObject): Boolean {
        return runCatching {
            val access = S14RemoteDocumentAccess(
                organizationId = item.getString("organizationId"),
                userId = item.getString("userId"),
                deviceId = item.getString("deviceId"),
                serverDocumentId = item.getString("serverDocumentId"),
                grantId = item.getString("grantId"),
                ciphertextSha256 = item.getString("ciphertextSha256"),
                offlineLease = item.getString("offlineLease"),
                leaseExpiresAt = item.getLong("leaseExpiresAt")
            )
            S14DocumentCrypto.verifyDocumentLease(access)
        }.getOrDefault(false)
    }

    private fun removeAndDelete(
        context: Context,
        all: JSONObject,
        ids: List<String>
    ): Int {
        val uniqueIds = ids.distinct()
        uniqueIds.forEach { id ->
            val localId = all.optJSONObject(id)?.optString("localDocumentId").orEmpty()
            if (localId.isNotBlank()) {
                // Do not erase the grant record unless the local encrypted copy
                // was actually removed. A cleanup failure must remain retryable.
                DocumentVault.deleteDocument(context, localId)
            }
            all.remove(id)
        }
        if (uniqueIds.isNotEmpty()) write(context, all)
        return uniqueIds.size
    }

    private fun read(context: Context): JSONObject {
        val source = file(context)
        if (!source.isFile) return JSONObject()
        val encrypted = source.readBytes()
        val plain = try {
            require(encrypted.size > IV_BYTES + 16) { "Cloud document grant file is incomplete." }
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
            JSONObject(String(plain, Charsets.UTF_8))
        } finally {
            plain.fill(0)
        }
    }

    private fun write(context: Context, value: JSONObject) {
        val plain = value.toString().toByteArray(Charsets.UTF_8)
        val encrypted = try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key())
            cipher.iv + cipher.doFinal(plain)
        } finally {
            plain.fill(0)
        }
        val destination = file(context)
        val temporary = File(context.noBackupFilesDir, "$FILE_NAME.tmp")
        val backup = File(context.noBackupFilesDir, "$FILE_NAME.backup")
        try {
            FileOutputStream(temporary).use {
                it.write(encrypted)
                it.fd.sync()
            }
            backup.delete()
            if (destination.exists()) {
                check(destination.renameTo(backup)) {
                    "Previous cloud document grant metadata could not be backed up."
                }
            }
            if (!temporary.renameTo(destination)) {
                if (backup.exists()) backup.renameTo(destination)
                throw IllegalStateException("Cloud document grant metadata could not be saved.")
            }
            backup.delete()
        } finally {
            encrypted.fill(0)
            temporary.delete()
        }
    }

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
}
