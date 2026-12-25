package lk.s14.offlineai

import android.content.Context
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom

internal fun needsAccessTokenRefresh(
    expiresAtEpochSeconds: Long,
    nowEpochSeconds: Long,
    leewaySeconds: Long = 60L
): Boolean = expiresAtEpochSeconds <= 0L || expiresAtEpochSeconds <= nowEpochSeconds + leewaySeconds

class S14ApiException(
    val httpStatus: Int,
    val errorCode: String,
    override val message: String
) : IOException(message)

object S14CloudApi {
    const val BASE_URL = "https://s14-access-control.sahaninduwara28.workers.dev"
    private const val CONNECT_TIMEOUT_MS = 15_000
    private const val READ_TIMEOUT_MS = 30_000
    private const val MAX_JSON_BYTES = 256 * 1024
    private const val MAX_CIPHERTEXT_BYTES = 25 * 1024 * 1024

    fun recoverExistingMasterAdmin(context: Context, username: String): S14CloudIdentity {
        val normalized = username.trim().lowercase()
        require(normalized.length in 3..32) {
            "Master Admin username එක අකුරු 3ත් 32ත් අතර විය යුතුයි."
        }
        // The Worker only returns a challenge if BOTH this phone's registered
        // ECDSA signing key and ECDH document-encryption key match the approved
        // Master Admin device already stored on the server.
        S14DeviceKeys.ensure(context, normalized)
        val request = JSONObject()
            .put("username", normalized)
            .put("publicJwk", S14DeviceKeys.signingPublicJwk(context, normalized))
            .put("encryptionPublicJwk", S14DocumentCrypto.deviceEncryptionPublicJwk(context))
        val challenge = jsonRequest(
            "POST",
            "/v1/auth/master-recovery/challenge",
            request,
            null
        )
        val deviceId = challenge.getString("deviceId")
        val challengeId = challenge.getString("challengeId")
        val nonce = challenge.getString("challenge")
        val message = listOf("S14-AUTH-V1", nonce, deviceId, challengeId)
            .joinToString("\n").toByteArray(Charsets.UTF_8)
        val signature = S14Crypto.b64Url(S14DeviceKeys.sign(context, normalized, message))
        val session = jsonRequest(
            "POST",
            "/v1/auth/session",
            JSONObject()
                .put("deviceId", deviceId)
                .put("challengeId", challengeId)
                .put("signature", signature),
            null
        )
        val user = session.getJSONObject("user")
        require(user.optString("role") == "master_admin") {
            "Recovered device is not registered to a Master Admin account."
        }
        val identity = tokenIdentity(
            username = user.getString("username"),
            userId = user.getString("id"),
            role = user.getString("role"),
            organizationId = session.getString("organizationId"),
            deviceId = session.getString("deviceId"),
            response = session
        )
        S14CloudIdentityStore.put(context, identity)
        return identity
    }

    /**
     * Re-registers a freshly installed copy of the owner's Android app.
     * Requires the one-time owner recovery secret. The Worker revokes the old
     * Master Admin device record, approves this new device, and returns a
     * short-lived challenge. No old app private key is exported or reused.
     */
    fun rebindMasterAdmin(
        context: Context,
        username: String,
        recoverySecret: String,
        deviceLabel: String
    ): S14CloudIdentity {
        val normalized = username.trim().lowercase()
        require(normalized.length in 3..32) {
            "Master Admin username එක අකුරු 3ත් 32ත් අතර විය යුතුයි."
        }
        require(recoverySecret.length >= 32) { "Master Admin recovery code එක වලංගු නොවේ." }
        S14DeviceKeys.ensure(context, normalized)
        val response = jsonRequest(
            "POST",
            "/v1/auth/master-recovery/rebind",
            JSONObject()
                .put("username", normalized)
                .put("bootstrapSecret", recoverySecret)
                .put("deviceLabel", deviceLabel.take(80))
                .put("publicJwk", S14DeviceKeys.signingPublicJwk(context, normalized))
                .put("encryptionPublicJwk", S14DocumentCrypto.deviceEncryptionPublicJwk(context)),
            null
        )
        val deviceId = response.getString("deviceId")
        val challengeId = response.getString("challengeId")
        val nonce = response.getString("challenge")
        val proof = listOf("S14-AUTH-V1", nonce, deviceId, challengeId)
            .joinToString("\n").toByteArray(Charsets.UTF_8)
        val signature = S14Crypto.b64Url(S14DeviceKeys.sign(context, normalized, proof))
        val session = jsonRequest(
            "POST",
            "/v1/auth/session",
            JSONObject()
                .put("deviceId", deviceId)
                .put("challengeId", challengeId)
                .put("signature", signature),
            null
        )
        val user = session.getJSONObject("user")
        require(user.optString("role") == "master_admin") {
            "Recovered account is not the Master Admin account."
        }
        val identity = tokenIdentity(
            username = user.getString("username"),
            userId = user.getString("id"),
            role = user.getString("role"),
            organizationId = session.getString("organizationId"),
            deviceId = session.getString("deviceId"),
            response = session
        )
        S14CloudIdentityStore.put(context, identity)
        return identity
    }

