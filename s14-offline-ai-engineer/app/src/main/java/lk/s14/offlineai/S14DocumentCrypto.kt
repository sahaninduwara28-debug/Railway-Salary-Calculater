package lk.s14.offlineai

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.CipherOutputStream
import javax.crypto.KeyAgreement
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

data class S14RemoteDocumentAccess(
    val organizationId: String,
    val userId: String,
    val deviceId: String,
    val serverDocumentId: String,
    val grantId: String,
    val ciphertextSha256: String,
    val offlineLease: String,
    val leaseExpiresAt: Long
)

data class S14DocumentRecipient(
    val deviceId: String,
    val encryptionPublicJwk: JSONObject
)

data class S14EncryptedDocumentPackage(
    val ciphertextFile: File,
    val plaintextSize: Long,
    val ciphertextSize: Long,
    val ciphertextSha256: String,
    val envelopesByDevice: Map<String, JSONObject>
)

/**
 * Client-side document encryption. Plain PDFs never go to the Worker or R2.
 *
 * Each device has its own ECDH key pair, separate from the ECDSA request-signing key.
 * A random AES-256 document key encrypts the PDF. That key is wrapped independently
 * for every selected device using ephemeral P-256 ECDH + HKDF-SHA256 + AES-256-GCM.
 */
object S14DocumentCrypto {
    const val ENVELOPE_ALGORITHM = "ECDH-P256-HKDF-SHA256-AES256GCM"
    const val MAX_PLAINTEXT_BYTES = 25L * 1024L * 1024L - 28L

    private const val DEVICE_ECDH_ALIAS = "s14_document_ecdh_p256_v1"
    private const val FALLBACK_AES_ALIAS = "s14_document_ecdh_fallback_aes_v1"
    private const val FALLBACK_FILE = "s14-document-ecdh-key.enc"
    private const val GCM_IV_BYTES = 12
    private const val GCM_TAG_BITS = 128
    private const val AES_KEY_BYTES = 32
    private const val HKDF_SALT_BYTES = 32
    private const val P256_COORDINATE_BYTES = 32
    private const val HKDF_INFO_PREFIX = "S14-DOC-KEY-V1"
    private const val JWT_PUBLIC_X = "6d_2tjJ4z7PxtEQ7D4m_hHcMKCJefAFaXZXTvv2YE-"
    private const val JWT_PUBLIC_Y = "wjveiX1gbtuSE5X0C-dhLoTfmzjg6bAbSyeV6XQZ3CA"
    private val random = SecureRandom()

    fun deviceEncryptionPublicJwk(context: Context): JSONObject =
        publicJwk(deviceKeyPair(context).public as ECPublicKey)

    fun verifyDocumentLease(access: S14RemoteDocumentAccess): Boolean {
        return try {
            val parts = access.offlineLease.split('.')
            if (parts.size != 3) return false
            val header = JSONObject(String(decodeBase64Url(parts[0]), Charsets.UTF_8))
            if (header.optString("alg") != "ES256" || header.optString("typ") != "JWT") return false
            val claims = JSONObject(String(decodeBase64Url(parts[1]), Charsets.UTF_8))
            val now = System.currentTimeMillis() / 1000L
            if (claims.optString("iss") != "s14-access-control" ||
                claims.optString("aud") != "s14-android" ||
                claims.optString("typ") != "document_lease" ||
                claims.optString("org") != access.organizationId ||
                claims.optString("uid") != access.userId ||
                claims.optString("did") != access.deviceId ||
                claims.optString("doc") != access.serverDocumentId ||
                claims.optString("gid") != access.grantId ||
                !claims.optString("sha256").equals(access.ciphertextSha256, ignoreCase = true) ||
                claims.optLong("exp") != access.leaseExpiresAt ||
                claims.optLong("iat") > now + 300L ||
                claims.optLong("exp") <= now ||
                claims.optLong("exp") - claims.optLong("iat") > 72L * 60L * 60L
            ) return false
            val params = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(java.security.spec.ECParameterSpec::class.java)
            val publicKey = KeyFactory.getInstance("EC").generatePublic(
                ECPublicKeySpec(
                    java.security.spec.ECPoint(
                        BigInteger(1, decodeBase64Url(JWT_PUBLIC_X)),
                        BigInteger(1, decodeBase64Url(JWT_PUBLIC_Y))
                    ),
                    params
                )
            )
            val signature = decodeBase64Url(parts[2])
            if (signature.size != 64) return false
            val verifier = java.security.Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update((parts[0] + "." + parts[1]).toByteArray(Charsets.UTF_8))
            verifier.verify(rawSignatureToDer(signature))
        } catch (_: Exception) {
            false
        }
    }

