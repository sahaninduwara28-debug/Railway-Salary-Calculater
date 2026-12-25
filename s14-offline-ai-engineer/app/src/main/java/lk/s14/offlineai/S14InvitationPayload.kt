package lk.s14.offlineai

/**
 * Compact, versioned payload for QR-based S14 invitation transfer.
 * It contains only the one-time username + activation token, never device keys.
 */
data class S14InvitationDetails(
    val username: String,
    val activationToken: String
)

object S14InvitationPayload {
    private const val PREFIX = "S14INV1"
    private val usernamePattern = Regex("^[a-z0-9][a-z0-9._-]{2,31}$")
    private val tokenPattern = Regex("^[A-Za-z0-9_-]{30,128}$")

    fun encode(username: String, activationToken: String): String {
        val normalized = username.trim().lowercase()
        require(usernamePattern.matches(normalized)) { "Invalid invitation username." }
        require(tokenPattern.matches(activationToken)) { "Invalid activation token." }
        return "$PREFIX|$normalized|$activationToken"
    }

    fun decode(payload: String?): S14InvitationDetails? {
        val raw = payload?.trim()?.takeIf { it.length in 1..1024 } ?: return null

        // Compact QR/copy payload.
        val parts = raw.split('|')
        if (parts.size == 3 && parts[0] == PREFIX) {
            val username = parts[1]
            val token = parts[2]
            if (usernamePattern.matches(username) && tokenPattern.matches(token)) {
                return S14InvitationDetails(username, token)
            }
            return null
        }

        // Full text shared by WhatsApp, SMS or email. Extract only the
        // expected fields; do not treat the entire message as an activation key.
        val usernameLine = raw.lineSequence()
            .firstOrNull { it.trimStart().startsWith("Username:", ignoreCase = true) }
            ?: return null
        val tokenLine = raw.lineSequence()
            .firstOrNull { it.trimStart().startsWith("Activation code:", ignoreCase = true) }
            ?: return null
        val username = usernameLine.substringAfter(':').trim().lowercase()
        val token = tokenLine.substringAfter(':').trim()
        if (!usernamePattern.matches(username) || !tokenPattern.matches(token)) return null
        return S14InvitationDetails(username, token)
    }
}
