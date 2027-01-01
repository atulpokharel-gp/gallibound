"""Build the GalliBound explainer video from recorded footage (tools/capture-footage.py).

Usage: python tools/make-idea-video.py <footage-dir> <output.mp4>
Needs ffmpeg, Pillow and a Windows system voice (narration is synthesised locally with System.Speech).
Also writes <output>.srt and <output>.txt with the narration."""
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

footage = Path(sys.argv[1]).resolve()
target = Path(sys.argv[2]).resolve()
work = footage / "build"
work.mkdir(exist_ok=True)
W, H, FPS = 1920, 1080, 30
INK, PAPER, GOLD, MINT, MUTED = (16, 25, 31), (246, 236, 214), (255, 213, 138), (99, 229, 186), (170, 182, 188)
FONTS = Path("C:/Windows/Fonts")
font = lambda size, bold=False, italic=False: ImageFont.truetype(str(FONTS / ("segoeuib.ttf" if bold else "segoeuii.ttf" if italic else "segoeui.ttf")), size)
VOICE = "Microsoft Zira Desktop"
NEURAL_VOICE = "en-IN-PrabhatNeural"
marks = json.loads((footage / "marks.json").read_text())

PEOPLE = {
    "dinesh": ("Dinesh", "Taxi driver", "After the earthquake took the house I came down with a borrowed licence and a promise to send money by Dashain. I kept the promise.",
               "His own taxi permit, then a small spare-parts shop with a tin roof.",
               "Dinesh drives a taxi. The earthquake took his house, so he came down from Sindhupalchok with a borrowed licence. He is saving for his own permit."),
    "anita": ("Anita", "Shopkeeper", "The husband left for the Gulf; the shop stayed, so I kept the better one.",
              "A second floor: six tables and a window over the bazaar.",
              "Anita has kept her shop for twenty years and pays for two sons' dreams. Hers is a second floor with six tables."),
    "inspector-maya": ("Maya", "Police inspector", "Everyone said the old bazaar eats young officers. Eleven years on, it still has not finished chewing.",
                       "A road-safety school for children. No sirens.",
                       "Inspector Maya asked for the Asan beat eleven years ago. She wants to open a road-safety school for children."),
    "raju": ("Raju", "Pickpocket", "Sacks are heavy. Wallets are light. I made some poor choices.",
             "A proper stall, with a sign in his own name, spelled right.",
             "Raju came to Asan at twelve to carry sacks, and made some poor choices. He wants an honest stall with his own name on the sign."),
    "tara": ("Tara", "Nurse", "I send half my salary home. My brother is studying to be the doctor I could not afford to be.",
             "A night clinic for porters and drivers.",
             "Tara is a nurse who sends half her salary home. She dreams of a night clinic for the people who cannot stop working."),
    "biraj": ("Biraj", "Street tough", "I boxed for the district once. Lost the final, lost the job at the gym.",
              "A boxing gym for the street kids.",
              "Biraj boxed for the district once. Now he collects respect on a corner, and dreams of a gym for the street kids."),
    "kamala": ("Kamala", "Street vendor", "The first winter we slept under this awning. The second winter we owned the awning.",
               "A cart for each daughter, or a degree if they prefer.",
               "Kamala came north with a cart and a kerosene stove. She wants a cart, or a degree, for each of her three daughters."),
    "laxmi": ("Laxmi", "Rickshaw driver", "The stand said no women. I parked there anyway, every day, until they got bored.",
              "Five electric rickshaws, all driven by women.",
              "Laxmi took over her father's rickshaw when his knees gave out. She wants five electric ones, all driven by women."),
    "sunita": ("Sunita", "Neighbour", "My father was a sign painter. Half the old shop boards in Asan are his handwriting.",
               "To repaint every one of his faded signs.",
               "Sunita was born three lanes away. She wants to repaint every one of her father's faded shop signs."),
}


