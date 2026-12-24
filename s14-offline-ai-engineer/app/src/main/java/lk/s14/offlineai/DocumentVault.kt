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

data class IndexedPageRef(
    val documentId: String,
    val documentName: String,
    val pageNumber: Int,
    val extraction: String,
    val text: String
)

data class SearchHit(
    val documentId: String = "",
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
        val hash = sha256(sourcePdf)
        documents(context).firstOrNull { it.sha256.equals(hash, ignoreCase = true) }?.let {
            return it
        }
        val id = UUID.randomUUID().toString()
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

    /**
     * Returns locally decrypted page text for indexes already stored in the encrypted vault.
     * Callers must not send this data to any network service.
     */
    @Synchronized
    fun allIndexedPages(context: Context, includeEmpty: Boolean = false): List<IndexedPageRef> {
        val result = mutableListOf<IndexedPageRef>()
        val indexFiles = directory(context).listFiles()
            ?.filter { it.name.endsWith(".index.enc") }
            .orEmpty()
        for (file in indexFiles) {
            val index = runCatching {
                JSONObject(String(decryptBytes(file), Charsets.UTF_8))
            }.getOrNull() ?: continue
            val id = index.optString("id")
            val name = index.optString("name", "S14 document")
            val pages = index.optJSONArray("pages") ?: JSONArray()
            for (i in 0 until pages.length()) {
                val page = pages.optJSONObject(i) ?: continue
                val text = page.optString("text")
                if (text.isBlank() && !includeEmpty) continue
                result += IndexedPageRef(
                    documentId = id,
                    documentName = name,
                    pageNumber = page.optInt("page", i + 1),
                    extraction = page.optString("extraction", "PDF text"),
                    text = text
                )
            }
        }
        return result
    }

    /** Decrypt to a private cache file only while viewing. Delete it when viewer closes. */
    @Synchronized
    fun decryptPdfToCache(context: Context, documentId: String): File {
        require(documentId.matches(Regex("[A-Fa-f0-9-]{20,40}"))) { "Invalid document reference." }
        val encrypted = File(directory(context), "$documentId.pdf.enc")
        require(encrypted.isFile) { "Manual PDF not found in encrypted vault." }
        val temporary = File.createTempFile("s14-view-", ".pdf", context.cacheDir)
        try {
            FileInputStream(encrypted).use { input ->
                val iv = ByteArray(IV_LENGTH)
                var offset = 0
                while (offset < iv.size) {
                    val count = input.read(iv, offset, iv.size - offset)
                    check(count > 0) { "Encrypted PDF is incomplete." }
                    offset += count
                }
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
                CipherInputStream(input, cipher).use { decrypted ->
                    FileOutputStream(temporary).use { output -> decrypted.copyTo(output) }
                }
            }
            require(temporary.length() >= 5L) { "Decrypted PDF is empty." }
            FileInputStream(temporary).use { input ->
                val header = ByteArray(5)
                check(input.read(header) == 5 && String(header, Charsets.US_ASCII) == "%PDF-") {
                    "Decrypted file is not a valid PDF."
                }
            }
            return temporary
        } catch (error: Exception) {
            temporary.delete()
            throw error
        }
    }

    @Synchronized
    fun deleteDocument(context: Context, documentId: String): Boolean {
        require(documentId.matches(Regex("[A-Fa-f0-9-]{20,40}"))) { "Invalid document reference." }
        val dir = directory(context)
        val pdf = File(dir, "$documentId.pdf.enc")
        val index = File(dir, "$documentId.index.enc")
        val existed = pdf.exists() || index.exists()
        if (pdf.exists() && !pdf.delete()) throw IllegalStateException("Encrypted PDF could not be removed.")
        if (index.exists() && !index.delete()) throw IllegalStateException("Encrypted index could not be removed.")
        runCatching { PdfAnnotationCleanup.deleteDocument(context, documentId) }
            .getOrElse { throw IllegalStateException("Manual removed, but saved page annotations could not be cleaned.", it) }
        return existed
    }

    fun purgeTemporaryViews(context: Context) {
        context.cacheDir.listFiles()
            ?.filter { file ->
                val name = file.name
                (name.startsWith("s14-view-") || name.startsWith("s14-import-")) &&
                    name.endsWith(".pdf") ||
                    name.startsWith("s14-photo-") ||
                    name.startsWith("s14-workspace-backup-")
            }
            ?.forEach { it.deleteRecursively() }
    }

    private data class SearchConcept(
        val label: String,
        val variants: List<String>
    )

    private val queryStopWords = setOf(
        "the", "a", "an", "is", "are", "was", "were", "what", "why", "how",
        "my", "the", "and", "or", "please", "එක", "එකේ", "එකට", "වෙන්නේ",
        "වෙන්නෙ", "වෙන්න", "නැ", "නැහැ", "නෑ", "මොකක්", "මොකද", "ඇයි",
        "කොහොමද", "කියලා", "ද", "මට", "මගේ", "කරන්න", "කරන්නේ", "තිබෙන",
        "තියෙන", "සඳහා", "යන", "වන", "හා"
    )

    private val sinhalaAliases = mapOf(
        "එන්ජිම" to "engine",
        "එන්ජින්" to "engine",
        "පණගන්වන්න" to "start",
        "පණගන්වන්නේ" to "start",
        "පණගැන්වෙන්නේ" to "start",
        "ගැන්වෙන්නේ" to "start",
        "ගන්වන්නේ" to "start",
        "ඇරඹෙන්නේ" to "start",
        "ඇරඹෙන්නෙ" to "start",
        "ස්ටාර්ට්" to "start",
        "ස්ටාට්" to "start",
        "කරකවන්නේ" to "crank",
        "කරකවන්නෙ" to "crank",
        "ඉන්ධන" to "fuel",
        "තෙල්" to "oil",
        "බැටරිය" to "battery",
        "බැටරි" to "battery",
        "දුම්" to "smoke",
        "රත්වෙනවා" to "temperature",
        "උෂ්ණත්වය" to "temperature",
        "බ්‍රේක්" to "brake",
        "තිරිංග" to "brake",
        "චාජ්" to "charge",
        "ආරෝපණය" to "charge"
    )

    private fun searchConcepts(query: String): List<SearchConcept> {
        val tokens = Regex("[\\p{L}\\p{M}\\p{N}]+")
            .findAll(query.lowercase())
            .map { it.value }
            .map { sinhalaAliases[it] ?: it }
            .filter { it !in queryStopWords && it.length > 1 }
            .distinct()
            .toList()

        return tokens.map { token ->
            val variants = when (token) {
                "engine" -> listOf("engine", "mtu", "power unit")
                "start" -> listOf("start", "starting", "starter", "crank", "cranking", "start failure", "no start")
                "crank" -> listOf("crank", "cranking", "starter", "starting")
                "fuel" -> listOf("fuel", "injection", "fuel pressure", "fuel supply")
                "oil" -> listOf("oil", "lubrication", "lubricating")
                "battery" -> listOf("battery", "batteries", "batt")
                "temperature" -> listOf("temperature", "overheat", "coolant", "cooling")
                "brake" -> listOf("brake", "braking", "pneumatic")
                "charge" -> listOf("charge", "charging", "alternator", "generator")
                else -> listOf(token)
            }
            SearchConcept(token, variants.distinct())
        }
    }

    @Synchronized
    fun search(context: Context, query: String, limit: Int = 12): List<SearchHit> {
        val concepts = searchConcepts(query)
        val requestedFaultCodes = Regex("""\b\d{5,8}\b""")
            .findAll(query)
            .map { it.value }
            .distinct()
            .toList()
        if (concepts.isEmpty() && requestedFaultCodes.isEmpty()) return emptyList()

        val ranked = mutableListOf<Pair<Int, SearchHit>>()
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
                if (body.isBlank()) continue
                val normalized = body.lowercase()
                val matchedConcepts = concepts.map { concept ->
                    concept to concept.variants.filter { normalized.contains(it) }
                }.filter { it.second.isNotEmpty() }

                val matchedFaultCodes = requestedFaultCodes.filter { code ->
                    Regex("""(?<![\p{L}\p{N}])${Regex.escape(code)}(?![\p{L}\p{N}])""")
                        .containsMatchIn(normalized)
                }
                if (matchedConcepts.isEmpty() && matchedFaultCodes.isEmpty()) continue

                // For no-start searches, an explicit start/crank match must rank above
                // generic "engine" mentions. Keep generic pages only as low-ranked context.
                val hasStartingIntent = concepts.any {
                    it.label == "start" || it.label == "crank"
                }
                val hasDirectStartingMatch = matchedConcepts.any {
                    it.first.label == "start" || it.first.label == "crank"
                }
                val score = matchedConcepts.sumOf { (_, matches) ->
                    10 + (matches.size - 1).coerceAtLeast(0)
                } + (if (concepts.isNotEmpty() && matchedConcepts.size == concepts.size) 20 else 0) +
                    (if (hasStartingIntent && hasDirectStartingMatch) 100 else 0) +
                    (matchedFaultCodes.size * 300)

                val snippetMatches = if (matchedFaultCodes.isNotEmpty()) {
                    emptyList()
                } else if (hasStartingIntent && hasDirectStartingMatch) {
                    matchedConcepts.filter {
                        it.first.label == "start" || it.first.label == "crank"
                    }
                } else {
                    matchedConcepts
                }
                val matchedVariants = snippetMatches.flatMap { it.second }
                val firstMatch = if (matchedFaultCodes.isNotEmpty()) {
                    matchedFaultCodes.map { normalized.indexOf(it) }.filter { it >= 0 }.minOrNull() ?: 0
                } else {
                    matchedVariants.map { normalized.indexOf(it) }
                        .filter { it >= 0 }.minOrNull() ?: 0
                }
                val start = (firstMatch - 110).coerceAtLeast(0)
                val end = (firstMatch + 260).coerceAtMost(body.length)
                val snippet = body.substring(start, end)
                    .replace(Regex("\\s+"), " ")
                    .trim()

                ranked += score to SearchHit(
                    documentId = index.optString("id"),
                    documentName = index.optString("name", "S14 document"),
                    pageNumber = page.optInt("page", i + 1),
                    extraction = page.optString("extraction", "PDF text"),
                    snippet = snippet
                )
            }
        }

        return ranked
            .sortedWith(compareByDescending<Pair<Int, SearchHit>> { it.first }
                .thenBy { it.second.documentName.lowercase() }
                .thenBy { it.second.pageNumber })
            .take(limit)
            .map { it.second }
    }

    /**
     * Finds text-indexed diagram pages related to the query. The document/page
     * reference is retained so the exact encrypted PDF page can be rendered
     * for visual verification rather than asking the model to describe unseen wiring.
     */
    @Synchronized
    fun relatedDiagramPages(
        context: Context,
        query: String,
        primaryHits: List<SearchHit>,
        limit: Int = 4
    ): List<SearchHit> {
        if (limit <= 0) return emptyList()
        val primaryDocumentIds = primaryHits.map { it.documentId }.filter { it.isNotBlank() }.toSet()
        val queryTerms = searchConcepts(query)
            .flatMap { concept -> concept.variants }
            .map { it.lowercase() }
            .filter { it.length >= 3 }
            .distinct()
        val diagramMarkers = listOf(
            "wiring", "circuit", "diagram", "schematic", "connector",
            "pinout", "harness", "terminal", "relay", "electrical", "loom"
        )
val ranked = mutableListOf<Pair<Int, SearchHit>>()
        val unindexedDiagramPages = mutableListOf<SearchHit>()
        val indexFiles = directory(context).listFiles()
            ?.filter { it.name.endsWith(".index.enc") }
            .orEmpty()

        for (file in indexFiles) {
            val index = runCatching {
                JSONObject(String(decryptBytes(file), Charsets.UTF_8))
            }.getOrNull() ?: continue
            val documentId = index.optString("id")
            if (documentId.isBlank()) continue
            if (!S14CloudDocumentCache.isLocalDocumentAllowed(context, documentId)) continue
            if (documentId.isBlank()) continue
            val documentName = index.optString("name", "S14 document")
            val isDiagramDocument = Regex(
                """wiring|diagram|electrical|schematic|circuit""",
                RegexOption.IGNORE_CASE
            ).containsMatchIn(documentName)
            val pages = index.optJSONArray("pages") ?: JSONArray()

            for (i in 0 until pages.length()) {
                val page = pages.optJSONObject(i) ?: continue
                val body = page.optString("text").trim()
                if (isDiagramDocument) {
                    val previewNote = if (body.isBlank()) {
                        "Text/OCR සාක්ෂි නොමැති Manual පිටුවකි. නිවැරදි drawing එකදැයි original PDF එකෙන් පරීක්ෂා කරන්න."
                    } else {
                        "මෙම Manual පිටුව query එකට text/OCR මගින් තහවුරු කර නැත. Original PDF එකෙන් ඔබම පරීක්ෂා කරන්න. " +
                            body.take(220)
                    }
                    unindexedDiagramPages += SearchHit(
                        documentId = documentId,
                        documentName = documentName,
                        pageNumber = page.optInt("page", i + 1),
                        extraction = page.optString("extraction", "Manual page preview only"),
                        snippet = previewNote
                    )
                }
                if (body.isBlank()) continue
                val normalized = body.lowercase()
                val markerMatches = diagramMarkers.filter { normalized.contains(it) }
                val queryMatches = queryTerms.filter { normalized.contains(it) }
                if (markerMatches.isEmpty() && queryMatches.isEmpty()) continue
                if (!isDiagramDocument && markerMatches.size < 2) continue
                if (isDiagramDocument && markerMatches.isEmpty() && queryMatches.size < 2) continue

                val sameDocument = documentId in primaryDocumentIds
                val score = (if (isDiagramDocument) 40 else 0) +
                    markerMatches.size * 12 +
                    queryMatches.size * 9 +
                    (if (sameDocument) 5 else 0)
                val matchTerms = (queryMatches + markerMatches).distinct()
                val firstMatch = matchTerms.map { normalized.indexOf(it) }
                    .filter { it >= 0 }.minOrNull() ?: 0
                val start = (firstMatch - 100).coerceAtLeast(0)
                val end = (firstMatch + 260).coerceAtMost(body.length)
                val snippet = body.substring(start, end).replace(Regex("\\s+"), " ").trim()

                ranked += score to SearchHit(
                    documentId = documentId,
                    documentName = documentName,
                    pageNumber = page.optInt("page", i + 1),
                    extraction = page.optString("extraction", "PDF text"),
                    snippet = snippet
                )
            }
        }

        val indexed = ranked
            .sortedWith(
                compareByDescending<Pair<Int, SearchHit>> { it.first }
                    .thenBy { it.second.documentName.lowercase() }
                    .thenBy { it.second.pageNumber }
            )
            .map { it.second }
            .distinctBy { it.documentId to it.pageNumber }
            .take(limit)
        if (indexed.isNotEmpty()) return indexed

        // Scanned/vector drawings may contain no extractable text at all.
        // Return a few clearly-labelled source pages for manual visual inspection,
        // never as AI-verified wiring evidence.
        return unindexedDiagramPages
            .distinctBy { it.documentId to it.pageNumber }
            .take(limit)
    }
}
