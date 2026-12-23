package lk.s14.offlineai

/**
 * Builds a Sinhala, source-grounded first-pass report from local manual search hits.
 * It deliberately does not invent repair steps or claim that a physical location
 * has been confirmed when the indexed text only names a subsystem.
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

    fun format(question: String, hits: List<SearchHit>): String {
        val manualHits = hits.filter { it.pageNumber > 0 }
        if (manualHits.isEmpty()) {
            return "ඔබගේ ප්‍රශ්නයට ගැළපෙන S14 Manual පිටුවක් දැනට සොයාගත නොහැකි වුණා.\n\n" +
                "කරුණාකර Alarm/Fault code එක, දෝෂය පෙන්වන display එකේ නම, " +
                "සහ සිදුවන ලක්ෂණය කෙටියෙන් ඇතුළත් කරන්න.\n\n" +
                "Manual සාක්ෂි නොමැතිව කොටසක් මාරු කිරීමට හෝ wiring වෙනස් කිරීමට නිර්දේශ කරන්නේ නැහැ."
        }

        val evidence = manualHits.take(8)
        val corpus = evidence.joinToString(" ") { it.snippet }.lowercase()
        val noStart = isNoStartQuestion(question)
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
            out.append("ඔබ සඳහන් කළ දෝෂ ලක්ෂණයට සම්බන්ධ Manual පිටු සොයාගෙන පහතින් සකස් කර ඇත. ")
        }
        out.append("මෙය ලේඛන සෙවුම් ප්‍රතිඵල මත පදනම් වූ මූලික විශ්ලේෂණයක් පමණයි; තහවුරු කළ දෝෂ නිගමනයක් නොවේ.\n\n")

        out.append("2. අදාළ පද්ධතිය / කොටස\n")
        if (areas.isNotEmpty()) {
            out.append("සොයාගත් පිටු තුළ සඳහන් වන කොටස්: ")
                .append(areas.joinToString(", ")).append(".\n")
            out.append("මේවා Manual text එකේ සඳහන් subsystem / component නාමයි. ")
            out.append("දුම්රියේ නිශ්චිත භෞතික පිහිටීමක් ලෙස තවම තහවුරු කර නැහැ.\n\n")
        } else {
            out.append("හමු වූ text එකෙන් නිශ්චිත පද්ධතියක් හෝ component එකක් හඳුනාගැනීමට ප්‍රමාණවත් සාක්ෂි නැහැ.\n\n")
        }

        out.append("3. Manual එකෙන් හමු වූ සාක්ෂි\n")
        evidence.take(5).forEach { hit ->
            out.append("• ").append(hit.documentName)
                .append(" — පිටුව ").append(hit.pageNumber)
                .append(" (").append(hit.extraction).append(")\n")
                .append(hit.snippet).append("\n\n")
        }

        out.append("4. පරීක්ෂා කළ යුතු ස්ථානය\n")
        if (areas.isNotEmpty()) {
            out.append("මුලින්ම ඉහත සඳහන් component / control section එකට අදාළ Manual පිටු සහ S14 Wiring Diagram එකේ එම reference එක එකිනෙක සසඳන්න. ")
        } else {
            out.append("සොයාගත් text එකෙන් පරීක්ෂා කළ යුතු නිශ්චිත ස්ථානයක් තහවුරු වී නැහැ. ")
        }
        out.append("මෙම search excerpt වලින් පමණක් connector, relay, fuse හෝ physical mounting position එකක් නිශ්චිතව කියන්න බැහැ.\n\n")

        out.append("5. අලුත්වැඩියා / කොටස මාරු කිරීම\n")
        out.append("මෙම ප්‍රතිඵලවල සම්පූර්ණ fault-finding procedure එකක් තහවුරු වී නැහැ. ")
        out.append("ඒ නිසා කිසිදු කොටසක් අනුමානයෙන් මාරු කරන්න එපා. අදාළ Alarm/Fault code එක සහ Wiring Diagram reference එක තහවුරු කළ පසු පමණක් අනුමත maintenance procedure එක අනුගමනය කරන්න.\n\n")

        out.append("6. ඊළඟට අවශ්‍ය තොරතුරු\n")
        out.append("• ECU / PAU display එකේ පෙන්වන සම්පූර්ණ Alarm code එක.\n")
        if (noStart) {
            out.append("• Starter එක engine එක කරකවනවාද, නැත්නම් කිසිදු crank එකක් නැද්ද?\n")
            out.append("• දෝෂය cold start එකේද, engine එක උණුසුම් වූ පසුවද ඇතිවන්නේ?\n")
        } else {
            out.append("• දෝෂය ඇතිවන අවස්ථාව සහ display message එක.\n")
        }
        out.append("මේ තොරතුරු ලැබුණාම අදාළ Manual පිටු තවත් සීමා කරලා සොයාගන්න පුළුවන්.\n\n")

        out.append("ආරක්ෂාව: Engine control, traction, braking, electrical සහ safety-interlock පද්ධතිවල live testing / bypass කිරීම නොකරන්න. ")
        out.append("අදාළ Sri Lanka Railways/OEM අනුමත isolation, LOTO සහ පරීක්ෂණ ක්‍රමවේද අනුගමනය කළ යුතුයි.\n\n")
        out.append("සටහන: මෙය තවම local manual search මත පදනම් වූ Sinhala report එකක්. සම්පූර්ණ offline language model එකෙන් ස්වයංක්‍රීය diagnosis සහ repair explanation ලබාදෙන runtime එක තවම එකතු කර අවසන් නැහැ.")

        return out.toString()
    }

    private fun isNoStartQuestion(question: String): Boolean {
        val q = question.lowercase()
        return listOf(
            "start", "starting", "starter", "crank", "no start",
            "පණගන්", "පණ ගන්", "ගැන්වෙ", "ඇරඹ", "ස්ටාර්ට්", "ස්ටාට්"
        ).any { q.contains(it) }
    }
}