def wrap(draw, text, face, width):
    lines, line = [], ""
    for word in text.split():
        trial = (line + " " + word).strip()
        if draw.textlength(trial, font=face) <= width:
            line = trial
        else:
            lines.append(line)
            line = word
    return lines + [line] if line else lines


def paragraph(draw, xy, text, face, fill, width, gap=1.3):
    x, y = xy
    for line in wrap(draw, text, face, width):
        draw.text((x, y), line, font=face, fill=fill)
        y += int(face.size * gap)
    return y


def backdrop(still=None, dim=.72):
    """A card background: a blurred, darkened game frame if there is one, plain ink otherwise."""
    base = Image.new("RGB", (W, H), INK)
    if still and Path(still).exists():
        shot = Image.open(still).convert("RGB").resize((W, H)).filter(ImageFilter.GaussianBlur(14))
        base = Image.blend(shot, base, dim)
    return base


def title_card(path, heading, sub, tag="", still=None, foot=""):
    img = backdrop(still)
    d = ImageDraw.Draw(img)
    if tag:
        d.rounded_rectangle((140, 300, 140 + d.textlength(tag, font=font(30, True)) + 44, 356), 28, fill=MINT)
        d.text((162, 307), tag, font=font(30, True), fill=INK)
    y = paragraph(d, (140, 390), heading, font(104, True), GOLD, W - 280, 1.12)
    paragraph(d, (144, y + 30), sub, font(50), PAPER, W - 420)
    if foot:
        d.text((144, H - 130), foot, font=font(34), fill=MUTED)
    d.rectangle((140, 372, 420, 378), fill=GOLD)
    img.save(path)


def person_card(path, key, still):
    name, role, quote, dream, _ = PEOPLE[key]
    img = backdrop(still, .8)
    d = ImageDraw.Draw(img)
    shot = Image.open(still).convert("RGB")
    sw, sh = shot.size
    # The character stands just above the centre of the frame, facing the player.
    box_w, box_h = int(sw * .30), int(sh * .46)
    left, top = int(sw * .5 - box_w / 2), int(sh * .10)
    portrait = shot.crop((left, top, left + box_w, top + box_h)).resize((660, int(660 * box_h / box_w)))
    mask = Image.new("L", portrait.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, portrait.width, portrait.height), 36, fill=255)
    img.paste(portrait, (140, 250), mask)
    d.rounded_rectangle((136, 246, 140 + portrait.width + 4, 250 + portrait.height + 4), 38, outline=GOLD, width=5)
    x = 880
    d.text((x, 150), role.upper(), font=font(34, True), fill=MINT)
    d.text((x, 196), name, font=font(132, True), fill=GOLD)
    y = paragraph(d, (x, 400), "“" + quote + "”", font(46, italic=True), PAPER, W - x - 130, 1.36)
    d.rectangle((x, y + 34, x + 120, y + 38), fill=GOLD)
    d.text((x, y + 62), "THE DREAM", font=font(30, True), fill=MUTED)
    paragraph(d, (x, y + 108), dream, font(48, True), PAPER, W - x - 130)
    img.save(path)


def list_card(path, tag, heading, rows, still=None):
    img = backdrop(still, .82)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((140, 120, 140 + d.textlength(tag, font=font(30, True)) + 44, 176), 28, fill=GOLD)
    d.text((162, 127), tag, font=font(30, True), fill=INK)
    y = paragraph(d, (140, 214), heading, font(84, True), PAPER, W - 280, 1.14) + 36
    for head, body in rows:
        d.ellipse((150, y + 20, 174, y + 44), fill=MINT)
        d.text((204, y), head, font=font(50, True), fill=GOLD)
        y = paragraph(d, (204, y + 66), body, font(40), PAPER, W - 420) + 30
    img.save(path)


