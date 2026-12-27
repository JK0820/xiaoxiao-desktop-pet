# -*- coding: utf-8 -*-
"""抽查所有 actvid webm：每个视频抽 2 帧，拼成 QA 大图（深灰底=透明区）
用法: python qa_videos.py
"""
import subprocess, glob, os, sys
from PIL import Image, ImageDraw

FF = os.path.join(os.path.dirname(__file__), "bin", "ffmpeg.exe")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THUMB_W, THUMB_H = 130, 230
COLS = 10

def grab(webm, t, out):
    subprocess.run([FF, "-y", "-ss", t, "-i", webm, "-frames:v", "1", out], capture_output=True)

def main():
    webms = sorted(glob.glob(os.path.join(ROOT, "assets", "ch_*", "actvid", "*.webm")))
    cells = []
    for w in webms:
        rel = os.path.relpath(w, ROOT)
        tag = rel.replace("assets\\ch_", "").replace("\\actvid\\", "/").replace(".webm", "")
        for t in ("0.5", "2.5"):
            tmp = os.path.join(ROOT, "tools", "keycheck", "_qa_tmp.png")
            grab(w, t, tmp)
            if os.path.exists(tmp):
                im = Image.open(tmp).convert("RGBA")
                im.thumbnail((THUMB_W, THUMB_H))
                cells.append((tag, t, im))
                os.remove(tmp)
    rows = (len(cells) + COLS - 1) // COLS
    sheet = Image.new("RGB", (COLS * THUMB_W, rows * (THUMB_H + 16)), (35, 35, 35))
    d = ImageDraw.Draw(sheet)
    for i, (tag, t, im) in enumerate(cells):
        x = (i % COLS) * THUMB_W
        y = (i // COLS) * (THUMB_H + 16)
        sheet.paste(im, (x + (THUMB_W - im.width) // 2, y), im)
        d.text((x + 2, y + THUMB_H + 1), f"{tag}@{t}", fill=(255, 255, 0))
    out = os.path.join(ROOT, "tools", "keycheck", "_qa_sheet.jpg")
    sheet.save(out, quality=88)
    print("videos:", len(webms), "cells:", len(cells), "->", out)

if __name__ == "__main__":
    sys.exit(main())
