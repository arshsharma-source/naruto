#!/usr/bin/env python3
import argparse
import ast
import asyncio
import re
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import edge_tts


VOICE = "en-GB-RyanNeural"
RATE = "-25%"
PITCH = "-20Hz"
SAMPLE_VOICES = (
    "en-GB-RyanNeural",
    "en-US-GuyNeural",
    "en-US-ChristopherNeural",
    "en-US-EricNeural",
    "en-US-AndrewNeural",
)
ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "story_voice"


def story_lines():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    section = html.split("const STORY_CHAPTERS = [", 1)[1].split("\n    ];", 1)[0]
    blocks = re.findall(r"\bnumber:\s*(\d+)\b.*?\blines:\s*\[(.*?)\]\s*}", section, re.S)
    chapters = []
    for number, body in blocks:
        literals = re.findall(r"'(?:\\.|[^'\\])*'", body)
        chapters.append((int(number), [ast.literal_eval(value) for value in literals]))
    if [number for number, _ in chapters] != list(range(1, 8)) or sum(len(lines) for _, lines in chapters) != 33:
        raise ValueError("Expected seven chapters and exactly 33 subtitle lines in STORY_CHAPTERS")
    return chapters


def convert(source, destination, file_format, encoding):
    subprocess.run(["afconvert", "-f", file_format, "-d", encoding, str(source), str(destination)], check=True)


async def make_line(text, voice, destination, workspace, last_line=False):
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    chunks = []
    for index, sentence in enumerate(sentences):
        mp3 = workspace / f"{destination.stem}-{index}.mp3"
        wav = workspace / f"{destination.stem}-{index}.wav"
        await edge_tts.Communicate(sentence, voice=voice, rate=RATE, pitch=PITCH).save(str(mp3))
        convert(mp3, wav, "WAVE", "LEI16")
        with wave.open(str(wav), "rb") as audio:
            chunks.append((audio.getparams(), audio.readframes(audio.getnframes())))
    params = chunks[0][0]
    if any((item.nchannels, item.sampwidth, item.framerate) != (params.nchannels, params.sampwidth, params.framerate)
           for item, _ in chunks):
        raise ValueError(f"Inconsistent audio format for {destination.name}")
    combined = workspace / f"{destination.stem}-combined.wav"
    with wave.open(str(combined), "wb") as audio:
        audio.setnchannels(params.nchannels)
        audio.setsampwidth(params.sampwidth)
        audio.setframerate(params.framerate)
        for index, (_, frames) in enumerate(chunks):
            if index or (last_line and len(chunks) == 1):
                seconds = 1.0 if last_line and index == len(chunks) - 1 else 0.5
                audio.writeframes(b"\0" * round(seconds * params.framerate) * params.nchannels * params.sampwidth)
            audio.writeframes(frames)
    with wave.open(str(combined), "rb") as audio:
        duration = audio.getnframes() / audio.getframerate()
    convert(combined, destination, "m4af", "aac")
    return duration


async def generate(voice):
    chapters = story_lines()
    OUTPUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".voice-staging-", dir=OUTPUT) as temporary:
        staging = Path(temporary)
        samples = staging / "test"
        samples.mkdir()
        for sample_voice in SAMPLE_VOICES:
            path = samples / f"{sample_voice}.m4a"
            duration = await make_line(chapters[0][1][0], sample_voice, path, staging)
            print(f"test/{path.name}: {duration:.2f}s, {path.stat().st_size} bytes", flush=True)

        entries = []
        for number, lines in chapters:
            for index, line in enumerate(lines, 1):
                path = staging / f"ch{number}_line{index}.m4a"
                duration = await make_line(line, voice, path, staging, index == len(lines))
                entries.append((path, duration))
                print(f"{path.name}: {duration:.2f}s, {path.stat().st_size} bytes", flush=True)

        manifest = staging / "durations.txt"
        manifest.write_text(f"Voice: {voice}; rate: {RATE}; pitch: {PITCH}\n" + "".join(
            f"{path.name}: {duration:.2f}s, {path.stat().st_size} bytes\n" for path, duration in entries), encoding="utf-8")
        destination_test = OUTPUT / "test"
        destination_test.mkdir(exist_ok=True)
        destinations = [(path, OUTPUT / path.name) for path, _ in entries]
        destinations += [(path, destination_test / path.name) for path in samples.iterdir()]
        destinations.append((manifest, OUTPUT / manifest.name))
        backup = staging / "backup"
        backup.mkdir()
        originals = {}
        try:
            for index, (source, destination) in enumerate(destinations):
                if destination.exists():
                    saved = backup / str(index)
                    shutil.copy2(destination, saved)
                    originals[destination] = saved
                else:
                    originals[destination] = None
                source.replace(destination)
        except Exception:
            for destination, saved in originals.items():
                if saved is None:
                    destination.unlink(missing_ok=True)
                else:
                    shutil.copy2(saved, destination)
            raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate the Itachi story narration with Edge voices.")
    parser.add_argument("--voice", default=VOICE, help="Edge voice for the chapter recordings")
    arguments = parser.parse_args()
    asyncio.run(generate(arguments.voice))