def caption(path, text):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    face = font(46, True)
    lines = wrap(d, text, face, W - 420)
    height = len(lines) * 62 + 44
    top = H - height - 70
    d.rounded_rectangle((150, top, W - 150, top + height), 26, fill=(16, 25, 31, 215))
    for i, line in enumerate(lines):
        d.text(((W - d.textlength(line, font=face)) / 2, top + 20 + i * 62), line, font=face, fill=PAPER)
    img.save(path)


# ---- The running order ----
still = lambda name: footage / f"still-{name}.png"
met = [k for k in PEOPLE if ("meet-" + k) in marks and still(k).exists()][:4]
segments = []  # (kind, visual, narration, clip mark or None)
add = lambda kind, visual, text, clip=None: segments.append({"kind": kind, "visual": visual, "text": text, "clip": clip})

title_card(work / "c-title.png", "GalliBound", "A street game set in Nepal and India that runs in your browser.", "OPEN SOURCE · PLAYABLE PROTOTYPE", still("door"), "github.com/atulpokharel-gp/gallibound")
add("card", work / "c-title.png", "This is GalliBound. A street game set in Nepal and India, that runs in your browser.")
if "drive" in marks:
    add("clip", "You drive streets drawn from real maps.", "You drive streets drawn from real maps. But the map is not the point.", "drive")
if "step-out" in marks:
    add("clip", "Step out of the car. Everyone here has a life.", "The people are. Step out of the car, and everyone on the street has a life.", "step-out")
for key in met:
    person_card(work / f"c-{key}.png", key, still(key))
    add("card", work / f"c-{key}.png", PEOPLE[key][4])
if met:
    add("clip", "Ask about their lives. Come back days later, and they remember you.",
        "Ask about their lives, and they tell you a little at a time. Come back three days later, and they remember you.", "meet-" + met[0])
if "fight" in marks:
    add("clip", "What you do to one person reaches their friends, and the police.",
        "Pick a fight, and it has a cost. Their friends hear about it. So do the police.", "fight")
if "tea-room" in marks:
    add("clip", "Walk into buildings. Work a shift, or buy the shop.",
        "You can walk into buildings, work a shift, or buy the tea shop. It keeps earning while you are away.", "tea-room")
if "thamel" in marks:
    place = marks["thamel"].get("name", "real places")
    add("clip", "31 districts built from open map data. This is Thamel.",
        "Thirty-one districts are built from open map data, with real places on their doors.", "thamel")
list_card(work / "c-next1.png", "IN DEVELOPMENT · THE IDEA", "A street that lives without you", [
    ("Everyone works", "Each character has a job, a wallet, rent to pay and a dream to save for."),
    ("Everyone decides", "They earn, spend, borrow, fall out and make up on their own."),
    ("Time keeps moving", "Close the browser, and their lives carry on.")], still("room"))
add("card", work / "c-next1.png", "Here is what we are building next. A street that lives without you. Every character works, earns, pays rent, and saves for a dream. Their lives carry on while you are away.")
list_card(work / "c-next2.png", "IN DEVELOPMENT · THE IDEA", "A small democracy", [
    ("They vote", "Characters choose who runs the ward, each from their own interests."),
    ("The winner changes the rules", "Market tax, policing, which road closes for the festival."),
    ("You are one voice", "Campaign, persuade a crowd, or stand yourself.")], still("fight"))
add("card", work / "c-next2.png", "They vote for who runs the ward, and the winner changes the rules everyone lives under. You are one voice among them.")
title_card(work / "c-next3.png", "No script.", "The story is whatever they did while you were gone.", "IN DEVELOPMENT · THE IDEA", still("owned"))
add("card", work / "c-next3.png", "Nothing after their starting point is written in advance. The story is whatever they did while you were gone.")
title_card(work / "c-end.png", "Tell us what to build next", "GalliBound is free and open source. Play it, break it, suggest something.", "JOIN IN", still("thamel"), "github.com/atulpokharel-gp/gallibound")
add("card", work / "c-end.png", "GalliBound is free and open source. Play it, and tell us what to build next.")

