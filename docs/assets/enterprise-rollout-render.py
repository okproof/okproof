"""Render an observed enterprise rollout capture; never runs or simulates the CLI.

Input: actual transcript.json from examples/enterprise-rollout; observed native
runner/gate exit statuses, criterion verdicts and exact command/output strings.
The only editorial content is scenario headings and explanatory captions.
Use the verified capture from the executable example, not invented values.
Run: python docs/assets/enterprise-rollout-render.py examples/enterprise-rollout/published-transcript.json
Requires Pillow, FFmpeg (libx264), and Open Sans / DejaVu Sans Mono fonts.
"""
from __future__ import annotations
import json
import math
from pathlib import Path
import subprocess
import sys
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1920, 1080, 24
OUT = Path(__file__).resolve().parent
INK = "#0A1419"
PANEL = "#122227"
TERMINAL = "#0D1B20"
BORDER = "#294047"
GRID = "#17292E"
WHITE = "#EBF5F1"
MUTED = "#A5BBB7"
GREEN = "#9BE3AF"
AMBER = "#F3C77A"
RED = "#F8A09B"
FONT = "/usr/share/fonts/truetype/open-sans/OpenSans-Regular.ttf"
BOLD = "/usr/share/fonts/truetype/open-sans/OpenSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
_font_cache = {}


def font(size, face=FONT):
    key = (size, face)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(face, size)
    return _font_cache[key]


def text(draw, xy, value, size=28, color=WHITE, face=FONT, anchor=None):
    draw.text(xy, value, fill=color, font=font(size, face), anchor=anchor)


def fit(draw, value, max_width, size, face=FONT, minimum=20):
    while size > minimum and draw.textlength(value, font=font(size, face)) > max_width:
        size -= 1
    if draw.textlength(value, font=font(size, face)) > max_width:
        raise ValueError(f"Cannot fit capture line at readable size: {value!r}")
    return size


def wrap(draw, value, width, size, face=FONT):
    # Preserve every word; wrap an intentionally literal excerpt at spaces.
    result = []
    for original in value.splitlines():
        line = ""
        for word in original.split(" "):
            test = line + " " + word if line else word
            if line and draw.textlength(test, font=font(size, face)) > width:
                result.append(line)
                line = word
            else:
                line = test
        if line:
            result.append(line)
    return result


def line_block(draw, lines, xy, width, height, size=28, face=MONO, color=WHITE, leading=1.42):
    for candidate in range(size, 23, -1):
        wrapped = [line for s in lines for line in wrap(draw, s, width, candidate, face)]
        step = round(candidate * leading)
        if len(wrapped) * step <= height:
            if all(draw.textlength(s, font=font(candidate, face)) <= width for s in wrapped):
                for i, row in enumerate(wrapped):
                    text(draw, (xy[0], xy[1]+i*step), row, candidate, color, face)
                return
    raise ValueError("Capture excerpt is too long for legible terminal rendering; select a shorter literal excerpt.")


def canvas():
    im = Image.new("RGB", (W,H), INK)
    d = ImageDraw.Draw(im)
    for x in range(0, W, 72):
        d.line((x, 0, x, H), fill=GRID)
    for y in range(0, H, 72):
        d.line((0, y, W, y), fill=GRID)
    # Opaque editorial page eliminates grid intersections behind long text.
    d.rounded_rectangle((42, 42, W-42, H-42), radius=36, fill=INK, outline=BORDER, width=2)
    return im, d


def chip(draw, xy, label, color=WHITE, size=28):
    x, y = xy
    width = math.ceil(draw.textlength(label, font=font(size,BOLD))) + 42
    draw.rounded_rectangle((x,y,x+width,y+size+28), radius=16, fill=PANEL, outline=color, width=2)
    text(draw, (x+21,y+13), label,size,color,BOLD)
    return width


def header(d, version):
    text(d,(84,72),"okproof",40,WHITE,BOLD)
    d.line((275,82,275,117),fill=BORDER,width=2)
    text(d,(300,87),"FIELD GUIDE  /  ENTERPRISE ROLLOUT",25,MUTED,BOLD)
    text(d,(W-85,86),version,26,MUTED,MONO,anchor="ra")


def footer(d, source, active=None):
    text(d,(84,H-97),"REAL LOCAL EXECUTION  /  NEUTRAL SERVICE FIXTURE",22,MUTED,BOLD)
    if active is not None:
        for i in range(4):
            x = W-390+i*75
            d.rounded_rectangle((x,H-87,x+53,H-80),radius=4,fill=GREEN if i==active else BORDER)
    else:
        text(d,(W-85,H-97),source,21,MUTED,MONO,anchor="ra")


