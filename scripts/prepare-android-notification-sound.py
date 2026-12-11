#!/usr/bin/env python3
"""Generate an original soft two-tone Salary Pro alert sound for Android notifications."""
from pathlib import Path
import math
import struct
import wave

SAMPLE_RATE = 44100
DURATION_SECONDS = 0.62
FILENAME = "salarypro_notification_chime.wav"

def make_samples():
    count = int(SAMPLE_RATE * DURATION_SECONDS)
    samples = []
    events = (
        (0.025, 0.255, 880.00, 1174.66),
        (0.255, 0.365, 1174.66, 1567.98),
    )
    for index in range(count):
        t = index / SAMPLE_RATE
        value = 0.0
        for start, decay, fundamental, overtone in events:
            elapsed = t - start
            if 0 <= elapsed <= decay:
                envelope = math.exp(-8.0 * elapsed / decay)
                attack = min(1.0, elapsed / 0.008)
                fundamental_wave = math.sin(2 * math.pi * fundamental * elapsed)
                overtone_wave = math.sin(2 * math.pi * overtone * elapsed) * 0.22
                value += (fundamental_wave + overtone_wave) * envelope * attack
        # Keep the original sound gentle and avoid clipping.
        value = max(-0.78, min(0.78, value * 0.34))
        samples.append(int(value * 32767))
    return samples

def generate_sound(root: Path) -> Path:
    output = Path(root) / "android" / "app" / "src" / "main" / "res" / "raw" / FILENAME
    output.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(output), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(SAMPLE_RATE)
        audio.writeframes(b"".join(struct.pack("<h", item) for item in make_samples()))
    return output

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    output = generate_sound(root)
    print(f"Generated original Android notification sound: {output}")
