package lk.s14.offlineai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WorkspaceModelsTest {
    private val documentId = "12345678-1234-1234-1234-123456789abc"

    @Test
    fun manualQrRoundTripsDocumentAndPage() {
        val payload = ManualQrPayload.encode(documentId, 17)
        val parsed = ManualQrPayload.parse(payload)
        assertNotNull(parsed)
        assertEquals(documentId to 17, parsed)
    }

    @Test
    fun manualQrRejectsWrongPrefixVersionAndPathLikeIds() {
        assertNull(ManualQrPayload.parse("OTHER|1|$documentId|17"))
        assertNull(ManualQrPayload.parse("S14MANUAL|9|$documentId|17"))
        assertNull(ManualQrPayload.parse("S14MANUAL|1|../../private|17"))
        assertNull(ManualQrPayload.parse("S14MANUAL|1|$documentId|0"))
        assertNull(ManualQrPayload.parse("S14MANUAL|1|$documentId|999999"))
    }

    @Test
    fun manualQrRejectsInvalidInputWhenEncoding() {
        val badId = runCatching { ManualQrPayload.encode("../bad", 1) }
        val badPage = runCatching { ManualQrPayload.encode(documentId, -1) }
        assertTrue(badId.isFailure)
        assertTrue(badPage.isFailure)
    }

    @Test
    fun trainingQuestionUsesOnlyRealImportedFaultCodes() {
        val records = listOf(
            fault("701001", "PAU Engine: First documented fault"),
            fault("701002", "PAU Engine: Second documented fault"),
            fault("701003", "PAU Engine: Third documented fault"),
            fault("701004", "PAU Engine: Fourth documented fault")
        )
        val question = TrainingQuestionFactory.create(records, seed = 42L)
        assertNotNull(question)
        assertEquals(4, question!!.options.size)
        assertTrue(question.options.contains(question.questionCode))
        assertTrue(question.options.all { code -> records.any { it.code == code } })
        assertEquals(4, question.options.distinct().size)
    }

    @Test
    fun trainingQuestionNeedsAtLeastFourUniqueFaultCodes() {
        val records = listOf(
            fault("701001", "PAU Engine: First documented fault"),
            fault("701002", "PAU Engine: Second documented fault"),
            fault("701002", "PAU Engine: Duplicate code")
        )
        assertNull(TrainingQuestionFactory.create(records, seed = 1L))
    }

    @Test
    fun approvalRequiresSupervisorAndDifferentReviewer() {
        assertTrue(
            ApprovalWorkflow.canReview(
                ApprovalWorkflow.PENDING,
                "Technician-A",
                "Supervisor-B",
                isSupervisor = true
            )
        )
        assertFalse(
            ApprovalWorkflow.canReview(
                ApprovalWorkflow.PENDING,
                "Technician-A",
                "Technician-B",
                isSupervisor = false
            )
        )
        assertFalse(
            ApprovalWorkflow.canReview(
                ApprovalWorkflow.PENDING,
                "Supervisor-A",
                "Supervisor-A",
                isSupervisor = true
            )
        )
        assertFalse(
            ApprovalWorkflow.canReview(
                ApprovalWorkflow.APPROVED,
                "Technician-A",
                "Supervisor-B",
                isSupervisor = true
            )
        )
    }

    @Test
    fun onlyPendingApprovalsCanBeReviewed() {
        assertTrue(
            ApprovalWorkflow.canReview(
                ApprovalWorkflow.PENDING,
                "Tech",
                "Supervisor",
                true
            )
        )
        assertFalse(
            ApprovalWorkflow.canReview(
                ApprovalWorkflow.RETURNED,
                "Tech",
                "Supervisor",
                true
            )
        )
    }

    @Test
    fun checklistStatusesAreExplicitAndDoNotDefaultToPass() {
        assertTrue(WorkspaceDefaults.checklistStatuses.contains("තවම පරීක්ෂා කර නැහැ"))
        assertFalse(WorkspaceDefaults.checklistStatuses.first() == "OK")
        assertTrue(WorkspaceDefaults.checklistItems.isNotEmpty())
    }

    private fun fault(code: String, description: String) = FaultCodeRecord(
        code = code,
        description = description,
        documentName = "S14-test-faults.pdf",
        pageNumber = 3,
        extraction = "PDF text",
        documentId = documentId
    )
}