    private fun rawSignatureToDer(raw: ByteArray): ByteArray {
        require(raw.size == 64)
        fun integer(value: ByteArray): ByteArray {
            var first = 0
            while (first < value.size - 1 && value[first] == 0.toByte()) first++
            val core = value.copyOfRange(first, value.size)
            val normalized = if ((core[0].toInt() and 0x80) != 0) byteArrayOf(0) + core else core
            return byteArrayOf(0x02, normalized.size.toByte()) + normalized
        }
        val body = integer(raw.copyOfRange(0, 32)) + integer(raw.copyOfRange(32, 64))
        return byteArrayOf(0x30, body.size.toByte()) + body
    }

    fun remoteAccessFromJson(
        organizationId: String,
        userId: String,
        deviceId: String,
        document: JSONObject
    ): S14RemoteDocumentAccess = S14RemoteDocumentAccess(
        organizationId = organizationId,
        userId = userId,
        deviceId = deviceId,
        serverDocumentId = document.getString("documentId"),
        grantId = document.getJSONObject("envelope").optString("grantId", document.optString("grantId")),
        ciphertextSha256 = document.getString("ciphertextSha256"),
        offlineLease = document.getString("offlineGrant"),
        leaseExpiresAt = document.getLong("offlineGrantExpiresAt")
    )


    fun encryptForDevices(
        context: Context,
        sourcePdf: File,
        encryptedDestination: File,
        organizationId: String,
        documentId: String,
        recipients: List<S14DocumentRecipient>
    ): S14EncryptedDocumentPackage {
        require(sourcePdf.isFile && sourcePdf.length() >= 8L) { "Source PDF was not found or is empty." }
        require(sourcePdf.length() <= MAX_PLAINTEXT_BYTES) { "PDF exceeds the secure upload size limit." }
        require(sourcePdf.inputStream().use { input ->
            val signature = ByteArray(5)
            input.read(signature) == 5 && String(signature, Charsets.US_ASCII) == "%PDF-"
        }) { "Selected file is not a PDF." }
        require(organizationId.isNotBlank() && documentId.matches(Regex("[A-Fa-f0-9-]{20,40}"))) {
            "Invalid organization or document identifier."
        }
        require(recipients.isNotEmpty() && recipients.size <= 100) { "Select between 1 and 100 approved devices." }
        require(recipients.map { it.deviceId }.distinct().size == recipients.size) {
            "A recipient device was selected more than once."
        }

        val documentKey = ByteArray(AES_KEY_BYTES).also(random::nextBytes)
        try {
            encryptPdfFile(sourcePdf, encryptedDestination, documentKey)
            val envelopes = recipients.associate { recipient ->
                recipient.deviceId to wrapKeyForDevice(
                    documentKey,
                    recipient.encryptionPublicJwk,
                    organizationId,
                    documentId,
                    recipient.deviceId
                )
            }
            val cipherHash = sha256File(encryptedDestination)
            val cipherSize = encryptedDestination.length()
            check(cipherSize == sourcePdf.length() + GCM_IV_BYTES + GCM_TAG_BITS / 8) {
                "Encrypted package size is inconsistent."
            }
            return S14EncryptedDocumentPackage(
                ciphertextFile = encryptedDestination,
                plaintextSize = sourcePdf.length(),
                ciphertextSize = cipherSize,
                ciphertextSha256 = cipherHash,
                envelopesByDevice = envelopes
            )
        } catch (error: Exception) {
            encryptedDestination.delete()
            throw error
        } finally {
            documentKey.fill(0)
        }
    }

