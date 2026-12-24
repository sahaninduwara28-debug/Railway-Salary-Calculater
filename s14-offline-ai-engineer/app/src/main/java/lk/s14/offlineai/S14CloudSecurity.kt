package lk.s14.offlineai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class S14CloudIdentity(
    val username: String,
    val userId: String,
    val role: String,
    val organizationId: String,
    val deviceId: String,
    val accessToken: String = "",
    val accessTokenExpiresAt: Long = 0L,
    val offlineLease: String = "",
    val offlineLeaseExpiresAt: Long = 0L,
    val pendingApproval: Boolean = false
) {
    val isAuthorized: Boolean
        get() = userId.isNotBlank() && deviceId.isNotBlank() && !pendingApproval &&
            accessToken.isNotBlank() && offlineLease.isNotBlank()
}

object S14CloudIdentityStore {
    private const val FILE_NAME = "s14-cloud-identities.enc"
    private const val KEY_ALIAS = "s14_cloud_identity_store_v1"
    private const val IV_LENGTH = 12

    @Synchronized
    fun get(context: Context, username: String): S14CloudIdentity? =
        all(context)[username.trim().lowercase()]

    @Synchronized
    fun all(context: Context): Map<String, S14CloudIdentity> {
        val file = File(context.filesDir, FILE_NAME)
        if (!file.isFile) return emptyMap()
        val encrypted = file.readBytes()
        val plain = try {
            require(encrypted.size > IV_LENGTH + 16) { "Cloud identity file is incomplete." }
            val iv = encrypted.copyOfRange(0, IV_LENGTH)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
            cipher.doFinal(encrypted, IV_LENGTH, encrypted.size - IV_LENGTH)
        } finally {
            encrypted.fill(0)
        }
        return try {
            val root = JSONObject(String(plain, Charsets.UTF_8))
            val result = linkedMapOf<String, S14CloudIdentity>()
            val keys = root.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val item = root.optJSONObject(key) ?: continue
                val identity = fromJson(item)
                result[key.lowercase()] = identity
            }
            result
        } finally {
            plain.fill(0)
        }
    }

    @Synchronized
    fun put(context: Context, identity: S14CloudIdentity) {
        require(identity.username.isNotBlank() && identity.username.length <= 32)
        require(identity.deviceId.matches(Regex("[A-Fa-f0-9-]{20,40}")))
        val all = all(context).toMutableMap()
        all[identity.username.trim().lowercase()] = identity
        save(context, all)
    }

    @Synchronized
    fun remove(context: Context, username: String) {
        val all = all(context).toMutableMap()
        all.remove(username.trim().lowercase())
        save(context, all)
    }

    private fun fromJson(value: JSONObject) = S14CloudIdentity(
        username = value.getString("username"),
        userId = value.optString("userId"),
        role = value.optString("role"),
        organizationId = value.optString("organizationId"),
        deviceId = value.getString("deviceId"),
        accessToken = value.optString("accessToken"),
        accessTokenExpiresAt = value.optLong("accessTokenExpiresAt"),
        offlineLease = value.optString("offlineLease"),
        offlineLeaseExpiresAt = value.optLong("offlineLeaseExpiresAt"),
        pendingApproval = value.optBoolean("pendingApproval", false)
    )

    private fun toJson(value: S14CloudIdentity) = JSONObject()
        .put("username", value.username)
        .put("userId", value.userId)
        .put("role", value.role)
        .put("organizationId", value.organizationId)
        .put("deviceId", value.deviceId)
        .put("accessToken", value.accessToken)
        .put("accessTokenExpiresAt", value.accessTokenExpiresAt)
        .put("offlineLease", value.offlineLease)
        .put("offlineLeaseExpiresAt", value.offlineLeaseExpiresAt)
        .put("pendingApproval", value.pendingApproval)

    private fun save(context: Context, identities: Map<String, S14CloudIdentity>) {
        val root = JSONObject()
        identities.forEach { (username, identity) -> root.put(username, toJson(identity)) }
        val plain = root.toString().toByteArray(Charsets.UTF_8)
        val encrypted = try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key())
            cipher.iv + cipher.doFinal(plain)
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
                check(destination.renameTo(backup)) { "Existing cloud identity file could not be backed up." }
            }
            if (!temporary.renameTo(destination)) {
                if (backup.exists()) backup.renameTo(destination)
                throw IllegalStateException("Cloud identity save failed.")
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

object S14DeviceKeys {
    private const val ECDH_STORE_KEY = "s14_device_ecdh_store_v1"
    private const val IV_LENGTH = 12
    private const val CURVE = "secp256r1"

    private fun suffix(username: String): String =
        S14Crypto.sha256(username.trim().lowercase().toByteArray()).take(10)
            .joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }

    private fun signingAlias(username: String) = "s14_cloud_device_signing_v1"
    private fun ecdhPrivateFile(context: Context, username: String) =
        File(context.filesDir, "s14-ecdh-${suffix(username)}.enc")
    private fun ecdhPublicFile(context: Context, username: String) =
        File(context.filesDir, "s14-ecdh-${suffix(username)}.json")

    @Synchronized
    fun ensure(context: Context, username: String) {
        require(username.trim().length in 3..32)
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val signAlias = signingAlias(username)
        if (!store.containsAlias(signAlias)) {
            val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
            generator.initialize(
                KeyGenParameterSpec.Builder(signAlias, KeyProperties.PURPOSE_SIGN)
                    .setAlgorithmParameterSpec(ECGenParameterSpec(CURVE))
                    .setDigests(KeyProperties.DIGEST_SHA256)
                    .build()
            )
            generator.generateKeyPair()
        }
        val privateFile = ecdhPrivateFile(context, username)
        val publicFile = ecdhPublicFile(context, username)
        if (privateFile.isFile && publicFile.isFile) {
            runCatching { loadEcdhPrivate(context, username) }
                .onSuccess { return }
        }
        privateFile.delete()
        publicFile.delete()
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec(CURVE), SecureRandom())
        val pair = generator.generateKeyPair()
        val publicJwk = jwk(pair.public as ECPublicKey)
        val privateBytes = pair.private.encoded
        val encrypted = try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, ecdhStoreKey())
            cipher.iv + cipher.doFinal(privateBytes)
        } finally {
            privateBytes.fill(0)
        }
        try {
            FileOutputStream(privateFile).use { it.write(encrypted) }
            val tmp = File(context.filesDir, publicFile.name + ".tmp")
            tmp.writeText(publicJwk.toString(), Charsets.UTF_8)
            check(tmp.renameTo(publicFile)) { "Device encryption public key save failed." }
        } finally {
            encrypted.fill(0)
        }
    }

    fun signingPublicJwk(context: Context, username: String): JSONObject {
        ensure(context, username)
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val certificate = store.getCertificate(signingAlias(username))
            ?: throw IllegalStateException("Device signing certificate is missing.")
        return jwk(certificate.publicKey as ECPublicKey)
    }

    fun encryptionPublicJwk(context: Context, username: String): JSONObject {
        ensure(context, username)
        return JSONObject(ecdhPublicFile(context, username).readText(Charsets.UTF_8))
    }

    fun sign(context: Context, username: String, message: ByteArray): ByteArray {
        ensure(context, username)
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val privateKey = store.getKey(signingAlias(username), null) as? PrivateKey
            ?: throw IllegalStateException("Device signing key is missing.")
        val signature = Signature.getInstance("SHA256withECDSA")
        signature.initSign(privateKey)
        signature.update(message)
        return S14Crypto.derToP1363(signature.sign())
    }

    fun deriveEcdh(context: Context, username: String, remotePublicJwk: JSONObject): ByteArray {
        ensure(context, username)
        val privateKey = loadEcdhPrivate(context, username)
        val remotePublic = S14Crypto.publicKeyFromJwk(remotePublicJwk)
        val agreement = KeyAgreement.getInstance("ECDH")
        agreement.init(privateKey)
        agreement.doPhase(remotePublic, true)
        return agreement.generateSecret()
    }

    private fun loadEcdhPrivate(context: Context, username: String): PrivateKey {
        val encrypted = ecdhPrivateFile(context, username).readBytes()
        val plain = try {
            require(encrypted.size > IV_LENGTH + 16) { "Device encryption key file is incomplete." }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, ecdhStoreKey(), GCMParameterSpec(128, encrypted.copyOfRange(0, IV_LENGTH)))
            cipher.doFinal(encrypted, IV_LENGTH, encrypted.size - IV_LENGTH)
        } finally {
            encrypted.fill(0)
        }
        return try {
            KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(plain))
        } finally {
            plain.fill(0)
        }
    }

    private fun ecdhStoreKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ECDH_STORE_KEY, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                ECDH_STORE_KEY,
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

    private fun jwk(publicKey: ECPublicKey): JSONObject {
        val x = S14Crypto.fixedUnsigned(publicKey.w.affineX, 32)
        val y = S14Crypto.fixedUnsigned(publicKey.w.affineY, 32)
        return JSONObject()
            .put("kty", "EC")
            .put("crv", "P-256")
            .put("x", S14Crypto.b64Url(x))
            .put("y", S14Crypto.b64Url(y))
            .put("ext", true)
            .put("key_ops", JSONArray().put("verify"))
    }
}