    fun bootstrapStatus(): JSONObject =
        jsonRequest("GET", "/v1/bootstrap/status", null, null)

    fun bootstrap(
        context: Context,
        bootstrapSecret: String,
        organizationName: String,
        username: String,
        displayName: String,
        deviceLabel: String
    ): S14CloudIdentity {
        require(bootstrapSecret.length >= 32) { "Bootstrap code එක වලංගු නොවේ." }
        val body = JSONObject()
            .put("bootstrapSecret", bootstrapSecret)
            .put("organizationName", organizationName.trim())
            .put("username", username.trim().lowercase())
            .put("displayName", displayName.trim())
            .put("deviceLabel", deviceLabel.take(80))
            .put("publicJwk", S14DeviceKeys.signingPublicJwk(context, username))
            .put("encryptionPublicJwk", S14DocumentCrypto.deviceEncryptionPublicJwk(context))
        val response = jsonRequest("POST", "/v1/bootstrap/claim", body, null)
        val user = response.getJSONObject("user")
        val organization = response.getJSONObject("organization")
        val identity = tokenIdentity(
            username = user.getString("username"),
            userId = user.getString("id"),
            role = user.getString("role"),
            organizationId = organization.getString("id"),
            deviceId = response.getString("deviceId"),
            response = response
        )
        S14CloudIdentityStore.put(context, identity)
        return identity
    }

    fun claimInvitation(
        context: Context,
        username: String,
        activationToken: String,
        deviceLabel: String
    ): S14CloudIdentity {
        require(username.trim().length in 3..32) { "Username එක අකුරු 3ත් 32ත් අතර විය යුතුයි." }
        require(activationToken.length in 30..128) { "Invitation code එක වලංගු නොවේ." }
        S14DeviceKeys.ensure(context, username)
        val body = JSONObject()
            .put("activationToken", activationToken)
            .put("deviceLabel", deviceLabel.take(80))
            .put("platform", "android")
            .put("publicJwk", S14DeviceKeys.signingPublicJwk(context, username))
            .put("encryptionPublicJwk", S14DocumentCrypto.deviceEncryptionPublicJwk(context))
        val response = jsonRequest("POST", "/v1/invitations/claim", body, null)
        val identity = S14CloudIdentity(
            username = response.optString("username", username).lowercase(),
            userId = "",
            role = response.optString("role"),
            organizationId = "",
            deviceId = response.getString("deviceId"),
            pendingApproval = response.optString("status") == "PENDING_APPROVAL"
        )
        S14CloudIdentityStore.put(context, identity)
        return identity
    }

    fun authenticate(context: Context, identity: S14CloudIdentity): S14CloudIdentity {
        require(identity.deviceId.isNotBlank()) { "Registered device ID එක හමු වුණේ නැහැ." }
        S14DeviceKeys.ensure(context, identity.username)
        val challenge = jsonRequest(
            "POST",
            "/v1/auth/challenge",
            JSONObject().put("deviceId", identity.deviceId),
            null
        )
        val challengeId = challenge.getString("challengeId")
        val nonce = challenge.getString("challenge")
        val message = listOf("S14-AUTH-V1", nonce, identity.deviceId, challengeId)
            .joinToString("\n").toByteArray(Charsets.UTF_8)
        val signature = S14Crypto.b64Url(S14DeviceKeys.sign(context, identity.username, message))
        val session = jsonRequest(
            "POST",
            "/v1/auth/session",
            JSONObject()
                .put("deviceId", identity.deviceId)
                .put("challengeId", challengeId)
                .put("signature", signature),
            null
        )
        val user = session.getJSONObject("user")
        val updated = tokenIdentity(
            username = user.getString("username"),
            userId = user.getString("id"),
            role = user.getString("role"),
            organizationId = session.optString("organizationId", identity.organizationId),
            deviceId = session.getString("deviceId"),
            response = session
        )
        S14CloudIdentityStore.put(context, updated)
        return updated
    }

