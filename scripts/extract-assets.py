#!/usr/bin/env python3
"""
Extracts authentic artwork from za_bortom_2_rulebook.pdf (2nd Russian edition, Magellan)
and composes crisp WebP cards, tokens, boat graphics, and memo scans for packages/client/public/assets/.
"""
import os
import sys
import math
import pymupdf
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF_PATH = os.path.join(ROOT, "packages", "client", "public", "za_bortom_2_rulebook.pdf")
if not os.path.exists(PDF_PATH):
    PDF_PATH = os.path.join(os.path.dirname(ROOT), "za_bortom_2_rulebook.pdf")

OUT = os.path.join(ROOT, "packages", "client", "public", "assets")
FONTS_DIR = os.path.join(ROOT, "packages", "client", "public", "fonts")

for sub in ["characters", "portraits", "friends", "enemies", "provisions", "backs", "tokens", "boat", "navigation", "memo"]:
    os.makedirs(os.path.join(OUT, sub), exist_ok=True)

FONT_TITLE = os.path.join(FONTS_DIR, "AlegreyaSC-Black.ttf")
FONT_BOLD = os.path.join(FONTS_DIR, "AlegreyaSC-Bold.ttf")
FONT_BODY = os.path.join(FONTS_DIR, "Alegreya.ttf")

doc = pymupdf.open(PDF_PATH)


def font(path, size):
    return ImageFont.truetype(path, size)


def save_webp(im: Image.Image, rel_path: str, quality: int = 90):
    full = os.path.join(OUT, rel_path)
    im.save(full, "WEBP", quality=quality, method=6)
    print(f"  wrote {rel_path} ({im.size[0]}x{im.size[1]})")


def render_pdf_rect(page_idx: int, rect, target_w: int = 320, target_h: int | None = None) -> Image.Image:
    page = doc[page_idx]
    r = pymupdf.Rect(rect)
    scale = max(6.0, (target_w * 1.4) / max(1.0, r.width))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=r, alpha=False)
    im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    if target_h:
        im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    else:
        ratio = target_w / im.width
        im = im.resize((target_w, int(round(im.height * ratio))), Image.Resampling.LANCZOS)
    return im


def extract_xref(xref: int) -> Image.Image:
    pix = pymupdf.Pixmap(doc, xref)
    if pix.n - pix.alpha >= 4:
        pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
    mode = "RGBA" if pix.alpha else "RGB"
    return Image.frombytes(mode, [pix.width, pix.height], pix.samples)