    /**
     * Decrypts a downloaded ciphertext package only after verifying its SHA-256.
     * Caller must place destination in cacheDir and delete it immediately after import.
     */
    fun decryptForThisDevice(
        context: Context,
        ciphertextFile: File,
        destinationPdf: File,
        expectedCiphertextSha256: String,
        expectedPlaintextSize: Long,
        organizationId: String,
        documentId: String,
        deviceId: String,
        envelope: JSONObject
    ) {
        require(ciphertextFile.isFile) { "Encrypted document was not found." }
        require(expectedPlaintextSize in 8L..MAX_PLAINTEXT_BYTES) { "Invalid document size." }
        require(sha256File(ciphertextFile).equals(expectedCiphertextSha256, ignoreCase = true)) {
            "Encrypted document integrity check failed."
        }

        val documentKey = unwrapKeyForThisDevice(
            context, organizationId, documentId, deviceId, envelope
        )
        try {
            decryptPdfFile(ciphertextFile, destinationPdf, documentKey, expectedPlaintextSize)
        } catch (error: Exception) {
            destinationPdf.delete()
            throw error
        } finally {
            documentKey.fill(0)
        }
    }

    fun sha256File(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
            buffer.fill(0)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun encryptPdfFile(source: File, destination: File, documentKey: ByteArray) {
        destination.parentFile?.mkdirs()
        val iv = ByteArray(GCM_IV_BYTES).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            Cipher.ENCRYPT_MODE,
            SecretKeySpec(documentKey, "AES"),
            GCMParameterSpec(GCM_TAG_BITS, iv)
        )
        FileOutputStream(destination).use { raw ->
            raw.write(iv)
            CipherOutputStream(raw, cipher).use { encrypted ->
                FileInputStream(source).use { input ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        encrypted.write(buffer, 0, count)
                    }
                    buffer.fill(0)
                }
            }
        }
        iv.fill(0)
    }

    private fun decryptPdfFile(
        ciphertext: File,
        destination: File,
        documentKey: ByteArray,
        expectedPlaintextSize: Long
    ) {
        destination.parentFile?.mkdirs()
        FileInputStream(ciphertext).use { raw ->
            val iv = ByteArray(GCM_IV_BYTES)
            readFully(raw, iv)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                SecretKeySpec(documentKey, "AES"),
                GCMParameterSpec(GCM_TAG_BITS, iv)
            )
            FileOutputStream(destination).use { output ->
                // Reading CipherInputStream to EOF is required to verify the GCM authentication tag.
                CipherInputStream(raw, cipher).use { decrypted ->
                    val buffer = ByteArray(64 * 1024)
                    var total = 0L
                    while (true) {
                        val count = decrypted.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= expectedPlaintextSize) { "Decrypted document size is invalid." }
                        output.write(buffer, 0, count)
                    }
                    buffer.fill(0)
                    check(total == expectedPlaintextSize) { "Decrypted document size is invalid." }
                }
            }
            iv.fill(0)
        }
        FileInputStream(destination).use { input ->
            val header = ByteArray(5)
            check(input.read(header) == 5 && String(header, Charsets.US_ASCII) == "%PDF-") {
                "Decrypted content is not a PDF."
            }
            header.fill(0)
        }
    }

    private fun wrapKeyForDevice(
        documentKey: ByteArray,
        recipientJwk: JSONObject,
        organizationId: String,
        documentId: String,
        deviceId: String
    ): JSONObject {
        val recipientPublic = publicKeyFromJwk(recipientJwk)
        val ephemeral = newSoftwareP256KeyPair()
        val shared = ecdh(ephemeral, recipientPublic)
        val salt = ByteArray(HKDF_SALT_BYTES).also(random::nextBytes)
        val wrapKey = hkdfSha256(
            shared,
            salt,
            contextInfo(organizationId, documentId, deviceId)
        )
        val iv = ByteArray(GCM_IV_BYTES).also(random::nextBytes)
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.ENCRYPT_MODE,
                SecretKeySpec(wrapKey, "AES"),
                GCMParameterSpec(GCM_TAG_BITS, iv)
            )
            cipher.updateAAD(contextInfo(organizationId, documentId, deviceId))
            val wrapped = cipher.doFinal(documentKey)
            return JSONObject()
                .put("algorithm", ENVELOPE_ALGORITHM)
                .put("ephemeralPublicJwk", publicJwk(ephemeral.public as ECPublicKey))
                .put("salt", base64Url(salt))
                .put("iv", base64Url(iv))
                .put("wrappedKey", base64Url(wrapped))
        } finally {
            shared.fill(0)
            wrapKey.fill(0)
            salt.fill(0)
            iv.fill(0)
        }
    }

    private fun unwrapKeyForThisDevice(
        context: Context,
        organizationId: String,
        documentId: String,
        deviceId: String,
        envelope: JSONObject
    ): ByteArray {
        require(envelope.optString("algorithm") == ENVELOPE_ALGORITHM) {
            "Unsupported document key envelope."
        }
        val ephemeralJwk = envelope.getJSONObject("ephemeralPublicJwk")
        val salt = decodeBase64Url(envelope.getString("salt"))
        val iv = decodeBase64Url(envelope.getString("iv"))
        val wrappedKey = decodeBase64Url(envelope.getString("wrappedKey"))
        require(salt.size == HKDF_SALT_BYTES && iv.size == GCM_IV_BYTES && wrappedKey.size == 48) {
            "Document key envelope has invalid lengths."
        }
        val shared = ecdh(deviceKeyPair(context), publicKeyFromJwk(ephemeralJwk))
        val info = contextInfo(organizationId, documentId, deviceId)
        val wrapKey = hkdfSha256(shared, salt, info)
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                SecretKeySpec(wrapKey, "AES"),
                GCMParameterSpec(GCM_TAG_BITS, iv)
            )
            cipher.updateAAD(info)
            return cipher.doFinal(wrappedKey).also {
                require(it.size == AES_KEY_BYTES) { "Unwrapped document key has invalid length." }
            }
        } finally {
            shared.fill(0)
            wrapKey.fill(0)
            salt.fill(0)
            iv.fill(0)
            wrappedKey.fill(0)
        }
    }

    private fun contextInfo(orgId: String, documentId: String, deviceId: String): ByteArray =
        "$HKDF_INFO_PREFIX|$orgId|$documentId|$deviceId".toByteArray(Charsets.UTF_8)

    private fun ecdh(local: KeyPair, remotePublic: java.security.PublicKey): ByteArray {
        val agreement = KeyAgreement.getInstance("ECDH")
        agreement.init(local.private)
        agreement.doPhase(remotePublic, true)
        return agreement.generateSecret()
    }

    private fun hkdfSha256(ikm: ByteArray, salt: ByteArray, info: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(salt, "HmacSHA256"))
        val prk = mac.doFinal(ikm)
        val output = ByteArrayOutputStream()
        var previous = ByteArray(0)
        var counter = 1
        while (output.size() < AES_KEY_BYTES) {
            mac.init(SecretKeySpec(prk, "HmacSHA256"))
            mac.update(previous)
            mac.update(info)
            mac.update(counter.toByte())
            val block = mac.doFinal()
            previous.fill(0)
            previous = block
            output.write(block)
            counter++
        }
        val result = output.toByteArray().copyOf(AES_KEY_BYTES)
        previous.fill(0)
        prk.fill(0)
        return result
    }

    private fun deviceKeyPair(context: Context): KeyPair {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runCatching {
                val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
                val privateKey = keyStore.getKey(DEVICE_ECDH_ALIAS, null) as? java.security.PrivateKey
                val certificate = keyStore.getCertificate(DEVICE_ECDH_ALIAS)
                if (privateKey != null && certificate != null) {
                    return KeyPair(certificate.publicKey, privateKey)
                }
                val generator = KeyPairGenerator.getInstance("EC", "AndroidKeyStore")
                generator.initialize(
                    KeyGenParameterSpec.Builder(
                        DEVICE_ECDH_ALIAS,
                        KeyProperties.PURPOSE_AGREE_KEY
                    )
                        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                        .build()
                )
                return generator.generateKeyPair()
            }
        }
        // API 26–30 fallback: wrap a software P-256 private key with an Android Keystore AES key.
        return softwareFallbackKeyPair(context)
    }

    private fun softwareFallbackKeyPair(context: Context): KeyPair {
        val file = File(context.noBackupFilesDir, FALLBACK_FILE)
        if (file.isFile) {
            val encrypted = file.readBytes()
            val plain = try {
                require(encrypted.size > GCM_IV_BYTES + 16) { "Stored device encryption key is incomplete." }
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(
                    Cipher.DECRYPT_MODE,
                    fallbackAesKey(),
                    GCMParameterSpec(GCM_TAG_BITS, encrypted.copyOfRange(0, GCM_IV_BYTES))
                )
                cipher.doFinal(encrypted, GCM_IV_BYTES, encrypted.size - GCM_IV_BYTES)
            } finally {
                encrypted.fill(0)
            }
            try {
                val json = JSONObject(String(plain, Charsets.UTF_8))
                val publicKey = publicKeyFromJwk(json.getJSONObject("publicJwk"))
                val privateBytes = decodeBase64Url(json.getString("privatePkcs8"))
                val privateKey = try {
                    KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(privateBytes))
                } finally {
                    privateBytes.fill(0)
                }
                return KeyPair(publicKey, privateKey)
            } finally {
                plain.fill(0)
            }
        }

        val pair = newSoftwareP256KeyPair()
        val serialized = JSONObject()
            .put("publicJwk", publicJwk(pair.public as ECPublicKey))
            .put("privatePkcs8", base64Url(pair.private.encoded))
            .toString()
            .toByteArray(Charsets.UTF_8)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, fallbackAesKey())
        val encrypted = cipher.iv + cipher.doFinal(serialized)
        serialized.fill(0)
        val temporary = File(context.noBackupFilesDir, "$FALLBACK_FILE.tmp")
        try {
            FileOutputStream(temporary).use { output ->
                output.write(encrypted)
                output.fd.sync()
            }
            check(temporary.renameTo(file)) { "Device encryption key could not be stored." }
        } finally {
            encrypted.fill(0)
            temporary.delete()
        }
        return pair
    }

    private fun fallbackAesKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(FALLBACK_AES_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                FALLBACK_AES_ALIAS,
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

    private fun newSoftwareP256KeyPair(): KeyPair {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp256r1"), random)
        return generator.generateKeyPair()
    }

    private fun publicKeyFromJwk(jwk: JSONObject): java.security.PublicKey {
        require(jwk.optString("kty") == "EC" && jwk.optString("crv") == "P-256" && !jwk.has("d")) {
            "Invalid P-256 public key."
        }
        val x = decodeBase64Url(jwk.getString("x"))
        val y = decodeBase64Url(jwk.getString("y"))
        require(x.size == P256_COORDINATE_BYTES && y.size == P256_COORDINATE_BYTES) {
            "Invalid P-256 public key coordinates."
        }
        val params = AlgorithmParameters.getInstance("EC").apply {
            init(ECGenParameterSpec("secp256r1"))
        }.getParameterSpec(java.security.spec.ECParameterSpec::class.java)
        return KeyFactory.getInstance("EC").generatePublic(
            ECPublicKeySpec(
                java.security.spec.ECPoint(BigInteger(1, x), BigInteger(1, y)),
                params
            )
        ).also {
            x.fill(0)
            y.fill(0)
        }
    }

    private fun publicJwk(publicKey: ECPublicKey): JSONObject =
        JSONObject()
            .put("kty", "EC")
            .put("crv", "P-256")
            .put("x", base64Url(fixed32(publicKey.w.affineX)))
            .put("y", base64Url(fixed32(publicKey.w.affineY)))
            .put("ext", true)
            .put("key_ops", org.json.JSONArray().put("deriveBits"))

    private fun fixed32(value: BigInteger): ByteArray {
        val raw = value.toByteArray()
        val unsigned = if (raw.size == 33 && raw[0] == 0.toByte()) raw.copyOfRange(1, 33) else raw
        require(unsigned.size <= P256_COORDINATE_BYTES)
        return ByteArray(P256_COORDINATE_BYTES - unsigned.size) + unsigned
    }

    private fun base64Url(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

    private fun decodeBase64Url(value: String): ByteArray {
        require(value.isNotBlank() && value.length <= 8192)
        return Base64.decode(value, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    private fun readFully(input: FileInputStream, buffer: ByteArray) {
        var offset = 0
        while (offset < buffer.size) {
            val count = input.read(buffer, offset, buffer.size - offset)
            check(count > 0) { "Encrypted document package is truncated." }
            offset += count
        }
    }
}