    fun canUseOffline(identity: S14CloudIdentity): Boolean {
        if (identity.pendingApproval || identity.offlineLease.isBlank()) return false
        return runCatching {
            val claims = S14Crypto.verifyServerJwt(identity.offlineLease, "offline_lease")
            claims.optString("uid") == identity.userId &&
                claims.optString("did") == identity.deviceId &&
                claims.optString("org") == identity.organizationId &&
                claims.optString("role") == identity.role
        }.getOrDefault(false)
    }

    fun authenticatedJson(
        context: Context,
        identity: S14CloudIdentity,
        method: String,
        path: String,
        body: JSONObject? = null
    ): JSONObject {
        val bytes = body?.toString()?.toByteArray(Charsets.UTF_8) ?: ByteArray(0)
        return authenticatedBytes(context, identity, method, path, bytes, "application/json")
            .let { JSONObject(String(it, Charsets.UTF_8)) }
    }

    fun authenticatedBytes(
        context: Context,
        identity: S14CloudIdentity,
        method: String,
        path: String,
        body: ByteArray = ByteArray(0),
        contentType: String = "application/octet-stream"
    ): ByteArray {
        require(path.startsWith("/v1/") && !path.contains("#")) { "Invalid S14 API path." }
        val current = freshIdentity(context, identity)
        return try {
            authenticatedBytesOnce(context, current, method, path, body, contentType)
        } catch (error: S14ApiException) {
            // A server-side expiry or key/session rotation may invalidate a token
            // earlier than the locally stored expiry. Re-authenticate only for
            // INVALID_TOKEN, never for revoked devices or invalid request proofs.
            if (error.httpStatus != 401 || error.errorCode != "INVALID_TOKEN") throw error
            val refreshed = authenticate(context, current)
            authenticatedBytesOnce(context, refreshed, method, path, body, contentType)
        }
    }

    @Synchronized
    private fun freshIdentity(context: Context, identity: S14CloudIdentity): S14CloudIdentity {
        // A previous request may already have refreshed this account. Prefer the
        // encrypted identity-store version when it matches the same user/device.
        val stored = runCatching {
            S14CloudIdentityStore.get(context, identity.username)
        }.getOrNull()
        val candidate = stored?.takeIf {
            it.userId == identity.userId &&
                it.deviceId == identity.deviceId &&
                it.organizationId == identity.organizationId &&
                !it.pendingApproval
        } ?: identity
        val now = System.currentTimeMillis() / 1000L
        return if (needsAccessTokenRefresh(candidate.accessTokenExpiresAt, now)) {
            authenticate(context, candidate)
        } else {
            candidate
        }
    }

    private fun authenticatedBytesOnce(
        context: Context,
        identity: S14CloudIdentity,
        method: String,
        path: String,
        body: ByteArray,
        contentType: String
    ): ByteArray {
        require(identity.accessToken.isNotBlank()) { "Cloud session එකට නැවත login විය යුතුයි." }
        val timestamp = (System.currentTimeMillis() / 1000L).toString()
        val nonce = ByteArray(32).also { SecureRandom().nextBytes(it) }.let(S14Crypto::b64Url)
        val upperMethod = method.uppercase()
        val canonical = listOf(
            "S14-REQ-V1",
            timestamp,
            nonce,
            upperMethod,
            path,
            S14Crypto.b64Url(S14Crypto.sha256(body))
        ).joinToString("\n").toByteArray(Charsets.UTF_8)
        val signature = S14Crypto.b64Url(S14DeviceKeys.sign(context, identity.username, canonical))
        val headers = mapOf(
            "Authorization" to "Bearer ${identity.accessToken}",
            "X-S14-Timestamp" to timestamp,
            "X-S14-Nonce" to nonce,
            "X-S14-Signature" to signature,
            "Content-Type" to contentType,
            "Accept" to "application/json"
        )
        return perform(upperMethod, path, body, headers, MAX_CIPHERTEXT_BYTES)
    }