def read_capture(path):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    scenarios = raw["scenarios"][:4]
    if raw["version"] != "0.6.2" or [s["name"] for s in scenarios] != ["missing","complete","regression","strict"]:
        raise ValueError("Expected exact published 0.6.2 capture.")
    if [(s["runnerExit"], s["gateExit"]) for s in scenarios] != [(0,1),(0,0),(1,1),(0,1)]:
        raise ValueError("Expected observed runner/gate status progression not present.")
    if [sum(c["verdict"]=="met" for c in s["criteria"]) for s in scenarios] != [5,6,5,0]:
        raise ValueError("Observed criteria counts differ from the showcase contract.")
    titles = ["Green runner. Missing requirement.","Corrected checks. Evidence present.","Regression restored. Gate blocked.","Strict assertions. Evidence withheld."]
    notes = [
        "The emergency-kill check was omitted. All executed tests passed.",
        "The missing check was restored. All six criteria met in compatibility mode.",
        "The emergency-kill latch was deliberately removed in an isolated copy.",
        "Native JUnit leaves assertion counts unknown. Strict mode stays blocked.",
    ]
    items=[]
    for i,s in enumerate(scenarios):
        observed=[line for line in s["gateOutput"].splitlines() if line.startswith("#701")]
        if not observed or not s["runnerCommand"] or not s["gateCommand"]:
            raise ValueError("Missing verbatim gate output or command")
        if i==3:
            observed=observed[:1]
        full=observed[0]
        # The poster is explicitly marked excerpt; use the exact opening
        # substring rather than inventing a shorter console message.
        short=full.split(": Emergency kill",1)[0]
        if i==3:
            short=full.split(": assertion counts",1)[0]
            observed=[short+":"]
        runner=s["runnerCounts"]
        met=sum(c["verdict"]=="met" for c in s["criteria"])
        items.append({"runner_exit":s["runnerExit"],"gate_exit":s["gateExit"],"label":titles[i],
          "note":notes[i],"runner_counts":f'{runner["pass"]}/{runner["tests"]} passed',
          "criteria_counts":f'{met}/{len(s["criteria"])} met',
          "command_lines":[s["runnerCommand"],s["gateCommand"]],
          "gate_lines":observed,"poster_lines":[short]})
    return {"tool_version":"npm okproof@"+raw["version"],"capture_source":"COMPATIBILITY MODE  /  STRICT CONTROL: EXIT 1",
            "scenarios":items}


def poster(data):
    im,d = canvas()
    header(d,data["tool_version"])
    text(d,(84,164),"A green build is not complete evidence.",57,WHITE,BOLD)
    text(d,(88,249),"Three observed runs compare native test and acceptance-gate outcomes.",29,MUTED)
    cards = [
        ("01", "MISSING EVIDENCE", AMBER),
        ("02", "CORRECTED CHECKS", GREEN),
        ("03", "DELIBERATE REGRESSION", RED),
    ]
    for idx,(number,label,accent) in enumerate(cards):
        x=84+idx*592
        s=data["scenarios"][idx]
        d.rounded_rectangle((x,338,x+568,906),radius=24,fill=PANEL,outline=BORDER,width=2)
        text(d,(x+28,370),number,24,accent,MONO_BOLD)
        text(d,(x+28,419),label,fit(d,label,510,27,BOLD),WHITE,BOLD)
        d.line((x+28,485,x+540,485),fill=BORDER,width=2)
        text(d,(x+28,518),"RUNNER EXIT",23,MUTED,BOLD)
        text(d,(x+28,550),str(s["runner_exit"]),62,WHITE,MONO_BOLD)
        text(d,(x+280,518),"GATE EXIT",23,MUTED,BOLD)
        text(d,(x+280,550),str(s["gate_exit"]),62,accent,MONO_BOLD)
        text(d,(x+28,628),s["runner_counts"],22,MUTED,MONO)
        text(d,(x+280,628),s["criteria_counts"],22,MUTED,MONO)
        d.rounded_rectangle((x+26,680,x+542,851),radius=15,fill=TERMINAL)
        text(d,(x+44,700),"GATE OUTPUT · EXCERPT",18,MUTED,BOLD)
        line_block(d,s["poster_lines"],(x+44,741),478,99,size=27,face=MONO,color=WHITE)
        text(d,(x+28,869),"BLOCKED" if s["gate_exit"] else "PASS",24,accent,BOLD)
    footer(d,data["capture_source"])
    return im