object S14Crypto {
    const val JWT_PUBLIC_X = "AaGrqpYX1zzVG8W8ZJbb0F7f3egDaOn0BB9exSg4dG0"
    const val JWT_PUBLIC_Y = "_e4ZjlcrEPuG4o7w5rjeomu4i4zh0kOXwhae61DCQlM"

    fun b64Url(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

    fun b64UrlDecode(value: String): ByteArray {
        require(value.isNotBlank() && value.matches(Regex("[A-Za-z0-9_-]+"))) { "Invalid base64url value." }
        return Base64.decode(value, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    fun sha256(bytes: ByteArray): ByteArray =
        MessageDigest.getInstance("SHA-256").digest(bytes)

    fun sha256Hex(bytes: ByteArray): String =
        sha256(bytes).joinToString("") { "%02x".format(it) }

    fun fixedUnsigned(value: BigInteger, size: Int): ByteArray {
        val raw = value.toByteArray().let { if (it.size > 1 && it[0] == 0.toByte()) it.copyOfRange(1, it.size) else it }
        require(raw.size <= size) { "EC coordinate is too large." }
        return ByteArray(size - raw.size) + raw
    }

    fun publicKeyFromJwk(jwk: JSONObject): ECPublicKey {
        require(jwk.optString("kty") == "EC" && jwk.optString("crv") == "P-256")
        val x = BigInteger(1, b64UrlDecode(jwk.getString("x")))
        val y = BigInteger(1, b64UrlDecode(jwk.getString("y")))
        val parameters = AlgorithmParameters.getInstance("EC").apply {
            init(ECGenParameterSpec("secp256r1"))
        }.getParameterSpec(ECParameterSpec::class.java)
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), parameters)) as ECPublicKey
    }

