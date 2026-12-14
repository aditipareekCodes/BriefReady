"""
Compose the polished BriefReady product demo from the real Playwright recordings (no mock footage).

Inputs : qa/recordings/recording_log.json + the freelancer and client WebM videos it names.
Outputs: qa/demo/BriefReady_Product_Demo.mp4, BriefReady_Demo_Captions.srt/.vtt, chapters, thumbnail.

Playwright's video timestamps drift from wall-clock time under load, so caption/chapter times are mapped
from the log onto the video with anchors measured from the dark title cards ("Scene N") in the footage.
Usage: python qa/e2e/compose_demo.py
"""
from __future__ import annotations

import json
import subprocess
import sys
from bisect import bisect_right
from pathlib import Path

QA = Path(__file__).resolve().parents[1]
REC = QA / "recordings"
OUT = QA / "demo"
OUT.mkdir(exist_ok=True)
FONT = "C\\:/Windows/Fonts/segoeuib.ttf"

log = json.loads((REC / "recording_log.json").read_text(encoding="utf-8"))
FV, CV = Path(log["freelancerVideo"]), Path(log["clientVideo"])


def probe_dark_cards(video: Path) -> list[float]:
    """Start times (video seconds) of full-screen dark title cards."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-f", "lavfi", "-i", f"movie={video.name},fps=4,signalstats",
         "-show_entries", "frame=pts_time:frame_tags=lavfi.signalstats.YAVG", "-of", "csv=p=0"],
        cwd=video.parent, capture_output=True, text=True, check=True).stdout
    starts, prev = [], False
    for line in out.splitlines():
        t, y = (float(x) for x in line.split(",")[:2])
        dark = y < 120
        if dark and not prev:
            starts.append(t)
        prev = dark
    return starts


def duration(video: Path) -> float:
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)],
                                capture_output=True, text=True, check=True).stdout.strip())


# ---- Anchor log time -> video time using title cards (log entries flagged card=True, in order)
f_cards_log = [e["start"] for e in log["freelancer"] if e.get("card") and e.get("shown", True)]
f_cards_vid = probe_dark_cards(FV)
if len(f_cards_vid) != len(f_cards_log):
    sys.exit(f"card count mismatch: log {len(f_cards_log)} vs video {len(f_cards_vid)}")
F_ANCH = list(zip(f_cards_log, f_cards_vid))


def probe_caption_onsets(video: Path) -> list[float]:
    """Times (video seconds) where the dark caption box appears at the bottom centre."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-f", "lavfi", "-i", f"movie={video.name},fps=4,crop=360:40:780:1000,signalstats",
         "-show_entries", "frame=pts_time:frame_tags=lavfi.signalstats.YAVG", "-of", "csv=p=0"],
        cwd=video.parent, capture_output=True, text=True, check=True).stdout
    onsets, prev = [], False
    for line in out.splitlines():
        t, y = (float(x) for x in line.split(",")[:2])
        on = y < 110
        if on and not prev:
            onsets.append(t)
        prev = on
    return onsets


# Client has no cards: match each logged caption to the nearest detected caption-box onset (within 2 s)
_onsets = probe_caption_onsets(CV)
C_ANCH = [(0.0, 0.0)]
for e in log["client"]:
    near = min(_onsets, key=lambda o: abs(o - e["start"]), default=None)
    if near is not None and abs(near - e["start"]) < 2.0 and near > C_ANCH[-1][1]:
        C_ANCH.append((e["start"], near))
if len(C_ANCH) < 3:
    sys.exit(f"too few client anchors: {C_ANCH}")


def mapper(anchors):
    xs = [a for a, _ in anchors]

    def f(t: float) -> float:
        i = max(1, min(len(anchors) - 1, bisect_right(xs, t)))
        (x0, y0), (x1, y1) = anchors[i - 1], anchors[i]
        return y0 + (t - x0) * (y1 - y0) / (x1 - x0)
    return f


fmap, cmap = mapper(F_ANCH), mapper(C_ANCH)

# ---- Segments (video seconds)
A = (2.0, fmap(log["splitAfterInvitation"]) + 0.4)               # freelancer up to the invitation
B = (1.0, duration(CV))                                          # client browser
closing = f_cards_vid[-1]
C = (fmap(log["resumeFreelancer"]) - 0.3, closing + 6.3)          # freelancer after the client submitted
FADE = 0.4
segs = [("freelancer", FV, A, "Freelancer view · Arjun Mehta"), ("client", CV, B, "Client view · Priya Sharma (separate browser)"),
        ("freelancer", FV, C, "Freelancer view · Arjun Mehta")]
offsets, t = [], 0.0
for _, _, (s, e), _ in segs:
    offsets.append(t)
    t += e - s
TOTAL = t


def to_composite(who: str, v: float) -> float | None:
    for i, (w, _, (s, e), _) in enumerate(segs):
        if w == who and s <= v <= e:
            return offsets[i] + (v - s)
    return None


# ---- Captions (SRT + VTT) from the real on-screen caption texts
items = []
for who, mp in (("freelancer", fmap), ("client", cmap)):
    for e in log[who]:
        cs = to_composite(who, mp(e["start"]))
        if cs is None:
            continue
        items.append([cs, cs + (mp(e["end"]) - mp(e["start"])), e["text"], e.get("card", False)])
