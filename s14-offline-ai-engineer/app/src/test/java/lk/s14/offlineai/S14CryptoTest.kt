package lk.s14.offlineai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

class S14CryptoTest {
    @Test
    fun p1363AndDerSignaturesRoundTripAndVerify() {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp256r1"))
        val pair = generator.generateKeyPair()
        val message = "S14 request proof test".toByteArray(Charsets.UTF_8)

        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(pair.private)
        signer.update(message)
        val der = signer.sign()

        val p1363 = S14Crypto.derToP1363(der)
        assertEquals(64, p1363.size)

        val convertedDer = S14Crypto.p1363ToDer(p1363)
        val verifier = Signature.getInstance("SHA256withECDSA")
        verifier.initVerify(pair.public)
        verifier.update(message)
        assertTrue(verifier.verify(convertedDer))

        val altered = message.copyOf().also { it[0] = (it[0].toInt() xor 1).toByte() }
        val invalidVerifier = Signature.getInstance("SHA256withECDSA")
        invalidVerifier.initVerify(pair.public)
        invalidVerifier.update(altered)
        assertFalse(invalidVerifier.verify(convertedDer))
    }

    @Test
    fun rejectsMalformedP1363Signature() {
        val failure = runCatching { S14Crypto.p1363ToDer(ByteArray(63)) }
        assertTrue(failure.isFailure)
    }
}