    fun publicJwk(publicKey: ECPublicKey): JSONObject =
        JSONObject()
            .put("kty", "EC")
            .put("crv", "P-256")
            .put("x", b64Url(fixedUnsigned(publicKey.w.affineX, 32)))
            .put("y", b64Url(fixedUnsigned(publicKey.w.affineY, 32)))
            .put("ext", true)
            .put("key_ops", JSONArray().put("verify"))

    /** Android Signature returns ASN.1 DER; the Worker expects JOSE/P1363 (r || s). */
    fun derToP1363(der: ByteArray): ByteArray {
        var offset = 0
        require(der.size >= 8 && der[offset++].toInt() == 0x30) { "Invalid ECDSA DER sequence." }
        val sequenceLength = readDerLength(der, offset).also { offset = it.second }.first
        require(sequenceLength == der.size - offset) { "Invalid ECDSA DER length." }
        val r = readDerInteger(der, offset).also { offset = it.second }.first
        val s = readDerInteger(der, offset).also { offset = it.second }.first
        require(offset == der.size) { "Unexpected ECDSA DER data." }
        return fixedUnsigned(BigInteger(1, r), 32) + fixedUnsigned(BigInteger(1, s), 32)
    }

    /** WebCrypto ECDSA signatures are JOSE/P1363; Java Signature verification expects DER. */
    fun p1363ToDer(raw: ByteArray): ByteArray {
        require(raw.size == 64) { "ECDSA signature must be 64 bytes." }
        fun integer(part: ByteArray): ByteArray {
            var first = 0
            while (first < part.size - 1 && part[first] == 0.toByte()) first++
            var value = part.copyOfRange(first, part.size)
            if ((value[0].toInt() and 0x80) != 0) value = byteArrayOf(0) + value
            return byteArrayOf(0x02) + derLength(value.size) + value
        }
        val r = integer(raw.copyOfRange(0, 32))
        val s = integer(raw.copyOfRange(32, 64))
        val body = r + s
        return byteArrayOf(0x30) + derLength(body.size) + body
    }

