package lk.s14.offlineai

import com.journeyapps.barcodescanner.CaptureActivity

/**
 * Dedicated portrait-only scanner host. The JourneyApps default CaptureActivity
 * may request landscape on some Android devices; this override keeps the scanner
 * aligned with the S14 registration screen.
 */
class S14PortraitCaptureActivity : CaptureActivity()
