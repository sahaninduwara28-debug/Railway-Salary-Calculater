package lk.s14.offlineai

import kotlin.random.Random

data class ChecklistItemStatus(
    val itemId: String,
    val label: String,
    val status: String
)

data class DailyChecklistRecord(
    val id: String,
    val date: String,
    val powerCar: String,
    val technician: String,
    val items: List<ChecklistItemStatus>,
    val notes: String,
    val createdAt: Long
)

data class ShiftHandoverRecord(
    val id: String,
    val date: String,
    val powerCar: String,
    val fromShift: String,
    val toShift: String,
    val handedBy: String,
    val receivedBy: String,
    val completedWork: String,
    val pendingWork: String,
    val activeFaults: String,
    val safetyNotes: String,
    val createdAt: Long
)

data class SparePartRecord(
    val id: String,
    val partNumber: String,
    val name: String,
    val system: String,
    val powerCar: String,
    val stockQuantity: Int,
    val faultCode: String,
    val documentId: String,
    val documentName: String,
    val pageNumber: Int,
    val notes: String,
    val updatedAt: Long
)

data class PhotoEvidenceRecord(
    val id: String,
    val date: String,
    val powerCar: String,
    val faultCode: String,
    val description: String,
    val fileName: String,
    val mimeType: String,
    val sizeBytes: Long,
    val sha256: String,
    val createdBy: String,
    val createdAt: Long
)

data class TrainingAttempt(
    val id: String,
    val date: String,
    val username: String,
    val questionCode: String,
    val selectedCode: String,
    val correct: Boolean,
    val documentName: String,
    val pageNumber: Int,
    val createdAt: Long
)

data class TrainingQuestion(
    val questionCode: String,
    val description: String,
    val options: List<String>,
    val documentName: String,
    val pageNumber: Int
)

object WorkspaceDefaults {
    // These are administrative record prompts, not an OEM/S14 technical inspection procedure.
    val checklistItems = listOf(
        "authorized_checklist" to "අනුමත S14 inspection checklist එක භාවිතා කළා",
        "car_identity" to "Power Car / equipment identification සටහන් කළා",
        "alarms" to "Display alarms සහ fault messages සටහන් කළා",
        "visible_condition" to "දෘශ්‍යමය defects / leaks / damage නිරීක්ෂණ සටහන් කළා",
        "isolation_status" to "අනුමත isolation / safety status එක තහවුරු කළා",
        "records" to "කළ වැඩ සහ ඉතිරි වැඩ සටහන් කළා"
    )

    val checklistStatuses = listOf(
        "තවම පරීක්ෂා කර නැහැ",
        "OK",
        "දෝෂයක් හමු වුණා",
        "අදාළ නොවේ"
    )
}

object ManualQrPayload {
    private const val PREFIX = "S14MANUAL"
    private const val VERSION = "1"

    fun encode(documentId: String, pageNumber: Int): String {
        require(documentId.matches(Regex("[A-Fa-f0-9-]{20,40}"))) { "Invalid Manual ID." }
        require(pageNumber in 1..10000) { "Invalid PDF page." }
        return "$PREFIX|$VERSION|$documentId|$pageNumber"
    }

    fun parse(payload: String): Pair<String, Int>? {
        val parts = payload.trim().split('|')
        if (parts.size != 4 || parts[0] != PREFIX || parts[1] != VERSION) return null
        val documentId = parts[2]
        if (!documentId.matches(Regex("[A-Fa-f0-9-]{20,40}"))) return null
        val page = parts[3].toIntOrNull() ?: return null
        if (page !in 1..10000) return null
        return documentId to page
    }
}

object TrainingQuestionFactory {
    fun create(records: List<FaultCodeRecord>, seed: Long? = null): TrainingQuestion? {
        val unique = records
            .filter { it.code.matches(Regex("\\d{6}")) && it.description.isNotBlank() && it.pageNumber > 0 }
            .distinctBy { it.code }
        if (unique.size < 4) return null

        val random = seed?.let { Random(it.toInt()) } ?: Random.Default
        val answer = unique[random.nextInt(unique.size)]
        val distractors = unique
            .filterNot { it.code == answer.code }
            .shuffled(random)
            .take(3)
        val options = (distractors.map { it.code } + answer.code).shuffled(random)
        return TrainingQuestion(
            questionCode = answer.code,
            description = answer.description,
            options = options,
            documentName = answer.documentName,
            pageNumber = answer.pageNumber
        )
    }
}

data class SupervisorApprovalRecord(
    val id: String,
    val recordType: String,
    val recordId: String,
    val description: String,
    val submittedBy: String,
    val submittedAt: Long,
    val status: String,
    val reviewedBy: String,
    val reviewedAt: Long,
    val reviewNotes: String
)

object ApprovalWorkflow {
    const val PENDING = "PENDING"
    const val APPROVED = "APPROVED"
    const val RETURNED = "RETURNED"

    fun canReview(
        status: String,
        submittedBy: String,
        reviewer: String,
        isSupervisor: Boolean
    ): Boolean =
        isSupervisor && status == PENDING &&
            submittedBy.isNotBlank() && reviewer.isNotBlank() &&
            !submittedBy.equals(reviewer, ignoreCase = true)
}