# ---- Narration ----
# A neural voice through the edge-tts package when it is installed and online (the narration text is sent to
# Microsoft's speech service); otherwise the local Windows voice.
def narrate():
    try:
        import asyncio
        import edge_tts

        async def speak():
            for i, seg in enumerate(segments):
                for attempt in range(4):  # the service drops the odd request
                    try:
                        await edge_tts.Communicate(seg["text"], NEURAL_VOICE).save(str(work / f"n{i:02d}.mp3"))
                        break
                    except Exception:
                        if attempt == 3:
                            raise
                        await asyncio.sleep(2)
        asyncio.run(speak())
        return "mp3", NEURAL_VOICE
    except Exception as err:
        print("Neural voice unavailable (" + str(err)[:80] + "); using the Windows voice.")
    lines = "\n".join(f"$s.SetOutputToWaveFile('{work / f'n{i:02d}.wav'}'); $s.Speak('{seg['text'].replace(chr(39), chr(39) * 2)}')" for i, seg in enumerate(segments))
    script = f"Add-Type -AssemblyName System.Speech\n$s = New-Object System.Speech.Synthesis.SpeechSynthesizer\n$s.SelectVoice('{VOICE}')\n$s.Rate = 0\n{lines}\n$s.Dispose()\n"
    (work / "speak.ps1").write_text(script, encoding="utf-8-sig")
    subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(work / "speak.ps1")], check=True)
    return "wav", VOICE


EXT, USED_VOICE = narrate()


def seconds(path):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True).stdout)


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *map(str, args)], check=True)


ENCODE = ["-r", FPS, "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"]
parts, cues, at = [], [], 0.0
for i, seg in enumerate(segments):
    voice = work / f"n{i:02d}.{EXT}"
    length = round(seconds(voice) + (.9 if seg["kind"] == "card" else .7), 2)
    part = work / f"p{i:02d}.mp4"
    audio = f"[1:a]adelay=250|250,apad,atrim=0:{length}[a]"
    if seg["kind"] == "card":
        ffmpeg("-loop", "1", "-t", length, "-i", seg["visual"], "-i", voice, "-filter_complex",
               f"[0:v]fade=t=in:st=0:d=0.35,fade=t=out:st={length - 0.3:.2f}:d=0.3,format=yuv420p[v];{audio}", "-map", "[v]", "-map", "[a]", *ENCODE, part)
    else:
        m = marks[seg["clip"]]
        start = max(0, m["end"] - length) if m["end"] - m["start"] > length else m["start"]
        cap = work / f"cap{i:02d}.png"
        caption(cap, seg["visual"])
        ffmpeg("-ss", start, "-t", length, "-i", footage / (m["scene"] + ".webm"), "-i", voice, "-i", cap, "-filter_complex",
               f"[0:v]fps={FPS},scale={W}:{H},tpad=stop_mode=clone:stop_duration={length}[f];[f][2:v]overlay,trim=0:{length},fade=t=in:st=0:d=0.25,format=yuv420p[v];{audio}",
               "-map", "[v]", "-map", "[a]", *ENCODE, part)
    parts.append(part)
    cues.append((at + .25, at + length - .2, seg["text"]))
    at += length
(work / "list.txt").write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
ffmpeg("-f", "concat", "-safe", "0", "-i", work / "list.txt", "-c", "copy", "-movflags", "+faststart", target)

stamp = lambda t: f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{int(t % 60):02d},{int(t % 1 * 1000):03d}"
target.with_suffix(".srt").write_text("".join(f"{n}\n{stamp(a)} --> {stamp(b)}\n{text}\n\n" for n, (a, b, text) in enumerate(cues, 1)), encoding="utf-8")
target.with_suffix(".txt").write_text("\n\n".join(text for _, _, text in cues) + "\n", encoding="utf-8")
print(f"{target} | {at:.0f} s | {len(segments)} segments | voice {USED_VOICE} | characters: {', '.join(met) or 'none'}")