def scene(data,index,age):
    s=data["scenarios"][index]
    im,d=canvas()
    header(d,data["tool_version"])
    accent=(AMBER,GREEN,RED,AMBER)[index]
    for i, label in enumerate(("Missing evidence","Corrected checks","Regression","Strict control")):
        x=84+i*438
        d.rounded_rectangle((x,160,x+414,223),radius=18,fill=PANEL,outline=accent if i==index else BORDER,width=2)
        text(d,(x+22,179),f"0{i+1}  {label}",24,accent if i==index else MUTED,BOLD)
    title=s["label"]
    text(d,(84,263),title,fit(d,title,1750,54,BOLD),WHITE,BOLD)
    text(d,(86,342),s["note"],fit(d,s["note"],1705,29),MUTED)
    # Commands and observed gate output separated from editorial titles.
    d.rounded_rectangle((84,414,1298,914),radius=24,fill=TERMINAL,outline=BORDER,width=2)
    d.line((84,474,1298,474),fill=BORDER,width=2)
    text(d,(117,434),"COMMANDS EXECUTED · EXCERPT",23,MUTED,BOLD)
    line_block(d,s["command_lines"],(117,507),1140,171,size=26,color=WHITE)
    d.line((117,690,1265,690),fill=BORDER,width=1)
    text(d,(117,711),"OBSERVED GATE OUTPUT · EXCERPT",23,MUTED,BOLD)
    # Reveal the real text block after the command through a soft timing beat.
    if age >= .65:
        line_block(d,s["gate_lines"],(117,761),1140,142,size=28,color=WHITE)
    d.rounded_rectangle((1330,414,1836,914),radius=24,fill=PANEL,outline=BORDER,width=2)
    text(d,(1368,457),"NATIVE RUNNER",26,MUTED,BOLD)
    text(d,(1368,514),f"exit {s['runner_exit']}",58,WHITE,MONO_BOLD)
    text(d,(1368,588),s["runner_counts"],25,MUTED,MONO)
    d.line((1368,623,1798,623),fill=BORDER,width=2)
    text(d,(1368,653),"ACCEPTANCE GATE",26,MUTED,BOLD)
    if age >= 1.15:
        text(d,(1368,710),f"exit {s['gate_exit']}",58,accent,MONO_BOLD)
        text(d,(1368,782),s["criteria_counts"],25,MUTED,MONO)
        chip(d,(1368,826),"BLOCKED" if s["gate_exit"] else "PASS",accent,25)
    else:
        # A neutral progress marker, never a synthetic verdict.
        text(d,(1368,721),"…",50,MUTED,MONO_BOLD)
    # One quiet progress indicator makes state progression legible without flashes.
    f=min(1, max(0, age/6.0))
    d.rounded_rectangle((84,936,1836,943),radius=4,fill=BORDER)
    if age>0:
        d.rounded_rectangle((84,936,84+max(6,int(1752*f)),943),radius=4,fill=accent)
    footer(d,data["capture_source"],index)
    return im


def render(data):
    still = poster(data)
    still.resize((1600,900), Image.Resampling.LANCZOS).save(OUT/"enterprise-rollout-poster.png", optimize=True)
    target=OUT/"enterprise-rollout-demo.mp4"
    command=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pixel_format","rgb24",
             "-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","-","-an","-c:v","libx264",
             "-preset","fast","-crf","24","-pix_fmt","yuv420p","-movflags","+faststart",str(target)]
    proc=subprocess.Popen(command,stdin=subprocess.PIPE)
    try:
        for _ in range(FPS*3):
            proc.stdin.write(still.tobytes())
        for index in range(4):
            # Render all transitions at full resolution. Static parts reused;
            # the progress indicator is redrawn on a bounded cadence.
            for frame in range(FPS*6):
                if frame % 3 == 0:
                    image=scene(data,index,frame/FPS)
                    block=image.tobytes()
                proc.stdin.write(block)
        for _ in range(FPS*3):
            proc.stdin.write(still.tobytes())
    finally:
        proc.stdin.close()
    if proc.wait():
        raise RuntimeError("FFmpeg did not produce the video")
    print(target)


if __name__ == "__main__":
    if len(sys.argv)!=2:
        raise SystemExit(__doc__)
    render(read_capture(sys.argv[1]))