    private fun readDerInteger(bytes: ByteArray, start: Int): Pair<ByteArray, Int> {
        var offset = start
        require(offset < bytes.size && bytes[offset++].toInt() == 0x02) { "Invalid ECDSA DER integer." }
        val (length, next) = readDerLength(bytes, offset)
        offset = next
        require(length in 1..33 && offset + length <= bytes.size) { "Invalid ECDSA DER integer length." }
        val raw = bytes.copyOfRange(offset, offset + length)
        return raw to (offset + length)
    }

    private fun readDerLength(bytes: ByteArray, start: Int): Pair<Int, Int> {
        require(start < bytes.size)
        val first = bytes[start].toInt() and 0xff
        if (first < 0x80) return first to (start + 1)
        val count = first and 0x7f
        require(count in 1..2 && start + 1 + count <= bytes.size)
        var length = 0
        for (i in 0 until count) length = (length shl 8) or (bytes[start + 1 + i].toInt() and 0xff)
        return length to (start + 1 + count)
    }

    private fun derLength(value: Int): ByteArray {
        require(value in 0..65535)
        if (value < 0x80) return byteArrayOf(value.toByte())
        if (value <= 0xff) return byteArrayOf(0x81.toByte(), value.toByte())
        return byteArrayOf(0x82.toByte(), (value shr 8).toByte(), value.toByte())
    }

    fun verifyServerJwt(
        token: String,
        expectedType: String,
        expectedUsername: String? = null,
        nowSeconds: Long = System.currentTimeMillis() / 1000L
    ): JSONObject {
        val parts = token.split(".")
        require(parts.size == 3 && parts.all { it.isNotBlank() }) { "Invalid server token." }
        val header = JSONObject(String(b64UrlDecode(parts[0]), Charsets.UTF_8))
        val claims = JSONObject(String(b64UrlDecode(parts[1]), Charsets.UTF_8))
        require(header.optString("alg") == "ES256" && header.optString("typ") == "JWT") {
            "Unsupported server token algorithm."
        }
        val key = publicKeyFromJwk(
            JSONObject().put("kty", "EC").put("crv", "P-256")
                .put("x", JWT_PUBLIC_X).put("y", JWT_PUBLIC_Y)
        )
        val verifier = Signature.getInstance("SHA256withECDSA")
        verifier.initVerify(key)
        verifier.update((parts[0] + "." + parts[1]).toByteArray(Charsets.UTF_8))
        require(verifier.verify(p1363ToDer(b64UrlDecode(parts[2])))) { "Server token signature is invalid." }
        require(claims.optString("iss") == "s14-access-control" &&
            claims.optString("aud") == "s14-android" &&
            claims.optString("typ") == expectedType &&
            claims.optLong("exp") > nowSeconds) { "Server token is expired or has invalid claims." }
        if (expectedUsername != null) {
            require(claims.optString("username", expectedUsername).equals(expectedUsername, true)) {
                "Server token account mismatch."
            }
        }
        return claims
    }
}