def round_corners(im: Image.Image, radius: int = 18) -> Image.Image:
    im = im.convert("RGBA")
    mask = Image.new("L", im.size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), radius=radius, fill=255)
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def wrap_text(draw: ImageDraw.ImageDraw, text: str, fnt: ImageFont.FreeTypeFont, max_w: int) -> list[str]:
    words = text.split()
    lines, cur = [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if draw.textlength(test, font=fnt) <= max_w:
            cur = test
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def remove_light_bg(im: Image.Image, thresh: int = 225, flood_edges: bool = True) -> Image.Image:
    """Flood-fill background transparency from image corners for parchment/white backgrounds."""
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    if not flood_edges:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if r > thresh and g > thresh - 10 and b > thresh - 30:
                    px[x, y] = (r, g, b, 0)
        return im

    visited = [[False] * w for _ in range(h)]
    stack = []
    # Seed border pixels that look like parchment/paper/white
    def is_bg(r, g, b):
        # parchment is around (240..255, 228..248, 205..238) or white
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        sat = max(r, g, b) - min(r, g, b)
        return lum > thresh - 18 and sat < 55

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg(r, g, b):
                stack.append((x, y))
                visited[y][x] = True
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if not visited[y][x] and is_bg(r, g, b):
                stack.append((x, y))
                visited[y][x] = True

    while stack:
        cx, cy = stack.pop()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if is_bg(r, g, b):
                    visited[ny][nx] = True
                    stack.append((nx, ny))
    return im


def make_circle_token(im: Image.Image, size: int = 160) -> Image.Image:
    im = im.convert("RGBA")
    w, h = im.size
    side = min(w, h)
    # center crop slightly inset to trim white corners
    pad = int(side * 0.03)
    cx, cy = w // 2, h // 2
    r = side // 2 - pad
    crop = im.crop((cx - r, cy - r, cx + r, cy + r)).resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((2, 2, size - 3, size - 3), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(crop, (0, 0), mask)
    return out


print("1. Extracting Character Cards (4x crisp from PDF)...")
# Page 4 (idx 3) and Page 5 (idx 4) have all 6 characters upright cleanly!
# Let's locate each character card rect from pages 4 and 5:
# Page 4: Миледи (233.6,360.9,268.5,410.1), Сноб (273.6,360.9,308.5,410.1), Капитан (314.5,360.9,349.4,410.1), Боцман BIG (261.6,144.6,331.7,243.7)
# Page 5: Боцман, Черпак, Шкет — let's inspect exact rects on page 5 first!
p5 = doc[4]
p5_cards = []
for info in p5.get_images(full=True):
    xref, _, w, h = info[0], info[1], info[2], info[3]
    if 140 <= w <= 155 and 200 <= h <= 215:
        for r in p5.get_image_rects(xref):
            p5_cards.append((xref, r))
# Deduplicate by x0 (within 3pt) since each card on page 5 has multiple image layers
dedup_p5 = []
for _, r in sorted(p5_cards, key=lambda item: item[1].x0):
    if 355 <= r.y0 <= 370 and r.x0 < 130:
        if not dedup_p5 or abs(dedup_p5[-1].x0 - r.x0) > 5:
            dedup_p5.append(r)
print("  Page 5 unique boat cards:", [(round(r.x0,1), round(r.y0,1), round(r.x1,1), round(r.y1,1)) for r in dedup_p5])

CHAR_RECTS = {
    "miledi": (3, (233.6, 360.9, 268.5, 410.1)),
    "snob": (3, (273.6, 360.9, 308.5, 410.1)),
    "kapitan": (3, (314.5, 360.9, 349.4, 410.1)),
    "botsman": (4, (14.2, 360.9, 49.1, 410.1)),
    "cherpak": (4, (54.4, 361.2, 89.3, 410.5)),
    "shket": (4, (94.5, 360.9, 129.4, 410.1)),
}

for cid, (pidx, rect) in CHAR_RECTS.items():
    # slightly expand rect by 1pt to include clean white border, then crop tight
    x0, y0, x1, y1 = rect
    card = render_pdf_rect(pidx, (x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5), 320, 452)
    save_webp(round_corners(card, 16), f"characters/{cid}.webp")

    # Also create crisp square portrait crop for avatars/overlays!
    if cid in ("miledi", "kapitan", "botsman"):
        box = (115, 65, 310, 290)
    elif cid == "snob":
        box = (12, 42, 206, 265)
    elif cid == "cherpak":
        box = (12, 65, 210, 290)
    else:  # shket
        box = (12, 130, 195, 355)
    port = card.crop(box).resize((200, 200), Image.Resampling.LANCZOS)
    save_webp(port, f"portraits/{cid}.webp")


print("2. Extracting Card Backs (4x crisp from PDF)...")
# Page 4: Provisions back (56.7,375.0,91.5,424.1), Enemy back (78.4,375.0,113.1,424.1), Friend back (100.4,375.0,135.2,424.1)
# Notice on page 4 they overlap slightly in the player hand diagram, whereas Provisions sits CLEAN on the boat bow!
# Let's locate clean un-overlapped backs on pages 3, 4, 5!
p4 = doc[3]
provisions_boat_rects = [r for r in p4.get_image_rects(909) if r.y0 < 370]
print("  Provisions on bow:", provisions_boat_rects)
if provisions_boat_rects:
    r = min(provisions_boat_rects, key=lambda rect: rect.y0)  # topmost card in stack!
    save_webp(round_corners(render_pdf_rect(3, (r.x0 - 0.5, r.y0 - 0.5, r.x1 + 0.5, r.y1 + 0.5), 320, 452), 16), "backs/provisions.webp")
else:
    im = extract_xref(952).resize((320, 452), Image.Resampling.LANCZOS)
    save_webp(round_corners(im, 16), "backs/provisions.webp")

# Navigation back on page 5 boat stern (xref=313)
nav_rects = p5.get_image_rects(313)
print("  Nav on stern:", nav_rects)
if nav_rects:
    r = min(nav_rects, key=lambda rect: rect.y0)  # topmost card in stack!
    save_webp(round_corners(render_pdf_rect(4, (r.x0 - 0.5, r.y0 - 0.5, r.x1 + 0.5, r.y1 + 0.5), 320, 452), 16), "backs/navigation.webp")
else:
    im = extract_xref(201).resize((320, 452), Image.Resampling.LANCZOS)
    save_webp(round_corners(im, 16), "backs/navigation.webp")

# Friend & Enemy backs: compose from clean full xrefs (951 = friend, 946 = enemy) + crisp Russian titles!
def compose_back(xref: int, title_lines: list[str], title_color: tuple, stroke_color: tuple, filename: str):
    base = extract_xref(xref).convert("RGB").resize((320, 452), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(base)
    f = font(FONT_TITLE, 30)
    y = 22
    for line in title_lines:
        tw = d.textlength(line, font=f)
        d.text(((320 - tw) / 2, y), line, font=f, fill=title_color, stroke_width=3, stroke_fill=stroke_color)
        y += 32
    save_webp(round_corners(base, 16), f"backs/{filename}")

compose_back(951, ["ЛУЧШИЙ", "ДРУГ"], (255, 240, 210), (75, 38, 86), "friend.webp")
compose_back(946, ["ЗАКЛЯТЫЙ", "ВРАГ"], (255, 232, 200), (112, 24, 24), "enemy.webp")
save_webp(round_corners(extract_xref(216).convert("RGB").resize((320, 452), Image.Resampling.LANCZOS), 16), "backs/character.webp")


print("3. Composing Authentic Best Friend & Sworn Enemy Cards (all 6 characters)...")
CHAR_META = [
    ("miledi",  "Миледи",  "Миледи",  4, 8, "она"),
    ("snob",    "Сноб",    "Сноба",   5, 7, "он"),
    ("kapitan", "Капитан", "Капитана",7, 5, "он"),
    ("botsman", "Боцман",  "Боцмана", 8, 4, "он"),
    ("cherpak", "Черпак",  "Черпака", 6, 6, "он"),
    ("shket",   "Шкет",    "Шкета",   3, 9, "он"),
]

def compose_secret_card(cid: str, name_nom: str, name_acc: str, strength: int, survival: int, pron: str, kind: str):
    W, H = 320, 452
    port = Image.open(os.path.join(OUT, f"portraits/{cid}.webp")).convert("RGB")
    if kind == "friend":
        # Monochrome cool slate portrait with golden header & blue-silver name (matching p.21!)
        bg = Image.new("RGB", (W, H), (44, 53, 62))
        # Subtle vignette gradient
        grad = ImageDraw.Draw(bg)
        for y in range(H):
            t = abs(y - H * 0.45) / (H * 0.6)
            v = max(0, min(1, t))
            c = (int(95 - 58 * v), int(106 - 62 * v), int(118 - 64 * v))
            grad.line([(0, y), (W, y)], fill=c)
        gray = ImageOps.grayscale(port).resize((260, 260), Image.Resampling.LANCZOS)
        tinted = ImageOps.colorize(gray, black=(28, 34, 42), white=(238, 240, 242))
        # Soft oval mask
        mask = Image.new("L", (260, 260), 0)
        ImageDraw.Draw(mask).ellipse((6, 6, 254, 254), fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(6))
        bg.paste(tinted, ((W - 260) // 2, 74), mask)
        d = ImageDraw.Draw(bg)
        # White frame
        d.rounded_rectangle((6, 6, W - 7, H - 7), radius=14, outline=(245, 240, 226), width=8)
        f_top = font(FONT_TITLE, 24)
        top_txt = "МОЙ ДРУГ"
        d.text(((W - d.textlength(top_txt, font=f_top)) / 2, 24), top_txt, font=f_top, fill=(242, 185, 62), stroke_width=3, stroke_fill=(35, 26, 16))
        f_name = font(FONT_TITLE, 42)
        d.text(((W - d.textlength(name_nom, font=f_name)) / 2, 336), name_nom, font=f_name, fill=(116, 178, 232), stroke_width=4, stroke_fill=(20, 32, 48))
        pts_word = "очка" if survival in (2, 3, 4) else "очков"
        sub = f"Я получу {survival} {pts_word},\nесли {pron} выживет"
        f_sub = font(FONT_BODY, 20)
        sy = 386
        for line in sub.split("\n"):
            d.text(((W - d.textlength(line, font=f_sub)) / 2, sy), line, font=f_sub, fill=(244, 238, 224))
            sy += 23
        save_webp(round_corners(bg, 16), f"friends/{cid}.webp")
    else:
        # Sepia burgundy torn-paper portrait (matching p.21!)
        bg = Image.new("RGB", (W, H), (72, 42, 36))
        grad = ImageDraw.Draw(bg)
        for y in range(H):
            t = abs(y - H * 0.45) / (H * 0.6)
            v = max(0, min(1, t))
            c = (int(134 - 72 * v), int(86 - 50 * v), int(72 - 42 * v))
            grad.line([(0, y), (W, y)], fill=c)
        gray = ImageOps.grayscale(port).resize((260, 260), Image.Resampling.LANCZOS)
        tinted = ImageOps.colorize(gray, black=(44, 22, 18), white=(238, 220, 204))
        mask = Image.new("L", (260, 260), 0)
        ImageDraw.Draw(mask).ellipse((6, 6, 254, 254), fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(6))
        bg.paste(tinted, ((W - 260) // 2, 74), mask)
        d = ImageDraw.Draw(bg)
        # Jagged paper rip line diagonally across portrait (iconic Lifeboat enemy card!)
        rip_pts = [(16, 238), (62, 222), (96, 230), (144, 206), (185, 214), (235, 184), (275, 192), (304, 170)]
        d.line(rip_pts, fill=(246, 239, 224), width=7)
        d.line([(x, y + 3) for x, y in rip_pts], fill=(45, 20, 16), width=2)
        d.rounded_rectangle((6, 6, W - 7, H - 7), radius=14, outline=(245, 240, 226), width=8)
        f_top = font(FONT_TITLE, 24)
        top_txt = "Я НЕНАВИЖУ"
        d.text(((W - d.textlength(top_txt, font=f_top)) / 2, 24), top_txt, font=f_top, fill=(170, 188, 236), stroke_width=3, stroke_fill=(32, 18, 18))
        f_name = font(FONT_TITLE, 40)
        d.text(((W - d.textlength(name_acc, font=f_name)) / 2, 336), name_acc, font=f_name, fill=(240, 152, 54), stroke_width=4, stroke_fill=(56, 20, 12))
        pts_word = "очка" if strength in (2, 3, 4) else "очков"
        sub = f"Я получу {strength} {pts_word},\nесли {pron} умрёт"
        f_sub = font(FONT_BODY, 20)
        sy = 386
        for line in sub.split("\n"):
            d.text(((W - d.textlength(line, font=f_sub)) / 2, sy), line, font=f_sub, fill=(246, 236, 220))
            sy += 23
        save_webp(round_corners(bg, 16), f"enemies/{cid}.webp")

for cid, nom, acc, st, sv, pron in CHAR_META:
    compose_secret_card(cid, nom, acc, st, sv, pron, "friend")
    compose_secret_card(cid, nom, acc, st, sv, pron, "enemy")


print("4. Composing All Provision Cards from Clean Original PDF Art...")
# Clean textless art xrefs from pages 23 and 21!
PROVISION_SPECS = [
    # (key, xref, title, badge, body, flavor)
    ("water", 631, "ВОДА", None,
     "Спасает от 1 жажды во время навигации. Одноразовая.",
     "Вода — дороже золота."),
    ("cash", 804, "ПАЧКА ДЕНЕГ", "ДАЁТ 1 ОЧКО",
     "Приносит очки на суше. Капитан удваивает очки за деньги.",
     "На берегу ты миллионер."),
    ("jewels_3_ring", 789, "УКРАШЕНИЯ", "ДАЁТ 3 ОЧКА",
     "Бриллиантовое кольцо. Миледи удваивает очки за украшения.",
     "Сияет ярче маяка."),
    ("jewels_3_necklace", 787, "УКРАШЕНИЯ", "ДАЁТ 3 ОЧКА",
     "Изумрудное колье. Миледи удваивает очки за украшения.",
     "Королевская роскошь."),
    ("jewels_2", 787, "УКРАШЕНИЯ", "ДАЁТ 2 ОЧКА",
     "Фамильные драгоценности. Миледи удваивает очки за украшения.",
     "Не утопи сокровище."),
    ("painting_3", 800, "КАРТИНА", "ДАЁТ 3 ОЧКА",
     "Шедевр авангарда. Сноб удваивает очки за картины.",
     "Не мазня, а модернизм!"),
    ("painting_2", 796, "КАРТИНА", "ДАЁТ 2 ОЧКА",
     "Старинный портрет. Сноб удваивает очки за картины.",
     "Искусство требует жертв."),
    ("medkit", 617, "АПТЕЧКА", "ДЕЙСТВИЕ",
     "Уберите 1 жетон ранения с любого живого персонажа. Одноразовая.",
     "Бинты, йод и надежда."),
    ("oar", 890, "ВЕСЛО", "+1 К СИЛЕ",
     "При гребле тяните +1 карту навигации. Можно использовать в драке.",
     "Удобно грести и бить."),
    ("chum", 869, "ПРИМАНКА", "АКУЛЫ!",
     "Вечером каждый за бортом получает +1 ранение. Одноразовая.",
     "Плавники уже близко..."),
    ("gaff", 882, "БАГОР", "+4 К СИЛЕ",
     "Грозное оружие в драке. Остаётся открытым перед владельцем.",
     "Крюк для крупной рыбы."),
    ("knife", 880, "НОЖ", "+3 К СИЛЕ",
     "Надёжное оружие в драке. Остаётся открытым перед владельцем.",
     "Острый аргумент в споре."),
    ("blackjack", 884, "ДУБИНКА", "+2 К СИЛЕ",
     "Увеличивает силу в драке. Остаётся открытой перед владельцем.",
     "Спорить будем?"),
    ("flare_gun", 846, "ПИСТОЛЕТ", "+8 К СИЛЕ",
     "Оружие (+8) или действие: выстрел — открыть 3 карты навигации (только чайки). Одноразовый.",
     "Сигнальный пистолет."),
    ("parasol", 892, "ЗОНТИК", "ДЕЙСТВИЕ",
     "Откройте днём. Каждый вечер защищает вас или другого от 1 жажды.",
     "Спасительная тень."),
    ("compass", 867, "КОМПАС", "НА КОРМЕ",
     "Открытый на корме добавляет +1 карту навигации к выбору вечером.",
     "Верный курс к земле."),
    ("lifebuoy", 647, "КРУГ", "ЗАЩИТА",
     "Защищает от ранения и утопления за бортом. Можно бросить другому.",
     "Спасательный круг."),
]

for key, xref, title, badge, body, flavor in PROVISION_SPECS:
    W, H = 320, 448
    art = extract_xref(xref).convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    if key == "jewels_2":
        # Slight warm hue variation so 2-pt jewels looks distinct from 3-pt necklace!
        r, g, b = art.split()
        art = Image.merge("RGB", (b, g, r))
    # Soft parchment header panel at top so printed text is ultra-legible over original art!
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    # Clean header fade only in top 155px (the art sits in the bottom 62% of every Magellan card!)
    for y in range(12, 178):
        alpha = 205 if y < 125 else int(205 * (1 - (y - 125) / 53))
        od.line([(12, y), (W - 12, y)], fill=(236, 226, 200, max(0, alpha)))
    card = Image.alpha_composite(art.convert("RGBA"), overlay)
    d = ImageDraw.Draw(card)

    # Title
    f_t = font(FONT_TITLE, 30 if len(title) <= 10 else 26)
    tw = d.textlength(title, font=f_t)
    d.text(((W - tw) / 2, 18), title, font=f_t, fill=(28, 22, 16))

    y_cur = 56
    if badge:
        f_b = font(FONT_BOLD, 20)
        bw = d.textlength(badge, font=f_b) + 22
        bx0 = (W - bw) / 2
        badge_bg = (146, 38, 28, 235) if ("СИЛЕ" in badge or "АКУЛ" in badge) else (34, 96, 68, 235) if "ОЧК" in badge else (42, 74, 102, 235)
        d.rounded_rectangle((bx0, y_cur, bx0 + bw, y_cur + 28), radius=6, fill=badge_bg)
        d.text((bx0 + 11, y_cur + 2), badge, font=f_b, fill=(252, 245, 228))
        y_cur += 35

    f_body = font(FONT_BODY, 17)
    for line in wrap_text(d, body, f_body, W - 44)[:4]:
        lw = d.textlength(line, font=f_body)
        d.text(((W - lw) / 2, y_cur), line, font=f_body, fill=(32, 24, 18))
        y_cur += 19

    save_webp(round_corners(card, 16), f"provisions/{key}.webp")


print("5. Extracting Tokens & Navigation Art Icons...")
# Seagull token (p16 xref=644 -> crisp 181x160!)
sg_raw = extract_xref(644)
sg_clean = remove_light_bg(sg_raw, thresh=218)
save_webp(sg_clean, "tokens/seagull.webp")

# Fatigue tokens (p03 xref=47 oars, xref=241 strongman)
save_webp(make_circle_token(extract_xref(47), 160), "tokens/fatigue-row.webp")
save_webp(make_circle_token(extract_xref(241), 160), "tokens/fatigue-fight.webp")

# Blood-drop Wound token (+) rendered at huge DPI from page 5 (around x=43..70, y=422..456)!
# Let's locate it cleanly on page 5!
p5_full = doc[4].get_pixmap(matrix=pymupdf.Matrix(6, 6))
p5_im = Image.frombytes("RGB", [p5_full.width, p5_full.height], p5_full.samples)
# On page 5, wound token is at approx x=12%..17.5%, y=79%..86%
pw, ph = p5_im.size
wound_crop = p5_im.crop((int(pw * 0.112), int(ph * 0.793), int(pw * 0.178), int(ph * 0.858)))
wound_clean = remove_light_bg(wound_crop, thresh=215)
# Trim transparent bounding box
bbox = wound_clean.getbbox()
if bbox:
    wound_clean = wound_clean.crop(bbox)
wound_clean.thumbnail((160, 160), Image.Resampling.LANCZOS)
save_webp(wound_clean, "tokens/wound.webp")

# Navigation template & icons
nav_tpl = extract_xref(345).convert("RGB").resize((320, 452), Image.Resampling.LANCZOS)
save_webp(round_corners(nav_tpl, 16), "navigation/template.webp")
save_webp(remove_light_bg(extract_xref(475), thresh=205), "navigation/oars-icon.webp")
save_webp(remove_light_bg(extract_xref(476), thresh=205), "navigation/fight-icon.webp")
save_webp(extract_xref(341).convert("RGBA"), "navigation/seagull-icon.webp")
save_webp(extract_xref(367).convert("RGBA"), "navigation/seagull-crossed.webp")


print("6. Extracting Boat Textures & Decorative Art...")
# Wooden bench textures from page 3 (xrefs 232, 234, 236)
for idx, xref in enumerate([232, 234, 236], 1):
    save_webp(extract_xref(xref).convert("RGB").resize((220, 300), Image.Resampling.LANCZOS), f"boat/bench-{idx}.webp")

# Boat Bow (from p4 xref=274) and Stern (from p5 xref=311)
save_webp(extract_xref(274).convert("RGB"), "boat/boat-left.webp")
save_webp(extract_xref(311).convert("RGB"), "boat/boat-right.webp")

# Cover & decorative sketches & parchment
p1_pix = doc[0].get_pixmap(matrix=pymupdf.Matrix(2.2, 2.2))
save_webp(Image.frombytes("RGB", [p1_pix.width, p1_pix.height], p1_pix.samples), "cover.webp", quality=88)

# Memo scans (pages 18, 19, 23 — indices 17, 18, 22)
for i, pidx in enumerate([17, 18, 22], 1):
    pix = doc[pidx].get_pixmap(matrix=pymupdf.Matrix(2.5, 2.5))
    im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    save_webp(im, f"memo/memo-{i}.webp", quality=86)

print("Done! All authentic assets extracted and composed.")
