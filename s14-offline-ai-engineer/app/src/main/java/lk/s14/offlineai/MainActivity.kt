package lk.s14.offlineai

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(28, 36, 28, 28)
        }
        val title = TextView(this).apply {
            text = "S14 AI Maintenance Engineer"
            textSize = 24f
            gravity = Gravity.CENTER
        }
        val status = TextView(this).apply {
            text = "OFFLINE MODE • Prototype 0.1.0\n\nAI runtime is not connected yet.\nNo S14 manuals have been imported."
            textSize = 16f
            gravity = Gravity.CENTER
            setPadding(0, 28, 0, 28)
        }
        val importButton = Button(this).apply {
            text = "Import local AI model (coming next)"
            isEnabled = false
        }
        val privacy = TextView(this).apply {
            text = "Privacy: this prototype requests no Internet permission.\nDo not use for operational maintenance decisions."
            textSize = 13f
            gravity = Gravity.CENTER
        }
        root.addView(title)
        root.addView(status)
        root.addView(importButton)
        root.addView(privacy)
        setContentView(root)
    }
}
