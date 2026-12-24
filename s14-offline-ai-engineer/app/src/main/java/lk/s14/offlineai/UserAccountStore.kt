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
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec

data class LocalUserAccount(
    val username: String,
    val role: String,
    internal val saltB64: String,
    internal val hashB64: String,
    val biometricEnabled: Boolean
) {
    val isMasterAdmin: Boolean get() = role == ROLE_MASTER_ADMIN
    val isSupervisor: Boolean get() = role == ROLE_SUPERVISOR || isMasterAdmin
    val roleLabel: String get() = when (role) {
        ROLE_MASTER_ADMIN -> "Master Admin"
        ROLE_SUPERVISOR -> "Supervisor"
        else -> "Technician"
    }

    companion object {
        const val ROLE_MASTER_ADMIN = "MASTER_ADMIN"
        const val ROLE_SUPERVISOR = "SUPERVISOR"
        const val ROLE_TECHNICIAN = "TECHNICIAN"
    }
}

/**
 * Stores separate local PIN accounts in an AES-GCM encrypted file.
 * Only PIN verifiers (PBKDF2-HMAC-SHA256) are stored, never plaintext PINs.
 */
object UserAccountStore {
    private const val FILE_NAME = "s14-user-accounts.enc"
    private const val KEY_ALIAS = "s14_user_accounts_v1"
    private const val IV_BYTES = 12
    private const val PIN_ITERATIONS = 150_000

    fun hasAccounts(context: Context): Boolean = all(context).isNotEmpty()

    @Synchronized
    fun all(context: Context): List<LocalUserAccount> {
        val file = File(context.filesDir, FILE_NAME)
        val backup = File(context.filesDir, "$FILE_NAME.backup")
        if (!file.exists() && backup.isFile) {
            check(backup.renameTo(file)) { "Previous user accounts could not be recovered." }
        }
        if (!file.isFile) return emptyList()

        fun readAccounts(source: File): List<LocalUserAccount> {
            val encrypted = source.readBytes()
            val plain = try {
                require(encrypted.size > IV_BYTES + 16) { "User account file is incomplete." }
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
                val array = JSONArray(String(plain, Charsets.UTF_8))
                (0 until array.length()).map { index ->
                    val item = array.getJSONObject(index)
                    val account = LocalUserAccount(
                        username = item.getString("username"),
                        role = item.getString("role"),
                        saltB64 = item.getString("salt"),
                        hashB64 = item.getString("hash"),
                        biometricEnabled = item.optBoolean("biometricEnabled", false)
                    )
                    require(account.username.length in 3..32)
                    require(account.role == LocalUserAccount.ROLE_MASTER_ADMIN ||
                        account.role == LocalUserAccount.ROLE_SUPERVISOR ||
                        account.role == LocalUserAccount.ROLE_TECHNICIAN)
                    require(Base64.decode(account.saltB64, Base64.NO_WRAP).size == 16)
                    require(Base64.decode(account.hashB64, Base64.NO_WRAP).size == 32)
                    account
                }
            } finally {
                plain.fill(0)
            }
        }

        return try {
            readAccounts(file)
        } catch (primaryError: Exception) {
            if (!backup.isFile) throw primaryError
            file.delete()
            check(backup.renameTo(file)) { "User account backup restore failed." }
            readAccounts(file)
        }
    }

    fun authenticate(context: Context, username: String, pin: CharArray): LocalUserAccount? {
        return try {
            val user = all(context).firstOrNull { it.username.equals(username.trim(), ignoreCase = true) }
                ?: return null
            val salt = Base64.decode(user.saltB64, Base64.NO_WRAP)
            val expected = Base64.decode(user.hashB64, Base64.NO_WRAP)
            val spec = PBEKeySpec(pin, salt, PIN_ITERATIONS, 256)
            try {
                val actual = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                    .generateSecret(spec).encoded
                val valid = MessageDigest.isEqual(expected, actual)
                actual.fill(0)
                if (valid) user else null
            } finally {
                spec.clearPassword()
                salt.fill(0)
                expected.fill(0)
            }
        } finally {
            pin.fill('\u0000')
        }
    }

