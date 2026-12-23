package lk.s14.offlineai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.MessageDigest
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.CipherOutputStream
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class IndexedPage(
    val pageNumber: Int,
    val text: String,
    val extraction: String
)

data class VaultDocument(
    val id: String,
    val name: String,
    val sha256: String,
    val pageCount: Int
)

data class SearchHit(
    val documentName: String,
    val pageNumber: Int,
    val extraction: String,
    val snippet: String,
    val sourceUrl: String? = null
)

/**
 * Device-local encrypted vault. Neither the original PDF nor its extracted text
 * is stored in plaintext at rest. The AES key is generated inside Android Keystore.
 */
object DocumentVault {
    private const val KEY_ALIAS = "s14_local_document_vault_v1"
    private const val VAULT_DIR = "s14-vault"
    private const val IV_LENGTH = 12

    private fun directory(context: Context): File =
        File(context.filesDir, VAULT_DIR).apply { mkdirs() }

    private fun secretKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        )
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

    private fun encryptFile(source: File, destination: File) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        FileOutputStream(destination).use { output ->
            output.write(cipher.iv)
            CipherOutputStream(output, cipher).use { encrypted ->
                FileInputStream(source).use { input -> input.copyTo(encrypted) }
            }
        }
    }

    private fun encryptBytes(bytes: ByteArray, destination: File) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        FileOutputStream(destination).use { output ->
            output.write(cipher.iv)
            CipherOutputStream(output, cipher).use { it.write(bytes) }
        }
    }

    private fun decryptBytes(source: File): ByteArray {
        FileInputStream(source).use { input ->
            val iv = ByteArray(IV_LENGTH)
            var offset = 0
            while (offset < iv.size) {
                val read = input.read(iv, offset, iv.size - offset)
                check(read > 0) { "Encrypted file is incomplete." }
                offset += read
            }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
            return CipherInputStream(input, cipher).use { it.readBytes() }
        }
    }

    fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    @Synchronized
    fun save(
        context: Context,
        sourcePdf: File,
        displayName: String,
        pages: List<IndexedPage>
    ): VaultDocument {
        val id = UUID.randomUUID().toString()
        val hash = sha256(sourcePdf)
        val dir = directory(context)
        val encryptedPdf = File(dir, "$id.pdf.enc")
        val encryptedIndex = File(dir, "$id.index.enc")

        try {
            encryptFile(sourcePdf, encryptedPdf)
            val pageArray = JSONArray()
            pages.forEach { page ->
                pageArray.put(
                    JSONObject()
                        .put("page", page.pageNumber)
                        .put("text", page.text)
                        .put("extraction", page.extraction)
                )
            }
            val index = JSONObject()
                .put("id", id)
                .put("name", displayName)
                .put("sha256", hash)
                .put("pageCount", pages.size)
                .put("pages", pageArray)
            encryptBytes(index.toString().toByteArray(Charsets.UTF_8), encryptedIndex)
            return VaultDocument(id, displayName, hash, pages.size)
        } catch (error: Exception) {
            encryptedPdf.delete()
            encryptedIndex.delete()
            throw error
        }
    }

    @Synchronized
    fun documents(context: Context): List<VaultDocument> {
        return directory(context).listFiles()
            ?.filter { it.name.endsWith(".index.enc") }
            ?.mapNotNull { file ->
                runCatching {
                    val json = JSONObject(String(decryptBytes(file), Charsets.UTF_8))
                    VaultDocument(
                        id = json.getString("id"),
                        name = json.getString("name"),
                        sha256 = json.getString("sha256"),
                        pageCount = json.getInt("pageCount")
                    )
                }.getOrNull()
            }
            ?.sortedBy { it.name.lowercase() }
            ?: emptyList()
    }

    @Synchronized
    fun search(context: Context, query: String, limit: Int = 20): List<SearchHit> {
        val terms = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (terms.isEmpty()) return emptyList()

        val hits = mutableListOf<SearchHit>()
        val indexFiles = directory(context).listFiles()
            ?.filter { it.name.endsWith(".index.enc") }
            .orEmpty()

        for (file in indexFiles) {
            val index = runCatching {
                JSONObject(String(decryptBytes(file), Charsets.UTF_8))
            }.getOrNull() ?: continue
            val pages = index.optJSONArray("pages") ?: JSONArray()

            for (i in 0 until pages.length()) {
                val page = pages.optJSONObject(i) ?: continue
                val body = page.optString("text")
                val normalized = body.lowercase()
                if (terms.all { normalized.contains(it) }) {
                    val firstMatch = normalized.indexOf(terms.first()).coerceAtLeast(0)
                    val start = (firstMatch - 90).coerceAtLeast(0)
                    val end = (firstMatch + 220).coerceAtMost(body.length)
                    hits += SearchHit(
                        documentName = index.optString("name", "S14 document"),
                        pageNumber = page.optInt("page", i + 1),
                        extraction = page.optString("extraction", "PDF text"),
                        snippet = body.substring(start, end).replace(Regex("\\s+"), " ").trim()
                    )
                    if (hits.size >= limit) return hits
                }
            }
        }
        return hits
    }
}
