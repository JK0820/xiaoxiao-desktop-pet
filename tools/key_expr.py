# -*- coding: utf-8 -*-
"""绿幕半身表情键控：dist/gen24/<char>-expr/<name>/*.png -> assets/ch_<char>/expr/<name>.png"""
import os
import glob
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from key_slice import key_green, ROOT, ASSETS

GEN = os.path.join(ROOT, 'dist', 'gen24')


def main():
    ok = 0
    for char in sorted(os.listdir(GEN)):
        if '-expr' not in char:
            continue
        base = char.replace('-expr', '')
        cdir = os.path.join(GEN, char)
        if not os.path.isdir(cdir):
            continue
        out_dir = os.path.join(ASSETS, 'ch_' + base, 'expr')
        os.makedirs(out_dir, exist_ok=True)
        for name in sorted(os.listdir(cdir)):
            adir = os.path.join(cdir, name)
            if not os.path.isdir(adir):
                continue
            pngs = sorted(glob.glob(os.path.join(adir, '*.png')))
            if not pngs:
                print('SKIP empty:', char, name)
                continue
            img = Image.open(pngs[-1])
            if img.mode != 'RGB':
                img = img.convert('RGB')
            keyed = key_green(img)
            bb = keyed.getbbox()
            if bb:
                keyed = keyed.crop(bb)
            keyed.save(os.path.join(out_dir, '%s.png' % name))
            print('OK expr %s/%s' % (base, name))
            ok += 1
    print('TOTAL expr:', ok)


if __name__ == '__main__':
    main()
