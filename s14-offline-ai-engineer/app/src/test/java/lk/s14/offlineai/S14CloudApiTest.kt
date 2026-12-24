package lk.s14.offlineai

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class S14CloudApiTest {
    @Test
    fun keepsAnAccessTokenThatIsValidBeyondTheRefreshWindow() {
        assertFalse(needsAccessTokenRefresh(1_000L + 120L, 1_000L))
    }

    @Test
    fun refreshesAnAccessTokenBeforeItExpires() {
        assertTrue(needsAccessTokenRefresh(1_000L + 45L, 1_000L))
    }

    @Test
    fun refreshesAnAlreadyExpiredAccessToken() {
        assertTrue(needsAccessTokenRefresh(999L, 1_000L))
    }

    @Test
    fun refreshesLegacyTokensWithoutAnExpiryTimestamp() {
        assertTrue(needsAccessTokenRefresh(0L, 1_000L))
    }

    @Test
    fun refreshesAtTheLeewayBoundary() {
        assertTrue(needsAccessTokenRefresh(1_060L, 1_000L, 60L))
        assertFalse(needsAccessTokenRefresh(1_061L, 1_000L, 60L))
    }
}
