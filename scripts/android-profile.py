#!/usr/bin/env python3
"""Compare a release candidate with v0.8.4 on the same Android emulator."""
import json
import os
import re
import statistics
import subprocess
import time
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

PACKAGE = "ru.azs.simulator"
OUT = Path("artifacts/android-profile")
OUT.mkdir(parents=True, exist_ok=True)
BASELINE = Path("/tmp/AZS-Simulator-v0.8.4.apk")
CANDIDATE = Path("android/app/build/outputs/apk/release/app-release.apk")


def adb(*args: str, capture: bool = True) -> bytes:
    result = subprocess.run(["adb", *args], check=True, capture_output=capture)
    return result.stdout if capture else b""


def screenshot(path: Path) -> Image.Image:
    path.write_bytes(adb("exec-out", "screencap", "-p"))
    return Image.open(path).convert("RGB")


def difference(a: Image.Image, b: Image.Image) -> float:
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3


def menu_latency(before: Image.Image, label: str) -> float:
    started = time.monotonic()
    adb("shell", "input", "tap", "1230", "70")
    for _ in range(12):
        after = screenshot(OUT / f"{label}-menu-probe.png")
        if difference(before, after) > 15:
            elapsed = time.monotonic() - started
            after.save(OUT / f"{label}-menu.png")
            return elapsed
        time.sleep(0.25)
    raise AssertionError(f"{label}: menu did not appear after a touch")


def frame_times_ms(raw: str) -> list[float]:
    times = []
    inside = False
    intended_index = completed_index = None
    for line in raw.splitlines():
        if line.strip() == "---PROFILEDATA---":
            inside = not inside
            continue
        if inside and line.startswith("Flags,"):
            fields = line.rstrip(",").split(",")
            intended_index = fields.index("IntendedVsync")
            completed_index = fields.index("FrameCompleted")
            continue
        if not inside or not line.startswith("0,"):
            continue
        fields = line.split(",")
        if intended_index is None or completed_index is None or len(fields) <= completed_index:
            continue
        try:
            intended, completed = int(fields[intended_index]), int(fields[completed_index])
        except ValueError:
            continue
        if completed > intended > 0:
            times.append((completed - intended) / 1_000_000)
    return times


def profile(label: str, apk: Path, tutorial: bool) -> dict:
    adb("uninstall", PACKAGE)
    adb("install", str(apk))
    adb("shell", "pm", "clear", PACKAGE)
    adb("shell", "am", "start", "-n", f"{PACKAGE}/.MainActivity")
    time.sleep(12)
    first = screenshot(OUT / f"{label}-first.png")
    if tutorial:
        overlay_bounds = (648, 420, 1264, 703)
        for attempt in range(5):
            # The compact 0.9.1 tutorial places Skip on the bottom action row.
            adb("shell", "input", "tap", "975", "655")
            time.sleep(2)
            next_screen = screenshot(OUT / f"{label}-after-skip.png")
            if difference(first.crop(overlay_bounds), next_screen.crop(overlay_bounds)) > 15:
                break
            # Android's first-run immersive-mode hint can consume a touch even
            # when the screenshot already shows the game beneath it.
            if attempt == 0:
                adb("shell", "input", "keyevent", "KEYCODE_ENTER")
        else:
            raise AssertionError("tutorial skip button did not respond after five touches")
    adb("shell", "dumpsys", "gfxinfo", PACKAGE, "reset")
    started = time.monotonic()
    time.sleep(30)
    duration = time.monotonic() - started
    frames = adb("shell", "dumpsys", "gfxinfo", PACKAGE, "framestats").decode("utf-8", "replace")
    memory = adb("shell", "dumpsys", "meminfo", PACKAGE).decode("utf-8", "replace")
    (OUT / f"{label}-gfxinfo.txt").write_text(frames)
    (OUT / f"{label}-meminfo.txt").write_text(memory)
    times = frame_times_ms(frames)
    total = re.search(r"Total frames rendered:\s*(\d+)", frames)
    janky = re.search(r"Janky frames:\s*(\d+)", frames)
    pss = re.search(r"TOTAL PSS:\s*(\d+)", memory)
    before_menu = screenshot(OUT / f"{label}-scene.png")
    latency = menu_latency(before_menu, label)
    adb("shell", "input", "keyevent", "KEYCODE_HOME")
    time.sleep(2)
    adb("shell", "monkey", "-p", PACKAGE, "1")
    time.sleep(3)
    pid = adb("shell", "pidof", PACKAGE).decode().strip()
    assert pid, f"{label}: app did not return from background"
    screenshot(OUT / f"{label}-resumed.png")
    return {
        "label": label,
        "emulator": "API 35, x86_64, 1280x720 at 240 dpi",
        "sample_seconds": round(duration, 2),
        "frames_rendered": int(total.group(1)) if total else None,
        "approx_fps": round(int(total.group(1)) / duration, 1) if total else None,
        "janky_frames": int(janky.group(1)) if janky else None,
        "frame_samples": len(times),
        "median_frame_ms": round(statistics.median(times), 2) if times else None,
        "p95_frame_ms": round(sorted(times)[int(.95 * (len(times) - 1))], 2) if times else None,
        "total_pss_kb": int(pss.group(1)) if pss else None,
        "menu_response_seconds_upper_bound": round(latency, 2),
        "returned_from_background": True,
    }


def main() -> None:
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise SystemExit("This destructive profile may run only on the dedicated GitHub Actions emulator.")
    adb("wait-for-device")
    adb("shell", "wm", "size", "1280x720")
    adb("shell", "wm", "density", "240")
    adb("shell", "settings", "put", "system", "accelerometer_rotation", "0")
    if not BASELINE.exists():
        url = "https://github.com/maxpnz/AZS-Simulator/releases/download/v0.8.4/AZS-Simulator-v0.8.4.apk"
        with urllib.request.urlopen(url, timeout=60) as response:
            BASELINE.write_bytes(response.read())
    assert CANDIDATE.stat().st_size > 1_000_000
    try:
        baseline = profile("v0.8.4", BASELINE, tutorial=False)
        version = json.loads(Path("package.json").read_text())["version"]
        candidate = profile(f"v{version}", CANDIDATE, tutorial=True)
        (OUT / "comparison.json").write_text(json.dumps({"candidate": candidate, "baseline": baseline}, ensure_ascii=False, indent=2))
        print(json.dumps({"candidate": candidate, "baseline": baseline}, ensure_ascii=False))
    finally:
        adb("shell", "wm", "size", "reset")
        adb("shell", "wm", "density", "reset")


if __name__ == "__main__":
    main()
