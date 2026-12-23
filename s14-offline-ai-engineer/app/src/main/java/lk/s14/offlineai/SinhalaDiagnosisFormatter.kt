package lk.s14.offlineai

/**
 * Builds a Sinhala, source-grounded first-pass report from local manual search hits.
 * Broad keyword matches are never presented as direct fault evidence.
 */
object SinhalaDiagnosisFormatter {

    private data class Area(
        val label: String,
        val terms: List<String>
    )

    private val documentedAreas = listOf(
        Area("PAU Engine පද්ධතිය", listOf("pau engine")),
        Area("ECU4 පාලන ඒකකය", listOf("ecu4")),
        Area("Engine / MTU", listOf("engine", "mtu")),
        Area("Fuel / Fuel Injection", listOf("fuel", "injection")),
        Area("Starter / Starting circuit", listOf("starter", "starting", "crank")),
        Area("Battery / Charging", listOf("battery", "charging", "alternator")),
        Area("Lubrication / Oil", listOf("lubrication", "oil pressure")),
        Area("Cooling system", listOf("coolant", "cooling", "temperature")),
        Area("CAN communication", listOf("can bus", "can-bus", "canopen"))
    )

    // A page must actually mention one of these terms before it can be called
    // direct evidence for an engine that will not start.
    // A bare occurrence of "start" (for example START SPEED LOW or
    // Engine Start Signal) is only a keyword/context match, not proof that
    // a starting procedure or starter component is documented.
    private val startingEvidence = Regex(
        """\b(?:starter(?:\s+motor)?|starting\s+(?:circuit|system|procedure|sequence)|no\s+start|start(?:ing)?\s+failure|cranking\s+(?:failure|speed))\b""",
        RegexOption.IGNORE_CASE
    )

