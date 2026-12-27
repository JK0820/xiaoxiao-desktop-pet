# -*- coding: utf-8 -*-
"""绿幕视频 -> 带 alpha 的 webm（VP9）
用法: python key_video.py <in.mp4> <out.webm> [max_h]
键控: chromakey 绿色 + despill 去溢色, 缩放到 max_h 高度
"""
import subprocess, sys, os

FF = os.path.join(os.path.dirname(__file__), "bin", "ffmpeg.exe")

def key_video(inp, outp, max_h=900):
    vf = (
        "crop=iw:ih-120:0:120,"  # 裁掉左上角「AI生成」水印
        "chromakey=0x00FF00:0.14:0.10,"
        "despill=green:0.08,"
        f"scale=-2:'min({max_h},ih)'"
    )
    cmd = [
        FF, "-y", "-i", inp,
        "-vf", vf,
        "-an",
        "-c:v", "libvpx-vp9",
        "-crf", "16", "-b:v", "0",
        "-pix_fmt", "yuva420p",
        "-auto-alt-ref", "0",
        "-deadline", "good", "-cpu-used", "2",
        outp,
    ]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-2000:])
        sys.exit(1)
    print("OK", outp, os.path.getsize(outp)//1024, "KB")

if __name__ == "__main__":
    key_video(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 900)
