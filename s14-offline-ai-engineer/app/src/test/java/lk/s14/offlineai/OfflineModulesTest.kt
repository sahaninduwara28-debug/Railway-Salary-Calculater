package lk.s14.offlineai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineModulesTest {

    private fun page(
        text: String,
        name: String = "synthetic-test-manual.pdf",
        number: Int = 13
    ) = IndexedPageRef(
        documentId = "12345678-1234-1234-1234-123456789abc",
        documentName = name,
        pageNumber = number,
        extraction = "PDF text",
        text = text
    )

    @Test
    fun extractsSeveralAdjacentFaultCodesFromOneManualPage() {
        val parsed = FaultCodeIndex.extract(
            listOf(
                page(
                    "Alarm code Alarm description " +
                        "703079 PAU Engine: Short Circuit at Switching Output " +
                        "703080 PAU Engine: SD T-External (Hydraulic Oil) " +
                        "703081 PAU Engine: CRC Check of Download Data Failed"
                )
            )
        )

        assertEquals(listOf("703079", "703080", "703081"), parsed.map { it.code })
        assertTrue(parsed[0].description.contains("Short Circuit"))
        assertTrue(parsed[1].description.contains("Hydraulic Oil"))
        assertEquals(13, parsed[2].pageNumber)
    }

    @Test
    fun ignoresSixDigitDocumentReferenceWithoutFaultDescription() {
        val parsed = FaultCodeIndex.extract(
            listOf(
                page("Document E532417/01E — PowerLine PAU Engine — Published September 2013")
            )
        )
        assertTrue(parsed.isEmpty())
    }

    @Test
    fun faultCodeKeepsTheSourceDocumentAndPageReference() {
        val parsed = FaultCodeIndex.extract(
            listOf(
                page(
                    "703082 PAU Engine: COProfil.xml Line Number Exceeded",
                    name = "test-fault-codes.pdf",
                    number = 4
                )
            )
        )

        assertEquals(1, parsed.size)
        assertEquals("test-fault-codes.pdf", parsed.single().documentName)
        assertEquals(4, parsed.single().pageNumber)
        assertTrue(parsed.single().description.contains("COProfil.xml"))
    }

    @Test
    fun noStartFormatterDoesNotTreatGenericEngineMentionAsDirectEvidence() {
        val report = SinhalaDiagnosisFormatter.format(
            "Engine එක start වෙන්නේ නැහැ",
            listOf(
                SearchHit(
                    documentName = "synthetic-test-manual.pdf",
                    pageNumber = 13,
                    extraction = "PDF text",
                    snippet = "PAU Engine ECU4 Fuel Injection CAN communication"
                )
            )
        )

        assertTrue(report.contains("සෘජුව ගැළපෙන සාක්ෂි හමු වුණේ නැහැ"))
        assertTrue(report.contains("විශ්වාස මට්ටම: අඩුයි"))
    }

    @Test
    fun noStartFormatterSeparatesStarterEvidenceFromContext() {
        val report = SinhalaDiagnosisFormatter.format(
            "Engine එක start වෙන්නේ නැහැ",
            listOf(
                SearchHit(
                    documentName = "synthetic-test-manual.pdf",
                    pageNumber = 5,
                    extraction = "PDF text",
                    snippet = "Starter motor starting circuit inspection description"
                ),
                SearchHit(
                    documentName = "synthetic-test-manual.pdf",
                    pageNumber = 13,
                    extraction = "PDF text",
                    snippet = "PAU Engine ECU4 Fuel Injection"
                )
            )
        )

        assertTrue(report.contains("Starter / Starting circuit"))
        assertTrue(report.contains("Keyword / Alarm text හමුවූ පසුබිම් පිටු පමණයි"))
        assertFalse(report.contains("විශ්වාස මට්ටම: අඩුයි"))
    }

    @Test
    fun searchHitRetainsEncryptedPdfDocumentReference() {
        val hit = SearchHit(
            documentId = "12345678-1234-1234-1234-123456789abc",
            documentName = "S14 Wiring Diagram.pdf",
            pageNumber = 8,
            extraction = "On-device OCR",
            snippet = "Starter circuit connector"
        )

        assertEquals("12345678-1234-1234-1234-123456789abc", hit.documentId)
        assertEquals("S14 Wiring Diagram.pdf", hit.documentName)
        assertEquals(8, hit.pageNumber)
    }

    @Test
    fun exactFaultCodeFilterRejectsUnrelatedEnginePages() {
        val hits = listOf(
            SearchHit(
                documentName = "fault-codes.pdf",
                pageNumber = 11,
                extraction = "PDF text",
                snippet = "702012 PAU Engine: Example exact code description"
            ),
            SearchHit(
                documentName = "fault-codes.pdf",
                pageNumber = 5,
                extraction = "PDF text",
                snippet = "89 ECU: ENGINE SPEED TOO LOW 92 ECU: START SPEED LOW"
            )
        )

        val filtered = FaultCodeIndex.onlyExactCodeHits(hits, setOf("702012"))
        assertEquals(1, filtered.size)
        assertEquals(11, filtered.single().pageNumber)
        assertTrue(filtered.single().snippet.contains("702012"))
    }

    @Test
    fun alarmStartSignalIsNotTreatedAsStartingProcedureProof() {
        val report = SinhalaDiagnosisFormatter.format(
            "Engine එක start වෙන්නේ නැහැ",
            listOf(
                SearchHit(
                    documentName = "synthetic-test-manual.pdf",
                    pageNumber = 11,
                    extraction = "PDF text",
                    snippet = "PAU Engine: Timeout CANopen Engine Start Signal"
                ),
                SearchHit(
                    documentName = "synthetic-test-manual.pdf",
                    pageNumber = 5,
                    extraction = "PDF text",
                    snippet = "ECU: START SPEED LOW"
                )
            )
        )

        assertTrue(report.contains("සෘජුව ගැළපෙන සාක්ෂි හමු වුණේ නැහැ"))
        assertTrue(report.contains("විශ්වාස මට්ටම: අඩුයි"))
    }

    @Test
    fun dictionarySearchIsCaseInsensitive() {
        val matches = S14Dictionary.search("starter")
        assertTrue(matches.any { it.first == "Starter Motor" })
    }
}