items.sort()
for i, it in enumerate(items):
    nxt = items[i + 1][0] if i + 1 < len(items) else TOTAL
    it[1] = min(nxt - 0.1, max(it[1] + 1.5, it[0] + 3.5))


def ts(x: float, sep: str) -> str:
    h, rem = divmod(max(0.0, x), 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{int(s):02d}{sep}{int(round((s - int(s)) * 1000)):03d}"


srt = "\n".join(f"{i}\n{ts(s, ',')} --> {ts(e, ',')}\n{txt}\n" for i, (s, e, txt, _) in enumerate(items, 1))
(OUT / "BriefReady_Demo_Captions.srt").write_text(srt, encoding="utf-8")
vtt = "WEBVTT\n\n" + "\n".join(f"{ts(s, '.')} --> {ts(e, '.')}\n{txt}\n" for s, e, txt, _ in items)
(OUT / "BriefReady_Demo_Captions.vtt").write_text(vtt, encoding="utf-8")

# ---- Chapters (MP4 metadata) from the title cards + the client segment
chapters = [(0.0, "Opening")]
for e in log["freelancer"]:
    if e.get("card") and e["text"].startswith("Scene"):
        c = to_composite("freelancer", fmap(e["start"]))
        if c is not None:
            chapters.append((c, e["text"].replace(" — ", ": ")))
chapters.append((offsets[1], "Scene 3: Client completes the questionnaire (client browser)"))
chapters.append((to_composite("freelancer", closing), "Closing"))
chapters.sort()
meta = [";FFMETADATA1", "title=BriefReady — Product Demo (BloomCart walkthrough)", "artist=BriefReady QA",
        "comment=Real application recording with fictional demo data. No voice narration; captions are burned in."]
for i, (st, name) in enumerate(chapters):
    en = chapters[i + 1][0] if i + 1 < len(chapters) else TOTAL
    meta += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={int(st * 1000)}", f"END={int(en * 1000) - 1}", f"title={name}"]
(OUT / "chapters.ffmeta").write_text("\n".join(meta) + "\n", encoding="utf-8")

# ---- Video: trim, label each segment, fade between segments, H.264 MP4
parts, inputs = [], []
for i, (who, path, (s, e), label) in enumerate(segs):
    inputs += ["-i", str(path)]
    d = e - s
    lab = label  # single-quoted below: ':' is literal inside quotes
    parts.append(
        f"[{i}:v]trim=start={s:.3f}:end={e:.3f},setpts=PTS-STARTPTS,fps=25,scale=1920:1080,"
        f"drawtext=fontfile='{FONT}':text='{lab}':fontsize=22:fontcolor=white:box=1:boxcolor=0x171b3c@0.78:boxborderw=12:x=28:y=h-62,"
        f"fade=t=in:st=0:d={FADE},fade=t=out:st={d - FADE:.3f}:d={FADE}[v{i}]")
filt = ";".join(parts) + ";" + "".join(f"[v{i}]" for i in range(len(segs))) + f"concat=n={len(segs)}:v=1:a=0[out]"
mp4 = OUT / "BriefReady_Product_Demo.mp4"
cmd = ["ffmpeg", "-v", "error", "-y", *inputs, "-i", str(OUT / "chapters.ffmeta"), "-filter_complex", filt, "-map", "[out]",
       "-map_metadata", str(len(segs)), "-map_chapters", str(len(segs)),
       "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(mp4)]
subprocess.run(cmd, check=True)

# ---- Thumbnail: real frame from the requirement analysis scene + title
scene2 = next(v for (lg, v) in F_ANCH if any(e.get("card") and e["start"] == lg and e["text"].startswith("Scene 2") for e in log["freelancer"]))
frame_t = to_composite("freelancer", scene2 + 9.0)
thumb = OUT / "BriefReady_Demo_Thumbnail.png"
mins = f"{int(TOTAL // 60)}:{int(TOTAL % 60):02d}"
mins_esc = mins.replace(":", "\\:")  # drawtext needs an escaped colon even inside quotes
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{frame_t:.2f}", "-i", str(mp4), "-frames:v", "1", "-vf",
                "gblur=sigma=14,drawbox=x=0:y=0:w=iw:h=ih:color=0x171b3c@0.72:t=fill,"
                f"drawtext=fontfile='{FONT}':text='BriefReady':fontsize=120:fontcolor=white:x=(w-text_w)/2:y=h/2-170,"
                f"drawtext=fontfile='{FONT}':text='Clarity before code':fontsize=56:fontcolor=0xc9f26b:x=(w-text_w)/2:y=h/2-10,"
                f"drawtext=fontfile='{FONT}':text='Product demo · BloomCart walkthrough · {mins_esc}':fontsize=36:fontcolor=white@0.9:x=(w-text_w)/2:y=h/2+90",
                str(thumb)], check=True)

summary = {"total_seconds": round(TOTAL, 2), "duration": mins, "segments": [{"who": w, "video": p.name, "start": round(s, 2), "end": round(e, 2)} for w, p, (s, e), _ in segs],
           "anchors_freelancer": [[round(a, 2), round(b, 2)] for a, b in F_ANCH], "anchors_client": [[round(a, 2), round(b, 2)] for a, b in C_ANCH], "captions": len(items),
           "chapters": [[round(c, 2), n] for c, n in chapters]}
(OUT / "compose_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False))
