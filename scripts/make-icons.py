#!/usr/bin/env python3
"""Рисует иконку NIGHTFALL и все размеры для Android (нужен Pillow). Результат лежит в репозитории."""
import os
import random
from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 1728  # холст адаптивной иконки (108dp × 16)
ROOT = os.path.join(os.path.dirname(__file__), '..', 'resources')


def glow(size, center, radius, color, blur):
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    x, y = center
    ImageDraw.Draw(layer).ellipse([x - radius, y - radius, x + radius, y + radius], fill=color)
    return layer.filter(ImageFilter.GaussianBlur(blur))


def background():
    sky = Image.new('RGBA', (S, S))
    draw = ImageDraw.Draw(sky)
    top, bottom = (7, 10, 24), (44, 52, 84)
    for y in range(S):
        t = y / S
        draw.line([(0, y), (S, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)) + (255,))
    rnd = random.Random(7)
    for _ in range(90):
        x, y, r = rnd.randrange(S), rnd.randrange(int(S * 0.55)), rnd.choice([2, 3, 4])
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(220, 228, 255, rnd.randrange(80, 210)))
    moon = (S * 0.6, S * 0.37)
    sky.alpha_composite(glow(sky.size, moon, 300, (150, 170, 235, 110), 110))
    disc = Image.new('RGBA', sky.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(disc)
    d.ellipse([moon[0] - 235, moon[1] - 235, moon[0] + 235, moon[1] + 235], fill=(232, 235, 245, 255))
    for dx, dy, r in [(-70, -60, 48), (75, 20, 34), (-20, 90, 26), (60, -100, 20)]:
        d.ellipse([moon[0] + dx - r, moon[1] + dy - r, moon[0] + dx + r, moon[1] + dy + r], fill=(204, 209, 226, 255))
    sky.alpha_composite(disc.filter(ImageFilter.GaussianBlur(2)))
    return sky


def pine(draw, x, base, height, width, color):
    draw.rectangle([x - width * 0.05, base - height * 0.15, x + width * 0.05, base], fill=color)
    for i in range(5):
        top = base - height + i * height * 0.15
        half = width * (0.16 + i * 0.085)
        draw.polygon([(x, top), (x - half, top + height * 0.29), (x + half, top + height * 0.29)], fill=color)


def foreground():
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    ground = int(S * 0.70)
    # Дальний лес и земля.
    for i, x in enumerate(range(-60, S + 120, 150)):
        pine(draw, x, ground + 40, 420 + (i * 97) % 170, 280, (16, 22, 40, 255))
    draw.rectangle([0, ground - 25, S, S], fill=(5, 7, 13, 255))
    for x, h in [(250, 820), (430, 610), (1330, 660), (1500, 860)]:
        pine(draw, x, ground + 70, h, 430, (6, 9, 17, 255))
    # Дом с одним горящим окном — в безопасной зоне (центральные 66%).
    cx, base, w, h = int(S * 0.47), ground + 60, 540, 300
    dark = (3, 4, 9, 255)
    draw.rectangle([cx - w // 2, base - h, cx + w // 2, base], fill=dark)
    draw.polygon([(cx - w // 2 - 50, base - h), (cx, base - h - 210), (cx + w // 2 + 50, base - h)], fill=dark)
    draw.rectangle([cx + 120, base - h - 210, cx + 185, base - h - 60], fill=dark)
    window = [cx - 150, base - 220, cx - 30, base - 90]
    layer.alpha_composite(glow(layer.size, (cx - 90, base - 155), 130, (255, 170, 60, 150), 60))
    draw = ImageDraw.Draw(layer)
    draw.rectangle(window, fill=(255, 190, 90, 255))
    draw.line([(cx - 90, window[1]), (cx - 90, window[3])], fill=dark, width=14)
    draw.line([(window[0], base - 155), (window[2], base - 155)], fill=dark, width=14)
    # Красные глаза в темноте.
    for ex in (1215, 1290):
        layer.alpha_composite(glow(layer.size, (ex, ground - 70), 40, (255, 30, 20, 190), 22))
        ImageDraw.Draw(layer).ellipse([ex - 17, ground - 80, ex + 17, ground - 60], fill=(255, 62, 44, 255))
    return layer


def save(image, path, size):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    image.resize((size, size), Image.LANCZOS).save(path, optimize=True)


def main():
    bg, fg = background(), foreground()
    full = Image.alpha_composite(bg, fg)
    # Обычная иконка — видимая часть адаптивной (72 из 108dp).
    edge = S // 6
    legacy = full.crop((edge, edge, S - edge, S - edge))

    def masked(radius):
        mask = Image.new('L', legacy.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, legacy.width - 1, legacy.height - 1], radius, fill=255)
        out = legacy.copy()
        out.putalpha(ImageChops.multiply(out.getchannel('A'), mask))
        return out

    square, circle = masked(int(legacy.width * 0.2)), masked(legacy.width // 2)
    res = os.path.join(ROOT, 'android', 'res')
    for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
        folder = os.path.join(res, f'mipmap-{density}')
        save(square, os.path.join(folder, 'ic_launcher.png'), int(48 * scale))
        save(circle, os.path.join(folder, 'ic_launcher_round.png'), int(48 * scale))
        save(fg, os.path.join(folder, 'ic_launcher_foreground.png'), int(108 * scale))
        save(bg, os.path.join(folder, 'ic_launcher_background.png'), int(108 * scale))
    xml = ('<?xml version="1.0" encoding="utf-8"?>\n'
           '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
           '    <background android:drawable="@mipmap/ic_launcher_background"/>\n'
           '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
           '</adaptive-icon>\n')
    os.makedirs(os.path.join(res, 'mipmap-anydpi-v26'), exist_ok=True)
    for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
        with open(os.path.join(res, 'mipmap-anydpi-v26', name), 'w') as file:
            file.write(xml)
    save(square, os.path.join(ROOT, 'icon-1024.png'), 1024)
    Image.new('RGB', (32, 32), (5, 7, 10)).save(os.path.join(ROOT, 'android', 'splash.png'))


if __name__ == '__main__':
    main()