    fun adminDevices(context: Context, identity: S14CloudIdentity): JSONObject =
        authenticatedJson(context, identity, "GET", "/v1/admin/devices")

    fun adminInvitations(context: Context, identity: S14CloudIdentity): JSONObject =
        authenticatedJson(context, identity, "GET", "/v1/admin/invitations")

    fun cancelInvitation(context: Context, identity: S14CloudIdentity, invitationId: String): JSONObject {
        requireUuid(invitationId)
        return authenticatedJson(context, identity, "DELETE", "/v1/admin/invitations/$invitationId")
    }

    fun cancelPendingDevice(context: Context, identity: S14CloudIdentity, deviceId: String): JSONObject {
        requireUuid(deviceId)
        return authenticatedJson(context, identity, "DELETE", "/v1/admin/devices/$deviceId/pending")
    }

    fun approveDevice(context: Context, identity: S14CloudIdentity, deviceId: String): JSONObject {
        requireUuid(deviceId)
        return authenticatedJson(
            context, identity, "POST", "/v1/admin/devices/$deviceId/approve", JSONObject()
        )
    }

    fun revokeDevice(context: Context, identity: S14CloudIdentity, deviceId: String): JSONObject {
        requireUuid(deviceId)
        return authenticatedJson(
            context, identity, "POST", "/v1/admin/devices/$deviceId/revoke", JSONObject()
        )
    }

    fun adminUsers(context: Context, identity: S14CloudIdentity): JSONObject =
        authenticatedJson(context, identity, "GET", "/v1/admin/users")

    fun createInvitation(
        context: Context,
        identity: S14CloudIdentity,
        username: String,
        displayName: String,
        role: String
    ): JSONObject {
        require(role == "supervisor" || role == "technician")
        return authenticatedJson(
            context,
            identity,
            "POST",
            "/v1/admin/invitations",
            JSONObject()
                .put("username", username.trim().lowercase())
                .put("displayName", displayName.trim())
                .put("role", role)
        )
    }

    fun changeUserRole(
        context: Context,
        identity: S14CloudIdentity,
        userId: String,
        role: String
    ): JSONObject {
        requireUuid(userId)
        require(role == "supervisor" || role == "technician")
        return authenticatedJson(
            context,
            identity,
            "POST",
            "/v1/admin/users/$userId/role",
            JSONObject().put("role", role)
        )
    }

    fun disableUser(context: Context, identity: S14CloudIdentity, userId: String): JSONObject {
        requireUuid(userId)
        return authenticatedJson(
            context,
            identity,
            "POST",
            "/v1/admin/users/$userId/disable",
            JSONObject()
        )
    }

    fun documentTargets(context: Context, identity: S14CloudIdentity): JSONObject =
        authenticatedJson(context, identity, "GET", "/v1/admin/document-targets")

    fun listAdminDocuments(context: Context, identity: S14CloudIdentity): JSONObject =
        authenticatedJson(context, identity, "GET", "/v1/admin/documents")

    fun createDocumentManifest(
        context: Context,
        identity: S14CloudIdentity,
        metadata: JSONObject
    ): JSONObject =
        authenticatedJson(context, identity, "POST", "/v1/admin/documents", metadata)

    fun uploadDocumentCiphertext(
        context: Context,
        identity: S14CloudIdentity,
        documentId: String,
        ciphertext: ByteArray
    ): JSONObject {
        requireUuid(documentId)
        require(ciphertext.size in 1..MAX_CIPHERTEXT_BYTES)
        return JSONObject(
            String(
                authenticatedBytes(
                    context, identity, "PUT",
                    "/v1/admin/documents/$documentId/ciphertext",
                    ciphertext, "application/octet-stream"
                ),
                Charsets.UTF_8
            )
        )
    }

    fun listUserDocuments(context: Context, identity: S14CloudIdentity): JSONObject =
        authenticatedJson(context, identity, "GET", "/v1/documents")

