package lk.s14.offlineai

import android.content.Context
import org.json.JSONObject

/**
 * Search-only index of brief, attributed public facts bundled with the app.
 * These facts remain separate from confidential user-imported manuals.
 */
object PublicReferenceIndex {
    fun search(context: Context, query: String, limit: Int = 10): List<SearchHit> {
        if (limit <= 0) return emptyList()
        val terms = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (terms.isEmpty()) return emptyList()

        val json = context.assets.open("public_reference_pack.json")
            .bufferedReader()
            .use { it.readText() }
        val sources = JSONObject(json).optJSONArray("sources") ?: return emptyList()
        val hits = mutableListOf<SearchHit>()

        for (sourceIndex in 0 until sources.length()) {
            val source = sources.optJSONObject(sourceIndex) ?: continue
            val title = source.optString("title", "Public reference")
            val publisher = source.optString("publisher", "Public source")
            val url = source.optString("url").takeIf { it.startsWith("https://") }
            val facts = source.optJSONArray("facts") ?: continue

            for (factIndex in 0 until facts.length()) {
                val fact = facts.optString(factIndex)
                val searchable = "$title $publisher $fact".lowercase()
                if (terms.all { searchable.contains(it) }) {
                    hits += SearchHit(
                        documentName = title,
                        pageNumber = 0,
                        extraction = "Public background • $publisher",
                        snippet = fact,
                        sourceUrl = url
                    )
                    if (hits.size >= limit) return hits
                }
            }
        }
        return hits
    }
}
