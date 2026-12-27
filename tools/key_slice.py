# -*- coding: utf-8 -*-
"""绿幕键控 + 2x6 网格切帧流水线
用法: python tools/key_slice.py
读取 dist/gen12grid/<char>/<action>/*.png（2 行 x 6 列 = 12 帧），
输出 assets/ch_<char>/act/<action>_<i>.png (i=0..11)
"""
import os
import glob
import numpy as np
import cv2
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.join(ROOT, 'dist', 'gen12grid')
ASSETS = os.path.join(ROOT, 'assets')
ROWS, COLS = 2, 6


def key_green(img):
    """RGB PIL -> RGBA PIL，去掉绿幕、去溢色、清理碎屑"""
    arr = np.asarray(img.convert('RGB')).astype(np.int16)
    R, G, B = arr[..., 0], arr[..., 1], arr[..., 2]
    green = (G > 80) & (G > R + 30) & (G > B + 30)

    fg = (~green).astype(np.uint8)
    kernel = np.ones((3, 3), np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, kernel, iterations=2)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, kernel, iterations=2)

    # 连通域过滤：去掉小碎屑（含水印文字）
    n, labels, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    min_area = 400
    alpha = np.zeros(fg.shape, np.uint8)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= min_area:
            alpha[labels == i] = 255

    # 边缘轻羽化
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0)

    # 去绿溢色
    rgb = arr.astype(np.float32)
    g, rb = rgb[..., 1], (rgb[..., 0] + rgb[..., 2]) / 2.0
    spill = (g > rb + 10) & (alpha > 0)
    rgb[..., 1] = np.where(spill, np.minimum(g, rb + 8.0), g)

    rgba = np.dstack([rgb.astype(np.uint8), alpha])
    rgba[..., :3] = np.where(rgba[..., 3:4] == 0, 0, rgba[..., :3])
    return Image.fromarray(rgba, 'RGBA')


def segment_row(row_img):
    """按 alpha 竖直投影找人物段（绿缝分割），滤掉小碎屑/气泡"""
    a = np.asarray(row_img)[..., 3] > 40
    proj = a.sum(axis=0)
    segs = []
    inb = False
    start = 0
    for x, v in enumerate(proj):
        if v > 2 and not inb:
            start = x
            inb = True
        elif v <= 2 and inb:
            segs.append((start, x))
            inb = False
    if inb:
        segs.append((start, len(proj)))
    segs = [s for s in segs if s[1] - s[0] > 16]
    if not segs:
        return []
    # 面积过滤：去掉气泡/碎屑（小于最大段 8% 的丢弃）
    areas = []
    for x0, x1 in segs:
        sub = a[:, x0:x1]
        areas.append(int(sub.sum()))
    amax = max(areas)
    return [s for s, ar in zip(segs, areas) if ar >= amax * 0.08]


def slice_grid(rgba, rows=ROWS, cols=COLS):
    """不依赖等分格子：上下两行各自按绿缝切出人物段"""
    w, h = rgba.size
    a = np.asarray(rgba)[..., 3] > 40
    rowsum = a.sum(axis=1)
    mid = h // 2
    top = mid
    while top > 0 and rowsum[top - 1] <= 2:
        top -= 1
    bot = mid
    while bot < h - 1 and rowsum[bot + 1] <= 2:
        bot += 1
    row1 = rgba.crop((0, 0, w, top))
    row2 = rgba.crop((0, min(bot + 1, h - 1), w, h))
    frames = []
    for rowimg in (row1, row2):
        for (x0, x1) in segment_row(rowimg):
            frames.append(rowimg.crop((x0, 0, x1, rowimg.size[1])))
    return frames


def trim_to_common_canvas(frames, pad=8):
    """各帧裁到内容 bbox，再居中贴到统一画布，消除抖动"""
    boxes = []
    for f in frames:
        bb = f.getbbox()
        boxes.append(bb if bb else (0, 0, f.size[0], f.size[1]))
    maxw = max(b[2] - b[0] for b in boxes) + pad * 2
    maxh = max(b[3] - b[1] for b in boxes) + pad * 2
    out = []
    for f, bb in zip(frames, boxes):
        crop = f.crop(bb)
        canvas = Image.new('RGBA', (maxw, maxh), (0, 0, 0, 0))
        canvas.paste(crop, ((maxw - crop.size[0]) // 2, (maxh - crop.size[1]) // 2))
        out.append(canvas)
    return out


def resample12(frames):
    """把 8~16 帧的干净序列重采样为正好 12 帧（最近邻，无鬼影）"""
    n = len(frames)
    if n == 12:
        return frames
    if n < 8 or n > 16:
        return None
    idx = [int(round(j * (n - 1) / 11.0)) for j in range(12)]
    return [frames[i] for i in idx]


def process(strip_path, out_dir, action):
    img = Image.open(strip_path)
    if img.mode != 'RGB':
        img = img.convert('RGB')
    keyed = key_green(img)
    raw = slice_grid(keyed)
    frames = resample12(raw)
    if frames is None:
        return -len(raw)  # 负数 = 帧数不可救，需重生成
    frames = trim_to_common_canvas(frames)
    os.makedirs(out_dir, exist_ok=True)
    for i, fr in enumerate(frames):
        fr.save(os.path.join(out_dir, '%s_%d.png' % (action, i)))
    return len(frames)


def main():
    total = 0
    for char in sorted(os.listdir(GEN)):
        cdir = os.path.join(GEN, char)
        if not os.path.isdir(cdir):
            continue
        out_dir = os.path.join(ASSETS, 'ch_' + char, 'act')
        for action in sorted(os.listdir(cdir)):
            adir = os.path.join(cdir, action)
            if not os.path.isdir(adir):
                continue
            strips = glob.glob(os.path.join(adir, '*.png'))
            if not strips:
                print('SKIP (empty):', char, action)
                continue
            strips.sort(key=os.path.getmtime)
            n = process(strips[-1], out_dir, action)
            if n < 0:
                print('NEED-REGEN %s/%s -> got %d frames' % (char, action, -n))
            else:
                print('OK %s/%s -> %d frames' % (char, action, n))
                total += n
    print('TOTAL frames:', total)


if __name__ == '__main__':
    main()
