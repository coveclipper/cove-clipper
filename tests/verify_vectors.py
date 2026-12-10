#!/usr/bin/env python3
"""Runs each CPU test vector through real ffmpeg (needs ffmpeg on PATH; GPU cases are skipped).
Usage: python3 tests/verify_vectors.py"""
import json, subprocess, sys, tempfile, os
here = os.path.dirname(os.path.abspath(__file__))
doc = json.load(open(os.path.join(here, "vectors", "ffmpeg-args.json")))
tmp = tempfile.mkdtemp()
src = os.path.join(tmp, "src.mkv")
subprocess.run(["ffmpeg","-hide_banner","-v","error","-y","-f","lavfi","-i","testsrc2=duration=140:size=1280x720:rate=5",
  "-f","lavfi","-i","sine=duration=140","-c:v","libx264","-preset","ultrafast","-g","10","-c:a","aac","-shortest",src],check=True)
bad = 0
for c in doc["cases"]:
    enc = c["encoders"]["hevcGpu"]
    if enc:
        print("SKIP", c["name"]); continue
    a = [x.replace("/in/a.mkv", src) for x in c["expected"]]
    out = os.path.join(tmp, "o_" + c["name"] + (".mkv" if c["options"]["mode"]=="lossless" else ".mp4"))
    a[-1] = out
    r = subprocess.run(["ffmpeg"] + a, capture_output=True, text=True, timeout=600)
    d = subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",out],capture_output=True,text=True).stdout.strip() if r.returncode==0 else "-"
    lossless = c["options"]["mode"] == "lossless"
    # Lossless snaps the start back to a keyframe (2 s apart here), so it may run up to ~2.5 s long, never short.
    ok = r.returncode == 0 and (64.5 <= float(d) <= 67.5 if lossless else abs(float(d) - 64.75) < 1.5)
    bad += not ok
    print("OK  " if ok else "FAIL", c["name"], d, "" if ok else r.stderr[-300:])
sys.exit(1 if bad else 0)