    fun downloadUserDocument(
        context: Context,
        identity: S14CloudIdentity,
        documentId: String
    ): ByteArray {
        requireUuid(documentId)
        return authenticatedBytes(
            context,
            identity,
            "GET",
            "/v1/documents/$documentId/ciphertext",
            ByteArray(0),
            "application/octet-stream"
        )
    }

    fun revokeDocument(context: Context, identity: S14CloudIdentity, documentId: String): JSONObject {
        requireUuid(documentId)
        return authenticatedJson(
            context, identity, "POST", "/v1/admin/documents/$documentId/revoke", JSONObject()
        )
    }

    fun deleteDocument(context: Context, identity: S14CloudIdentity, documentId: String): JSONObject {
        requireUuid(documentId)
        return authenticatedJson(
            context, identity, "POST", "/v1/admin/documents/$documentId/delete", JSONObject()
        )
    }

    private fun tokenIdentity(
        username: String,
        userId: String,
        role: String,
        organizationId: String,
        deviceId: String,
        response: JSONObject
    ): S14CloudIdentity {
        val accessToken = response.getString("accessToken")
        val offlineLease = response.getString("offlineLease")
        val accessClaims = S14Crypto.verifyServerJwt(accessToken, "access")
        val offlineClaims = S14Crypto.verifyServerJwt(offlineLease, "offline_lease")
        require(accessClaims.optString("uid") == userId &&
            accessClaims.optString("did") == deviceId &&
            accessClaims.optString("org") == organizationId &&
            accessClaims.optString("role") == role) { "Server access token identity mismatch." }
        require(offlineClaims.optString("uid") == userId &&
            offlineClaims.optString("did") == deviceId &&
            offlineClaims.optString("org") == organizationId &&
            offlineClaims.optString("role") == role) { "Server offline lease identity mismatch." }
        return S14CloudIdentity(
            username = username.trim().lowercase(),
            userId = userId,
            role = role,
            organizationId = organizationId,
            deviceId = deviceId,
            accessToken = accessToken,
            accessTokenExpiresAt = response.optLong("accessTokenExpiresAt"),
            offlineLease = offlineLease,
            offlineLeaseExpiresAt = response.optLong("offlineLeaseExpiresAt")
        )
    }

    private fun requireUuid(value: String) {
        require(value.matches(Regex("[A-Fa-f0-9-]{36}"))) { "Invalid S14 identifier." }
    }

    private fun jsonRequest(
        method: String,
        path: String,
        body: JSONObject?,
        headers: Map<String, String>?
    ): JSONObject {
        val bytes = body?.toString()?.toByteArray(Charsets.UTF_8) ?: ByteArray(0)
        return JSONObject(String(perform(method, path, bytes, headers, MAX_JSON_BYTES), Charsets.UTF_8))
    }

    private fun perform(
        method: String,
        path: String,
        body: ByteArray,
        headers: Map<String, String>?,
        maxResponseBytes: Int
    ): ByteArray {
        require(path.startsWith("/") && !path.startsWith("//") && !path.contains("#"))
        val connection = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            useCaches = false
            instanceFollowRedirects = false
            setRequestProperty("Cache-Control", "no-store")
            headers?.forEach { (name, value) -> setRequestProperty(name, value) }
            if (method != "GET" && method != "HEAD") {
                doOutput = true
                if (getRequestProperty("Content-Type") == null) {
                    setRequestProperty("Content-Type", "application/octet-stream")
                }
                setFixedLengthStreamingMode(body.size)
            }
        }
        try {
            if (method != "GET" && method != "HEAD") {
                connection.outputStream.use { it.write(body) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val response = ByteArrayOutputStream()
            stream?.use { input ->
                val buffer = ByteArray(16 * 1024)
                var total = 0
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    total += count
                    if (total > maxResponseBytes) throw IOException("S14 server response is too large.")
                    response.write(buffer, 0, count)
                }
            }
            val bytes = response.toByteArray()
            if (status !in 200..299) {
                val json = runCatching { JSONObject(String(bytes, Charsets.UTF_8)) }.getOrNull()
                val error = json?.optJSONObject("error")
                throw S14ApiException(
                    status,
                    error?.optString("code", "HTTP_$status") ?: "HTTP_$status",
                    error?.optString("message", "S14 server request failed.") ?: "S14 server request failed."
                )
            }
            return bytes
        } finally {
            connection.disconnect()
        }
    }
}