    @Synchronized
    fun create(
        context: Context,
        username: String,
        role: String,
        pin: CharArray
    ): LocalUserAccount {
        try {
            val name = username.trim()
            require(name.length in 3..32) { "Username එක අකුරු 3ත් 32ත් අතර විය යුතුයි." }
            require(role == LocalUserAccount.ROLE_MASTER_ADMIN ||
                role == LocalUserAccount.ROLE_SUPERVISOR ||
                role == LocalUserAccount.ROLE_TECHNICIAN) { "Invalid user role." }
            require(pin.size >= 6 && pin.all { it.isDigit() }) {
                "PIN එක අංක 6ක් හෝ ඊට වැඩි විය යුතුයි."
            }
            val users = all(context).toMutableList()
            require(users.none { it.username.equals(name, ignoreCase = true) }) {
                "මෙම username එක දැනටමත් භාවිතා වෙනවා."
            }
            val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
            val spec = PBEKeySpec(pin, salt, PIN_ITERATIONS, 256)
            val hash = try {
                SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                    .generateSecret(spec).encoded
            } finally {
                spec.clearPassword()
            }
            val account = LocalUserAccount(
                username = name,
                role = role,
                saltB64 = Base64.encodeToString(salt, Base64.NO_WRAP),
                hashB64 = Base64.encodeToString(hash, Base64.NO_WRAP),
                biometricEnabled = false
            )
            salt.fill(0)
            hash.fill(0)
            users += account
            save(context, users)
            return account
        } finally {
            pin.fill('\u0000')
        }
    }

    @Synchronized
    fun setServerRole(context: Context, username: String, role: String) {
        require(role in setOf(
            LocalUserAccount.ROLE_MASTER_ADMIN,
            LocalUserAccount.ROLE_SUPERVISOR,
            LocalUserAccount.ROLE_TECHNICIAN
        )) { "Invalid server role." }
        val users = all(context).toMutableList()
        val index = users.indexOfFirst { it.username.equals(username, ignoreCase = true) }
        require(index >= 0) { "User account එක හමු වුණේ නැහැ." }
        users[index] = users[index].copy(role = role)
        save(context, users)
    }

    @Synchronized
    fun updatePin(context: Context, username: String, pin: CharArray) {
        try {
            require(pin.size >= 6 && pin.all { it.isDigit() }) {
                "PIN එක අංක 6ක් හෝ ඊට වැඩි විය යුතුයි."
            }
            val users = all(context).toMutableList()
            val index = users.indexOfFirst { it.username.equals(username, ignoreCase = true) }
            require(index >= 0) { "User account එක හමු වුණේ නැහැ." }
            val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
            val spec = PBEKeySpec(pin, salt, PIN_ITERATIONS, 256)
            val hash = try {
                SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                    .generateSecret(spec).encoded
            } finally {
                spec.clearPassword()
            }
            users[index] = users[index].copy(
                saltB64 = Base64.encodeToString(salt, Base64.NO_WRAP),
                hashB64 = Base64.encodeToString(hash, Base64.NO_WRAP)
            )
            salt.fill(0)
            hash.fill(0)
            save(context, users)
        } finally {
            pin.fill('\u0000')
        }
    }

    @Synchronized
    fun setBiometricEnabled(context: Context, username: String, enabled: Boolean) {
        val users = all(context).toMutableList()
        val index = users.indexOfFirst { it.username.equals(username, ignoreCase = true) }
        require(index >= 0) { "User account එක හමු වුණේ නැහැ." }
        users[index] = users[index].copy(biometricEnabled = enabled)
        save(context, users)
    }

    private fun save(context: Context, users: List<LocalUserAccount>) {
        val array = JSONArray()
        users.forEach { user ->
            array.put(
                JSONObject()
                    .put("username", user.username)
                    .put("role", user.role)
                    .put("salt", user.saltB64)
                    .put("hash", user.hashB64)
                    .put("biometricEnabled", user.biometricEnabled)
            )
        }
        val plain = array.toString().toByteArray(Charsets.UTF_8)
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
                check(destination.renameTo(backup)) { "Existing user account file could not be backed up." }
            }
            if (!temporary.renameTo(destination)) {
                if (backup.exists()) backup.renameTo(destination)
                throw IllegalStateException("User account save failed.")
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
