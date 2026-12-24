package lk.s14.offlineai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class S14InvitationPayloadTest {
    private val token = "A".repeat(43)

    @Test
    fun roundTripsAnInvitationForQrScanning() {
        val encoded = S14InvitationPayload.encode("tech_01", token)
        val decoded = S14InvitationPayload.decode(encoded)
        assertEquals(S14InvitationDetails("tech_01", token), decoded)
    }

    @Test
    fun normalizesUsernameWhenEncoding() {
        val encoded = S14InvitationPayload.encode("Tech_01", token)
        assertEquals("S14INV1|tech_01|$token", encoded)
    }

    @Test
    fun rejectsWrongQrPrefixAndExtraFields() {
        assertNull(S14InvitationPayload.decode("OTHER|tech_01|$token"))
        assertNull(S14InvitationPayload.decode("S14INV1|tech_01|$token|extra"))
    }

    @Test
    fun rejectsInvalidUsernameAndToken() {
        assertNull(S14InvitationPayload.decode("S14INV1|bad username|$token"))
        assertNull(S14InvitationPayload.decode("S14INV1|tech_01|short"))
        assertNull(S14InvitationPayload.decode("S14INV1|tech_01|bad/token"))
    }

    @Test
    fun rejectsOversizedPayload() {
        assertNull(S14InvitationPayload.decode("S14INV1|" + "x".repeat(300)))
    }

    @Test
    fun encoderRejectsInvalidValues() {
        assertThrows(IllegalArgumentException::class.java) {
            S14InvitationPayload.encode("bad username", token)
        }
        assertThrows(IllegalArgumentException::class.java) {
            S14InvitationPayload.encode("tech_01", "too-short")
        }
    }
}