    fun format(question: String, hits: List<SearchHit>): String {
        val manualHits = hits.filter { it.pageNumber > 0 }
        if (manualHits.isEmpty()) {
            return "ඔබගේ ප්‍රශ්නයට ගැළපෙන S14 Manual පිටුවක් දැනට සොයාගත නොහැකි වුණා.\n\n" +
                "කරුණාකර Alarm/Fault code එක, දෝෂය පෙන්වන display එකේ නම, " +
                "සහ සිදුවන ලක්ෂණය කෙටියෙන් ඇතුළත් කරන්න.\n\n" +
                "Manual සාක්ෂි නොමැතිව කොටසක් මාරු කිරීමට හෝ wiring වෙනස් කිරීමට නිර්දේශ කරන්නේ නැහැ."
        }

        val noStart = isNoStartQuestion(question)
        val evidence = manualHits.take(8)
        val directEvidence = if (noStart) {
            evidence.filter { startingEvidence.containsMatchIn(it.snippet) }
        } else {
            evidence
        }
        val contextEvidence = if (noStart) {
            evidence.filterNot { startingEvidence.containsMatchIn(it.snippet) }
        } else {
            emptyList()
        }

        // For a no-start question, subsystem labels may only come from pages that
        // directly mention starting, the starter, or cranking. "Engine" alone is not enough.
        val areaSource = if (noStart) directEvidence else evidence
        val corpus = areaSource.joinToString(" ") { it.snippet }.lowercase()
        val areas = documentedAreas
            .filter { area -> area.terms.any { corpus.contains(it) } }
            .map { it.label }
            .distinct()
            .take(5)

        val out = StringBuilder()
        out.append("ප්‍රශ්නය: ").append(question.trim()).append("\n\n")

        out.append("1. මූලික තේරුම්ගැනීම\n")
        if (noStart) {
            out.append("ඔබ සඳහන් කරන්නේ Engine එක start නොවීම / පණ නොගැන්වීමේ ලක්ෂණයයි. ")
        } else {
            out.append("ඔබ සඳහන් කළ දෝෂ ලක්ෂණයට සම්බන්ධ Manual පිටු සොයාගෙන පහතින් වෙන් කර ඇත. ")
        }
        out.append("මෙය Manual සෙවුම් ප්‍රතිඵල මත පදනම් වූ මූලික වාර්තාවක් පමණයි; තහවුරු කළ දෝෂ නිගමනයක් නොවේ.\n\n")

        out.append("2. Manual සාක්ෂි ගැළපීම\n")
        if (noStart && directEvidence.isEmpty()) {
            out.append("සෘජුව ගැළපෙන සාක්ෂි හමු වුණේ නැහැ. සොයාගත් පිටු කිහිපයක Engine / PAU Engine / ECU4 වැනි සාමාන්‍ය සඳහන් කිරීම් තිබුණත්, ")
            out.append("Engine start නොවීම, Starter motor, Starting circuit හෝ Cranking ගැන සෘජු විස්තරයක් මෙම සෙවුම් කොටස්වල නැහැ. ")
            out.append("ඒ නිසා එම පිටු දෝෂයට හේතුවක් තහවුරු කරන සාක්ෂි ලෙස භාවිතා කරන්නේ නැහැ.\n\n")
        } else {
            out.append("Starter / Starting circuit / Cranking procedure වැනි පැහැදිලි වචන ඇති පිටු ").append(directEvidence.size)
                .append("ක් හමු වුණා. මෙය තවමත් දෝෂයේ හේතුව හෝ repair procedure එක තහවුරු කිරීමක් නොවේ.\n\n")
        }

        out.append("3. අදාළ පද්ධතිය / කොටස\n")
        if (areas.isNotEmpty()) {
            out.append("අදාළ excerpt තුළ නම සඳහන් පද්ධති/කොටස්: ")
                .append(areas.joinToString(", ")).append(".\n")
            out.append("මෙම නම් Manual text එකෙන් හමු වූ පද්ධති/කොටස් පමණයි; ")
            out.append("දුම්රියේ නිශ්චිත භෞතික පිහිටීමක් හෝ දෝෂයට හේතුවක් ලෙස තහවුරු කර නැහැ.\n\n")
        } else {
            out.append("පරීක්ෂණ ක්‍රමයක් හෝ Starting circuit එකක් තහවුරු කරන Manual සාක්ෂි නොමැති නිසා, ")
            out.append("අදාළ subsystem එකක් හෝ component එකක් දැනට තහවුරු කළ නොහැක.\n\n")
        }

        out.append("4. Manual එකෙන් හමු වූ පිටු\n")
        if (directEvidence.isNotEmpty()) {
            out.append("සෘජු සාක්ෂි:\n")
            directEvidence.take(4).forEach { appendHit(out, it) }
        }
        if (contextEvidence.isNotEmpty()) {
            out.append("Keyword / Alarm text හමුවූ පසුබිම් පිටු පමණයි — මේවා repair procedure එකක් හෝ දෝෂයේ හේතුව තහවුරු නොකරයි:\n")
            contextEvidence.take(3).forEach { appendHit(out, it) }
        }

        out.append("5. පරීක්ෂා කළ යුතු ස්ථානය\n")
        if (noStart && directEvidence.isEmpty()) {
            out.append("මෙම සෙවුමෙන් Starter motor, starter relay, fuse, wiring හෝ connector එකක් නිශ්චිතව හඳුනාගෙන නැහැ. ")
            out.append("ඒවායේ ස්ථාන හෝ පරීක්ෂණ අනුපිළිවෙළ අනුමාන කිරීම සුදුසු නැහැ. ")
        } else {
            out.append("අදාළ සෘජු Manual පිටුව සහ අනුමත S14 Wiring Diagram එක එකිනෙක සසඳා පමණක් ස්ථානය තහවුරු කරන්න. ")
        }
        out.append("මෙම search excerpt වලින් පමණක් physical mounting position එකක් කියන්න බැහැ.\n\n")

        out.append("6. අලුත්වැඩියා / කොටස මාරු කිරීම\n")
        out.append("මෙම ප්‍රතිඵලවලින් සම්පූර්ණ fault-finding procedure එකක් තහවුරු වී නැහැ. ")
        out.append("ඒ නිසා කිසිදු කොටසක් අනුමානයෙන් මාරු කරන්න එපා. අදාළ Alarm/Fault code එක සහ අනුමත maintenance procedure එක තහවුරු කළ පසු පමණක් වැඩ කරන්න.\n\n")

        out.append("7. ඊළඟට අවශ්‍ය තොරතුරු\n")
        out.append("• PAU / ECU display එකේ පෙන්වන සම්පූර්ණ Alarm code එක සහ message එක.\n")
        if (noStart) {
            out.append("• Start command දුන් විට Starter engine එක කරකවනවාද (crank), නැත්නම් කිසිදු crank එකක් නැද්ද?\n")
            out.append("• Engine එක crank වන නමුත් පණ නොගැන්වෙන්නේද, නැත්නම් start වී වහාම නවතින්නේද?\n")
            out.append("• ගැටලුව ඇතිවන්නේ එක් power car එකකද, නැත්නම් දෙකේමද?\n")
        } else {
            out.append("• දෝෂය ඇතිවන අවස්ථාව සහ display message එක.\n")
        }
        out.append("මේ තොරතුරු ලැබුණාම අදාළ Manual පිටු තවත් නිවැරදිව සීමා කර සොයාගත හැකියි.\n\n")

        out.append("විශ්වාස මට්ටම: ")
        out.append(if (noStart && directEvidence.isEmpty()) "අඩුයි — සෘජු සාක්ෂි හමු වී නැහැ.\n\n"
            else "මූලිකයි — Manual පිටු සමඟ තවදුරටත් තහවුරු කළ යුතුයි.\n\n")
        out.append("ආරක්ෂාව: Engine control, traction, braking, electrical සහ safety-interlock පද්ධතිවල live testing / bypass කිරීම නොකරන්න. ")
        out.append("අදාළ Sri Lanka Railways/OEM අනුමත isolation, LOTO සහ පරීක්ෂණ ක්‍රමවේද අනුගමනය කළ යුතුයි.\n\n")
        out.append("සටහන: මෙය තවම local manual search මත පදනම් වූ report එකක්. සම්පූර්ණ offline language model එකෙන් ස්වයංක්‍රීය diagnosis සහ repair explanation ලබාදීම වෙනම පරීක්ෂා කළ යුතුයි.")

        return out.toString()
    }

    private fun appendHit(out: StringBuilder, hit: SearchHit) {
        out.append("• ").append(hit.documentName)
            .append(" — පිටුව ").append(hit.pageNumber)
            .append(" (").append(hit.extraction).append(")\n")
            .append(hit.snippet.take(220)).append("\n\n")
    }

    private fun isNoStartQuestion(question: String): Boolean {
        val q = question.lowercase()
        return listOf(
            "start", "starting", "starter", "crank", "no start",
            "පණගන්", "පණ ගන්", "ගැන්වෙ", "ඇරඹ", "ස්ටාර්ට්", "ස්ටාට්"
        ).any { q.contains(it) }
    }
}
