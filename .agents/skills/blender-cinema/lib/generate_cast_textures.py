import os
import math
from PIL import Image, ImageDraw, ImageFont

STUDIO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
OUT_DIR = os.path.join(STUDIO_ROOT, "assets", "char_textures")
os.makedirs(OUT_DIR, exist_ok=True)
INK = (18, 16, 15, 255)
SKIN = (242, 236, 226, 255)
BLUSH = (236, 192, 174, 175)
WHITE = (252, 250, 246, 255)


def _font(size):
    for p in (
        r"C:\Windows\Fonts\impact.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\georgia.ttf",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _base_face():
    img = Image.new("RGBA", (1024, 1024), SKIN)
    d = ImageDraw.Draw(img)
    d.ellipse((185, 515, 340, 608), fill=BLUSH)
    d.ellipse((684, 515, 839, 608), fill=BLUSH)
    return img, d


def _mustache(d, y_off=0, color=(34, 24, 18, 255)):
    d.polygon([
        (512, 540 + y_off), (418, 526 + y_off), (322, 570 + y_off), (266, 534 + y_off),
        (310, 612 + y_off), (424, 594 + y_off), (512, 578 + y_off),
        (600, 594 + y_off), (714, 612 + y_off), (758, 534 + y_off),
        (702, 570 + y_off), (606, 526 + y_off)
    ], fill=color)


def _glasses(d):
    brass = (145, 108, 36, 255)
    d.ellipse((248, 312, 466, 530), outline=brass, width=18)
    d.ellipse((558, 312, 776, 530), outline=brass, width=18)
    d.line([(466, 420), (558, 420)], fill=brass, width=16)


def _normal_eyes(d, pupil_dx=0, pupil_dy=0):
    d.ellipse((292, 330, 430, 500), fill=INK)
    d.ellipse((594, 330, 732, 500), fill=INK)
    d.ellipse((322 + pupil_dx, 358 + pupil_dy, 372 + pupil_dx, 410 + pupil_dy), fill=WHITE)
    d.ellipse((624 + pupil_dx, 358 + pupil_dy, 674 + pupil_dx, 410 + pupil_dy), fill=WHITE)
    d.ellipse((380 + pupil_dx, 438 + pupil_dy, 404 + pupil_dx, 462 + pupil_dy), fill=WHITE)
    d.ellipse((682 + pupil_dx, 438 + pupil_dy, 706 + pupil_dx, 462 + pupil_dy), fill=WHITE)


def _wide_shocked_eyes(d, pupil_dx=0, pupil_dy=0):
    d.ellipse((268, 310, 448, 518), fill=WHITE, outline=INK, width=20)
    d.ellipse((576, 310, 756, 518), fill=WHITE, outline=INK, width=20)
    d.ellipse((334 + pupil_dx, 388 + pupil_dy, 392 + pupil_dx, 448 + pupil_dy), fill=INK)
    d.ellipse((642 + pupil_dx, 388 + pupil_dy, 700 + pupil_dx, 448 + pupil_dy), fill=INK)


def draw_expression(role, expr):
    """Render any of 10 rich expressive 1024x1024 faces per role."""
    img, d = _base_face()
    has_stache = role in ("bandit", "sheriff", "engineer")
    stache_col = (34, 24, 18, 255) if role == "bandit" else ((96, 68, 44, 255) if role == "sheriff" else (62, 42, 28, 255))
    has_glasses = (role == "operator")

    if expr == "smirk":
        _normal_eyes(d)
        d.line([(260, 285), (365, 315), (450, 295)], fill=INK, width=32, joint="curve")
        d.line([(574, 295), (659, 255), (764, 285)], fill=INK, width=32, joint="curve")
        if has_stache:
            _mustache(d, 0, stache_col)
        d.arc((432, 582, 594, 668), start=10, end=170, fill=INK, width=18)

    elif expr == "laugh_open":
        # Happy squinted crescent laughing eyes + wide open laughing grin!
        d.arc((275, 345, 445, 480), start=195, end=345, fill=INK, width=28)
        d.arc((579, 345, 749, 480), start=195, end=345, fill=INK, width=28)
        d.line([(260, 278), (360, 245), (455, 280)], fill=INK, width=30, joint="curve")
        d.line([(569, 280), (664, 245), (764, 278)], fill=INK, width=30, joint="curve")
        if has_stache:
            _mustache(d, -10, stache_col)
        d.chord((378, 565, 646, 748), start=0, end=180, fill=(138, 28, 30, 255), outline=INK, width=18)
        d.rectangle((406, 575, 618, 612), fill=WHITE)

    elif expr == "focused_sprint":
        _normal_eyes(d, pupil_dx=12)
        d.line([(265, 275), (452, 332)], fill=INK, width=36)
        d.line([(759, 275), (572, 332)], fill=INK, width=36)
        if has_stache:
            _mustache(d, 2, stache_col)
        # Gritted determined teeth!
        d.rounded_rectangle((412, 600, 612, 682), radius=24, fill=WHITE, outline=INK, width=16)
        for tx in (462, 512, 562):
            d.line([(tx, 604), (tx, 678)], fill=INK, width=8)

    elif expr == "strain_pull":
        # Tightly squeezed >< effort eyes + clenched teeth while pulling heavy red switch/brake lever!
        d.line([(285, 355), (425, 420), (285, 485)], fill=INK, width=28, joint="curve")
        d.line([(739, 355), (599, 420), (739, 485)], fill=INK, width=28, joint="curve")
        d.line([(265, 270), (455, 326)], fill=INK, width=36)
        d.line([(759, 270), (569, 326)], fill=INK, width=36)
        if has_stache:
            _mustache(d, -6, stache_col)
        d.rounded_rectangle((392, 595, 632, 695), radius=28, fill=WHITE, outline=INK, width=18)
        d.line([(398, 645), (626, 645)], fill=INK, width=10)
        for tx in (445, 512, 579):
            d.line([(tx, 600), (tx, 690)], fill=INK, width=10)

    elif expr == "panic_duck":
        # Wide panicked eyes looking UP at tunnel ceiling + wavy scared mouth!
        _wide_shocked_eyes(d, pupil_dy=-26)
        d.line([(255, 265), (355, 215), (455, 270)], fill=INK, width=30, joint="curve")
        d.line([(569, 270), (669, 215), (769, 265)], fill=INK, width=30, joint="curve")
        if has_stache:
            _mustache(d, -12, stache_col)
        d.ellipse((425, 590, 599, 735), fill=(72, 22, 24, 255), outline=INK, width=20)
        d.ellipse((460, 680, 564, 725), fill=(210, 92, 92, 255))

    elif expr == "shocked_wide":
        _wide_shocked_eyes(d)
        d.line([(255, 252), (355, 212), (455, 256)], fill=INK, width=30, joint="curve")
        d.line([(569, 256), (669, 212), (769, 252)], fill=INK, width=30, joint="curve")
        if has_stache:
            _mustache(d, -8, stache_col)
        d.ellipse((442, 598, 582, 720), fill=(58, 20, 20, 255), outline=INK, width=20)

    elif expr == "reading_squint":
        # Eyes looking DOWN toward held telegram paper + focused eyebrows!
        _normal_eyes(d, pupil_dy=24)
        d.line([(265, 305), (455, 336)], fill=INK, width=32)
        d.line([(759, 305), (569, 336)], fill=INK, width=32)
        if has_stache:
            _mustache(d, 4, stache_col)
        d.line([(448, 635), (576, 635)], fill=INK, width=18)

    elif expr == "shout_command":
        _normal_eyes(d)
        d.line([(250, 265), (458, 332)], fill=INK, width=38)
        d.line([(774, 265), (566, 332)], fill=INK, width=38)
        if has_stache:
            _mustache(d, -12, stache_col)
        d.ellipse((400, 582, 624, 742), fill=(76, 22, 24, 255), outline=INK, width=20)
        d.rectangle((435, 594, 589, 626), fill=WHITE)

    elif expr == "defeated_dizzy":
        # Comedic spiral dizzy eyes + drooping sad eyebrows + wavy defeated mouth!
        for cx in (362, 662):
            d.ellipse((cx - 82, 338, cx + 82, 502), fill=WHITE, outline=INK, width=16)
            pts = []
            for k in range(36):
                a = k * 0.45
                rr = 6 + k * 1.85
                pts.append((cx + math.cos(a) * rr, 420 + math.sin(a) * rr))
            d.line(pts, fill=INK, width=12)
        d.line([(255, 315), (445, 268)], fill=INK, width=28)
        d.line([(769, 315), (579, 268)], fill=INK, width=28)
        if has_stache:
            _mustache(d, 10, stache_col)
        d.arc((438, 628, 586, 712), start=195, end=345, fill=INK, width=18)

    elif expr == "blink":
        d.line([(285, 425), (435, 425)], fill=INK, width=26)
        d.line([(589, 425), (739, 425)], fill=INK, width=26)
        d.line([(270, 305), (445, 315)], fill=INK, width=28)
        d.line([(579, 315), (754, 305)], fill=INK, width=28)
        if has_stache:
            _mustache(d, 0, stache_col)
        d.arc((442, 595, 582, 655), start=15, end=165, fill=INK, width=16)

    else:
        _normal_eyes(d)
        if has_stache:
            _mustache(d, 0, stache_col)
        d.line([(445, 625), (579, 625)], fill=INK, width=16)

    if has_glasses:
        _glasses(d)

    out_p = os.path.join(OUT_DIR, f"face_{role}_{expr}.png")
    img.save(out_p)
    return out_p


def draw_wooden_sign(filename, title, subtitle=""):
    """Generate crisp 1024x384 carved Western wooden building signboard texture."""
    W, H = 1024, 384
    img = Image.new("RGBA", (W, H), (84, 52, 28, 255))
    d = ImageDraw.Draw(img)
    # Wood plank horizontal seams & weathered grain
    for y in range(0, H, 64):
        d.line([(0, y), (W, y)], fill=(52, 30, 14, 255), width=6)
    for y in range(8, H, 18):
        d.line([(0, y), (W, y)], fill=(96, 62, 34, 255), width=2)
    # Ornate dark-gold Western border frame
    d.rectangle((18, 18, W - 18, H - 18), outline=(218, 172, 66, 255), width=12)
    d.rectangle((34, 34, W - 34, H - 34), outline=(36, 22, 12, 255), width=6)

    f_main = _font(118 if len(title) <= 10 else 92)
    bbox = d.textbbox((0, 0), title, font=f_main)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (W - tw) // 2
    ty = (H - th) // 2 - (36 if subtitle else 10)
    # Drop shadow + warm cream-gold Western lettering
    d.text((tx + 6, ty + 6), title, font=f_main, fill=(24, 14, 8, 255))
    d.text((tx, ty), title, font=f_main, fill=(248, 224, 148, 255))

    if subtitle:
        f_sub = _font(44)
        sb = d.textbbox((0, 0), subtitle, font=f_sub)
        sw = sb[2] - sb[0]
        d.text(((W - sw) // 2, ty + th + 28), subtitle, font=f_sub, fill=(228, 198, 134, 255))

    path = os.path.join(OUT_DIR, filename)
    img.save(path)
    return path


def draw_telegram_paper():
    """Generate readable 1024x512 vintage yellow Western Union telegram sheet ('BANDIT ON EXPRESS - STOP!')."""
    W, H = 1024, 512
    img = Image.new("RGBA", (W, H), (242, 226, 174, 255))
    d = ImageDraw.Draw(img)
    d.rectangle((16, 16, W - 16, H - 16), outline=(58, 42, 24, 255), width=10)
    d.rectangle((16, 16, W - 16, 118), fill=(48, 36, 24, 255))
    f_hdr = _font(54)
    d.text((140, 34), "URGENT TELEGRAM - 1880", font=f_hdr, fill=(248, 224, 140, 255))
    f_morse = _font(48)
    d.text((70, 140), "... --- ...   -.-. .- - -.-. ....", font=f_morse, fill=(148, 36, 24, 255))
    f_msg = _font(74)
    d.text((64, 224), "BANDIT ON EXPRESS!", font=f_msg, fill=(24, 18, 14, 255))
    d.text((64, 336), "SWITCH TRACK -> STOP!", font=f_msg, fill=(172, 24, 20, 255))
    path = os.path.join(OUT_DIR, "prop_telegram_paper.png")
    img.save(path)
    return path


def draw_vests_and_props():
    gold = (232, 184, 72, 255)
    gold_hi = (254, 232, 150, 255)

    # Bandit vest
    img = Image.new("RGBA", (1024, 1024), (44, 42, 48, 255))
    d = ImageDraw.Draw(img)
    for x in range(0, 1024, 24):
        d.line([(x, 0), (x, 1024)], fill=(56, 54, 62, 255), width=3)
    d.polygon([(365, 110), (659, 110), (512, 435)], fill=(238, 234, 226, 255), outline=INK, width=14)
    d.polygon([(484, 165), (540, 165), (554, 345), (512, 422), (470, 345)], fill=(172, 34, 30, 255), outline=INK, width=10)
    d.line([(512, 425), (512, 920)], fill=INK, width=12)
    for by in (475, 580, 685, 790):
        d.ellipse((488, by - 22, 536, by + 22), fill=gold, outline=INK, width=7)
        d.ellipse((498, by - 12, 514, by + 2), fill=gold_hi)
    pts = [(524 + (k / 24.0) * 230, 655 + 88 * (4 * (k / 24.0) * (1 - k / 24.0))) for k in range(25)]
    d.line(pts, fill=INK, width=18)
    d.line(pts, fill=gold, width=11)
    d.rectangle((0, 845, 1024, 940), fill=(76, 46, 26, 255), outline=INK, width=12)
    d.rectangle((454, 836, 570, 948), fill=gold, outline=INK, width=12)
    img.save(os.path.join(OUT_DIR, "vest_bandit.png"))

    # Sheriff vest + 6-point golden star badge
    img = Image.new("RGBA", (1024, 1024), (118, 78, 44, 255))
    d = ImageDraw.Draw(img)
    d.polygon([(365, 110), (659, 110), (512, 445)], fill=(235, 226, 202, 255), outline=INK, width=14)
    d.polygon([(400, 130), (624, 130), (512, 320)], fill=(168, 36, 30, 255), outline=INK, width=10)
    d.line([(512, 440), (512, 920)], fill=INK, width=12)
    cx, cy = 340, 470
    star_pts = [(cx + math.cos(k / 12.0 * math.tau - math.pi * 0.5) * (82 if k % 2 == 0 else 38),
                 cy + math.sin(k / 12.0 * math.tau - math.pi * 0.5) * (82 if k % 2 == 0 else 38)) for k in range(12)]
    d.polygon(star_pts, fill=gold, outline=INK, width=10)
    d.ellipse((cx - 24, cy - 24, cx + 24, cy + 24), fill=gold_hi, outline=INK, width=6)
    d.rectangle((0, 840, 1024, 945), fill=(62, 38, 22, 255), outline=INK, width=12)
    d.rectangle((445, 830, 579, 955), fill=gold, outline=INK, width=12)
    img.save(os.path.join(OUT_DIR, "vest_sheriff.png"))

    # Operator white shirt + suspenders + bow tie
    img = Image.new("RGBA", (1024, 1024), (236, 232, 222, 255))
    d = ImageDraw.Draw(img)
    d.rectangle((310, 120, 390, 920), fill=(96, 60, 34, 255), outline=INK, width=10)
    d.rectangle((634, 120, 714, 920), fill=(96, 60, 34, 255), outline=INK, width=10)
    d.polygon([(425, 170), (512, 215), (425, 260)], fill=(38, 68, 124, 255), outline=INK, width=10)
    d.polygon([(599, 170), (512, 215), (599, 260)], fill=(38, 68, 124, 255), outline=INK, width=10)
    d.ellipse((484, 188, 540, 242), fill=(28, 52, 98, 255), outline=INK, width=10)
    d.rectangle((0, 845, 1024, 945), fill=(52, 48, 46, 255), outline=INK, width=12)
    img.save(os.path.join(OUT_DIR, "vest_operator.png"))

    # Engineer denim overalls + red neckerchief
    img = Image.new("RGBA", (1024, 1024), (48, 76, 124, 255))
    d = ImageDraw.Draw(img)
    d.polygon([(365, 110), (659, 110), (512, 340)], fill=(184, 42, 34, 255), outline=INK, width=12)
    d.rectangle((290, 360, 734, 640), fill=(42, 68, 114, 255), outline=INK, width=10)
    d.ellipse((320, 360, 368, 408), fill=gold, outline=INK, width=7)
    d.ellipse((656, 360, 704, 408), fill=gold, outline=INK, width=7)
    img.save(os.path.join(OUT_DIR, "vest_engineer.png"))

    # Passenger tweed coat (for Coach interior passengers!)
    img = Image.new("RGBA", (1024, 1024), (92, 66, 48, 255))
    d = ImageDraw.Draw(img)
    d.polygon([(365, 110), (659, 110), (512, 430)], fill=(238, 232, 218, 255), outline=INK, width=12)
    d.polygon([(484, 165), (540, 165), (550, 345), (512, 415), (474, 345)], fill=(38, 92, 66, 255), outline=INK, width=8)
    d.line([(512, 425), (512, 920)], fill=INK, width=10)
    img.save(os.path.join(OUT_DIR, "vest_passenger.png"))

    # Burlap '$' Gold Sack
    img = Image.new("RGBA", (1024, 1024), (176, 142, 98, 255))
    d = ImageDraw.Draw(img)
    for k in range(0, 1024, 16):
        d.line([(k, 0), (k, 1024)], fill=(162, 128, 86, 255), width=3)
        d.line([(0, k), (1024, k)], fill=(166, 132, 90, 255), width=3)
    d.rectangle((0, 235, 1024, 295), fill=(122, 82, 42, 255), outline=(22, 16, 12, 255), width=10)
    d.line([(492, 410), (492, 810)], fill=INK, width=26)
    d.line([(534, 410), (534, 810)], fill=INK, width=26)
    d.arc((378, 445, 646, 635), start=90, end=380, fill=INK, width=42)
    d.arc((378, 595, 646, 785), start=-90, end=165, fill=INK, width=42)
    img.save(os.path.join(OUT_DIR, "prop_gold_sack.png"))


def main():
    exprs = [
        "smirk", "laugh_open", "focused_sprint", "strain_pull", "panic_duck",
        "shocked_wide", "reading_squint", "shout_command", "defeated_dizzy", "blink"
    ]
    roles = ["bandit", "sheriff", "operator", "engineer", "passenger"]
    count = 0
    for r in roles:
        for e in exprs:
            draw_expression(r, e)
            count += 1
    draw_vests_and_props()
    draw_wooden_sign("sign_gold_bank.png", "GOLD BANK", "EST. 1880")
    draw_wooden_sign("sign_telegraph.png", "TELEGRAPH", "WESTERN WIRE OFFICE")
    draw_wooden_sign("sign_border_post.png", "BORDER POST", "RAILWAY CHECKPOINT")
    draw_telegram_paper()
    print(f"V2_TEXTURES_DONE: {count} expressive faces + 5 vests + 3 wooden signs + telegram paper in {OUT_DIR}")


if __name__ == "__main__":
    main()
