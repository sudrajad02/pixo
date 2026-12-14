#!/usr/bin/env python3
"""
Deterministic cozy top-down 2.5D pixel-art asset & Tiled JSON map generator for Pixo.
Uses only Python standard library (zlib, struct, json, math, os).
"""

import json
import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_MAPS = os.path.join(ROOT, "assets", "maps")
ASSETS_SPRITES = os.path.join(ROOT, "assets", "sprites")
FE_MAPS = os.path.join(ROOT, "frontend", "public", "assets", "maps")
FE_SPRITES = os.path.join(ROOT, "frontend", "public", "assets", "sprites")
BE_SEED = os.path.join(ROOT, "backend", "internal", "platform", "database", "seeddata")

# Warm dark ink outline for cohesive modern RPG / Gather.town pixel art
INK = (38, 30, 48, 255)
INK_SOFT = (58, 48, 70, 255)
SHADOW_SOFT = (28, 22, 40, 58)
SHADOW_MED = (28, 22, 40, 88)


def write_png(path, width, height, rgba_bytes):
    """Write an RGBA buffer (width*height*4 bytes) to a PNG file."""
    os.makedirs(os.path.dirname(path), exist_ok=True)

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw_rows = []
    stride = width * 4
    for y in range(height):
        raw_rows.append(b"\x00" + rgba_bytes[y * stride : (y + 1) * stride])
    compressed = zlib.compress(b"".join(raw_rows), 9)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", compressed)
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def clamp(v, lo=0, hi=255):
    return max(lo, min(hi, int(round(v))))


def shade(col, factor, alpha=None):
    """Multiply RGB channels by factor for quick shading/highlighting."""
    r, g, b, a = col
    return (
        clamp(r * factor),
        clamp(g * factor),
        clamp(b * factor),
        a if alpha is None else alpha,
    )


def mix(c1, c2, t):
    return (
        clamp(c1[0] + (c2[0] - c1[0]) * t),
        clamp(c1[1] + (c2[1] - c1[1]) * t),
        clamp(c1[2] + (c2[2] - c1[2]) * t),
        clamp(c1[3] + (c2[3] - c1[3]) * t),
    )


class Canvas:
    def __init__(self, width, height, bg=(0, 0, 0, 0)):
        self.w = width
        self.h = height
        self.buf = bytearray(bytes(bg) * (width * height))

    def get_px(self, x, y):
        if 0 <= x < self.w and 0 <= y < self.h:
            idx = (y * self.w + x) * 4
            return (self.buf[idx], self.buf[idx + 1], self.buf[idx + 2], self.buf[idx + 3])
        return (0, 0, 0, 0)

    def set_px(self, x, y, color):
        x = int(x)
        y = int(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            r, g, b, a = color
            idx = (y * self.w + x) * 4
            if a == 255:
                self.buf[idx : idx + 4] = bytes((r, g, b, 255))
            elif a > 0:
                sa = a / 255.0
                da = self.buf[idx + 3] / 255.0
                out_a = sa + da * (1.0 - sa)
                if out_a > 0:
                    self.buf[idx] = clamp((r * sa + self.buf[idx] * da * (1 - sa)) / out_a)
                    self.buf[idx + 1] = clamp((g * sa + self.buf[idx + 1] * da * (1 - sa)) / out_a)
                    self.buf[idx + 2] = clamp((b * sa + self.buf[idx + 2] * da * (1 - sa)) / out_a)
                    self.buf[idx + 3] = clamp(out_a * 255)

    def rect(self, x, y, w, h, color):
        for py in range(y, y + h):
            for px in range(x, x + w):
                self.set_px(px, py, color)

    def hline(self, x, y, length, color):
        for px in range(x, x + length):
            self.set_px(px, y, color)

    def vline(self, x, y, length, color):
        for py in range(y, y + length):
            self.set_px(x, py, color)

    def border(self, x, y, w, h, color, t=1):
        self.rect(x, y, w, t, color)
        self.rect(x, y + h - t, w, t, color)
        self.rect(x, y, t, h, color)
        self.rect(x + w - t, y, t, h, color)

    def rounded_rect(self, x, y, w, h, color, outline=None):
        """Chamfered 1px corner rounded rectangle."""
        for py in range(y, y + h):
            for px in range(x, x + w):
                on_corner = (
                    (px == x and py == y)
                    or (px == x + w - 1 and py == y)
                    or (px == x and py == y + h - 1)
                    or (px == x + w - 1 and py == y + h - 1)
                )
                if on_corner:
                    continue
                is_edge = (
                    px == x
                    or px == x + w - 1
                    or py == y
                    or py == y + h - 1
                    or (px == x + 1 and (py == y + 1 or py == y + h - 2))
                    or (px == x + w - 2 and (py == y + 1 or py == y + h - 2))
                )
                if outline is not None and is_edge:
                    # Only draw diagonal inner corner on outline
                    if (px == x + 1 or px == x + w - 2) and (py == y + 1 or py == y + h - 2):
                        self.set_px(px, py, outline)
                    elif px == x or px == x + w - 1 or py == y or py == y + h - 1:
                        self.set_px(px, py, outline)
                    else:
                        self.set_px(px, py, color)
                else:
                    self.set_px(px, py, color)

    def circle(self, cx, cy, r, color):
        r2 = r * r
        for py in range(int(cy - r) - 1, int(cy + r) + 2):
            for px in range(int(cx - r) - 1, int(cx + r) + 2):
                if (px - cx) ** 2 + (py - cy) ** 2 <= r2:
                    self.set_px(px, py, color)

    def ellipse(self, cx, cy, rx, ry, color):
        if rx <= 0 or ry <= 0:
            return
        for py in range(int(cy - ry) - 1, int(cy + ry) + 2):
            for px in range(int(cx - rx) - 1, int(cx + rx) + 2):
                dx = (px - cx) / rx
                dy = (py - cy) / ry
                if dx * dx + dy * dy <= 1.0:
                    self.set_px(px, py, color)

    def line(self, x0, y0, x1, y1, color):
        dx = abs(x1 - x0)
        dy = abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx - dy
        x, y = x0, y0
        while True:
            self.set_px(x, y, color)
            if x == x1 and y == y1:
                break
            e2 = 2 * err
            if e2 > -dy:
                err -= dy
                x += sx
            if e2 < dx:
                err += dx
                y += sy

    def blit_from(self, src, sx, sy, sw, sh, dx, dy):
        for py in range(sh):
            for px in range(sw):
                col = src.get_px(sx + px, sy + py)
                if col[3] > 0:
                    self.set_px(dx + px, dy + py, col)

    def copy_from_exact(self, src, sx, sy, sw, sh, dx, dy):
        """Overwrite destination region verbatim (including transparency)."""
        for py in range(sh):
            for px in range(sw):
                col = src.get_px(sx + px, sy + py)
                if 0 <= dx + px < self.w and 0 <= dy + py < self.h:
                    idx = ((dy + py) * self.w + (dx + px)) * 4
                    self.buf[idx : idx + 4] = bytes(col)

    def flip_region_h(self, x, y, w, h):
        for py in range(h):
            for px in range(w // 2):
                c1 = self.get_px(x + px, y + py)
                c2 = self.get_px(x + w - 1 - px, y + py)
                idx1 = ((y + py) * self.w + (x + px)) * 4
                idx2 = ((y + py) * self.w + (x + w - 1 - px)) * 4
                self.buf[idx1 : idx1 + 4] = bytes(c2)
                self.buf[idx2 : idx2 + 4] = bytes(c1)

    def copy_region_flipped_h(self, sx, sy, sw, sh, dx, dy):
        for py in range(sh):
            for px in range(sw):
                col = self.get_px(sx + (sw - 1 - px), sy + py)
                idx = ((dy + py) * self.w + (dx + px)) * 4
                self.buf[idx : idx + 4] = bytes(col)

    def downsample(self, factor):
        nw = self.w // factor
        nh = self.h // factor
        out = Canvas(nw, nh, (0, 0, 0, 255))
        f2 = factor * factor
        for y in range(nh):
            for x in range(nw):
                sr = sg = sb = sa = 0
                for dy in range(factor):
                    for dx in range(factor):
                        r, g, b, a = self.get_px(x * factor + dx, y * factor + dy)
                        sr += r
                        sg += g
                        sb += b
                        sa += a
                out.set_px(x, y, (sr // f2, sg // f2, sb // f2, sa // f2))
        return out


def tile_origin(gid):
    idx = gid - 1
    return (idx % 16) * 32, (idx // 16) * 32


# =============================================================================
# Tile GID Constants (1-based for Tiled, 16 cols x 8 rows = 128 tiles)
# Existing GIDs 1..64 preserve exact semantic meaning for backward compatibility!
# =============================================================================
T_EMPTY = 0

# Row 0: Floors & Rugs (1..16)
T_WOOD_FLOOR = 1
T_CARPET_GRAY = 2
T_CARPET_BLUE = 3
T_RUG_WARM = 4
T_TERRAZZO = 5
T_GRASS = 6
T_CARPET_GREEN = 7
T_STAGE_FLOOR = 8
T_RUG_TL = 9
T_RUG_T = 10
T_RUG_TR = 11
T_RUG_L = 12
T_RUG_R = 13
T_RUG_BL = 14
T_RUG_B = 15
T_RUG_BR = 16

# Row 1: Walls, Windows, Doors & Architectural Decor (17..32)
T_WALL_TOP = 17
T_WALL_FACE = 18
T_GLASS_WALL = 19
T_WINDOW_WALL = 20
T_BRICK_WALL = 21
T_DOOR_FRAME = 22
T_DOOR_LINTEL = 23
T_BRICK_WINDOW = 24
T_WOOD_WALL = 25
T_WALL_V_MID = 26
T_WALL_V_END = 27
T_WALL_SIDE_L = 28
T_WALL_SIDE_R = 29
T_FLOOR_SHADOW = 30
T_WALL_ART_1 = 31
T_WALL_ART_2 = 32

# Row 2: Core Furniture (33..48)
T_DESK_L = 33
T_DESK_R = 34
T_CHAIR_UP = 35
T_CHAIR_DOWN = 36
T_CONF_TL = 37
T_CONF_TM = 38
T_CONF_TR = 39
T_CONF_BL = 40
T_CONF_BM = 41
T_CONF_BR = 42
T_SOFA_L = 43
T_SOFA_R = 44
T_COFFEE_TABLE = 45
T_SOFA_M = 46
T_ARMCHAIR_R = 47
T_ARMCHAIR_L = 48

# Row 3: Props, Interactive Objects & Plants (49..64)
T_MONITOR = 49
T_PLANT_BASE = 50
T_PLANT_CANOPY = 51
T_BOOKSHELF_B = 52
T_BOOKSHELF_T = 53
T_WHITEBOARD = 54
T_TV_SCREEN = 55
T_PORTAL_PAD = 56
T_COFFEE_BAR = 57
T_LAMP_POST = 58
T_BEANBAG = 59
T_PODIUM = 60
T_WORKSHOP_CHAIR = 61
T_BISTRO_TABLE = 62
T_COUNTER_EXT = 63
T_COLLISION = 64

# Row 4: Extra Cozy Details (65..80)
T_SMALL_PLANT = 65
T_SIDE_TABLE = 66
T_WATER_COOLER = 67
T_CHAIR_LEFT = 68
T_CHAIR_RIGHT = 69
T_SOFA_UP_L = 70
T_SOFA_UP_R = 71
T_WALL_CLOCK = 72
T_DOORMAT = 73
T_COFFEE_L = 74
T_COFFEE_R = 75


# =============================================================================
# TILESET ART GENERATION
# =============================================================================
def draw_rug_base(c, ox, oy):
    """Draw warm terracotta woven rug pattern on a 32x32 tile."""
    base = (212, 126, 86, 255)
    light = (224, 145, 104, 255)
    dark = (186, 102, 66, 255)
    cream = (242, 224, 198, 255)
    c.rect(ox, oy, 32, 32, base)
    # Subtle woven warp/weft texture
    for y in range(0, 32, 2):
        for x in range(0, 32, 4):
            c.set_px(ox + x + ((y // 2) % 2) * 2, oy + y, light)
            c.set_px(ox + ((x + 1 + ((y // 2) % 2) * 2) % 32), oy + y, dark)
    # Subtle geometric kilim diamond motif in center
    for d in range(5):
        c.set_px(ox + 16 - d, oy + 11 + d, cream)
        c.set_px(ox + 16 + d, oy + 11 + d, cream)
        c.set_px(ox + 16 - d, oy + 21 - d, cream)
        c.set_px(ox + 16 + d, oy + 21 - d, cream)
    c.rect(ox + 15, oy + 15, 3, 3, (162, 82, 54, 255))
    c.set_px(ox + 16, oy + 16, cream)


def draw_wood_plank_bg(c, ox, oy, tones, seam_col, hi_col):
    """Cozy multi-tone staggered wood floorboards with soft seams (no noisy dots)."""
    plank_h = 8
    joints = [14, 26, 8, 20]
    soft_seam = mix(tones[0], seam_col, 0.58)
    for row in range(4):
        py = oy + row * plank_h
        t1 = tones[row % len(tones)]
        t2 = tones[(row + 1) % len(tones)]
        jx = joints[row]
        c.rect(ox, py, jx, plank_h, t1)
        c.rect(ox + jx, py, 32 - jx, plank_h, t2)
        # Soft top highlight along plank edge
        c.hline(ox, py + 1, 32, mix(t1, hi_col, 0.28))
        # Subtle wood grain streaks
        g1 = (jx + 5) % 24
        g2 = (jx + 17) % 22
        c.hline(ox + g1, py + 3, 6, mix(t1, seam_col, 0.22))
        c.hline(ox + g2, py + 5, 5, mix(t2, seam_col, 0.18))
        # Soft horizontal & vertical seams
        c.hline(ox, py, 32, soft_seam)
        c.vline(ox + jx, py, plank_h, soft_seam)


def draw_leaf_cluster(c, cx, cy, r, dark, mid, light, outline=INK):
    """Draw a crisp pixel-art foliage cluster with outline and sunlit top-left highlight."""
    c.circle(cx, cy, r + 1, outline)
    c.circle(cx, cy, r, dark)
    c.circle(cx - 1, cy - 1, max(1, r - 1), mid)
    if r >= 4:
        c.circle(cx - 2, cy - 2, max(1, r - 3), light)
        c.set_px(cx - 2, cy - 2, shade(light, 1.12))


def generate_tileset():
    c = Canvas(512, 256, (0, 0, 0, 0))

    # -------------------------------------------------------------------------
    # ROW 0: FLOORS & RUGS (1..16)
    # -------------------------------------------------------------------------

    # 1: Honey Oak Wood Floor (warm, inviting, subtle seams)
    ox, oy = tile_origin(T_WOOD_FLOOR)
    draw_wood_plank_bg(
        c,
        ox,
        oy,
        tones=[(217, 179, 130, 255), (210, 171, 122, 255), (222, 185, 137, 255)],
        seam_col=(182, 141, 95, 255),
        hi_col=(242, 214, 172, 255),
    )

    # 2: Warm Oatmeal Office Carpet (soft woven plush)
    ox, oy = tile_origin(T_CARPET_GRAY)
    c.rect(ox, oy, 32, 32, (224, 220, 212, 255))
    for y in range(0, 32, 2):
        for x in range(0, 32, 4):
            off = 2 if (y // 2) % 2 else 0
            c.set_px(ox + (x + off) % 32, oy + y, (214, 209, 200, 255))
            c.set_px(ox + (x + off + 1) % 32, oy + y + 1, (232, 229, 222, 255))

    # 3: Dusty Slate-Blue Meeting Carpet
    ox, oy = tile_origin(T_CARPET_BLUE)
    c.rect(ox, oy, 32, 32, (168, 190, 214, 255))
    for y in range(0, 32, 4):
        for x in range(0, 32, 4):
            c.set_px(ox + x + ((y // 4) % 2) * 2, oy + y, (154, 177, 202, 255))
            c.set_px(ox + (x + 1) % 32, oy + y + 2, (182, 202, 224, 255))

    # 4: Warm Terracotta Woven Rug (seamless center)
    ox, oy = tile_origin(T_RUG_WARM)
    draw_rug_base(c, ox, oy)

    # 5: Warm Terrazzo Hallway
    ox, oy = tile_origin(T_TERRAZZO)
    c.rect(ox, oy, 32, 32, (238, 235, 228, 255))
    c.hline(ox, oy, 32, (226, 222, 214, 255))
    c.vline(ox, oy, 32, (226, 222, 214, 255))
    chips = [
        (5, 6, 2, 2, (194, 140, 118, 255)),
        (18, 4, 3, 2, (152, 166, 178, 255)),
        (26, 11, 2, 2, (218, 184, 114, 255)),
        (11, 15, 2, 3, (148, 174, 158, 255)),
        (23, 21, 3, 2, (194, 140, 118, 255)),
        (6, 25, 2, 2, (152, 166, 178, 255)),
        (16, 27, 2, 2, (218, 184, 114, 255)),
    ]
    for cx, cy, cw, ch, col in chips:
        c.rect(ox + cx, oy + cy, cw, ch, col)

    # 6: Lush Cozy Courtyard Grass
    ox, oy = tile_origin(T_GRASS)
    c.rect(ox, oy, 32, 32, (118, 184, 108, 255))
    for gx, gy in [(4, 6), (14, 3), (25, 9), (8, 17), (20, 21), (27, 26), (11, 27)]:
        c.rect(ox + gx, oy + gy, 1, 3, (92, 156, 84, 255))
        c.rect(ox + gx + 1, oy + gy + 1, 1, 2, (142, 206, 126, 255))
    # Tiny daisy
    c.set_px(ox + 22, oy + 12, (255, 250, 235, 255))
    c.set_px(ox + 23, oy + 11, (255, 250, 235, 255))
    c.set_px(ox + 21, oy + 11, (255, 250, 235, 255))
    c.set_px(ox + 22, oy + 10, (255, 250, 235, 255))
    c.set_px(ox + 22, oy + 11, (245, 202, 78, 255))

    # 7: Soft Sage-Green Quiet Zone Carpet (soothing plush, no harsh stripes!)
    ox, oy = tile_origin(T_CARPET_GREEN)
    c.rect(ox, oy, 32, 32, (170, 204, 184, 255))
    for y in range(0, 32, 4):
        for x in range(0, 32, 4):
            off = 2 if (y // 4) % 2 else 0
            c.set_px(ox + (x + off) % 32, oy + y, (156, 192, 171, 255))
            c.set_px(ox + (x + off + 1) % 32, oy + y + 2, (184, 216, 196, 255))

    # 8: Warm Walnut Stage / Workshop Deck Floor (NO ugly black squares!)
    ox, oy = tile_origin(T_STAGE_FLOOR)
    draw_wood_plank_bg(
        c,
        ox,
        oy,
        tones=[(158, 112, 76, 255), (148, 103, 68, 255), (166, 120, 82, 255)],
        seam_col=(118, 78, 49, 255),
        hi_col=(194, 148, 108, 255),
    )

    # 9..16: Seamless Woven Rug Border & Corner Tiles (placed on top of wood floor in furniture_below OR floor!)
    # Draw transparent outside edges with soft shadow + braided fringe on left/right!
    rug_specs = [
        (T_RUG_TL, True, False, True, False),
        (T_RUG_T, False, False, True, False),
        (T_RUG_TR, False, True, True, False),
        (T_RUG_L, True, False, False, False),
        (T_RUG_R, False, True, False, False),
        (T_RUG_BL, True, False, False, True),
        (T_RUG_B, False, False, False, True),
        (T_RUG_BR, False, True, False, True),
    ]
    rug_trim = (158, 76, 48, 255)
    rug_cream = (242, 224, 198, 255)
    fringe = (232, 214, 186, 255)
    for gid, is_l, is_r, is_t, is_b in rug_specs:
        ox, oy = tile_origin(gid)
        # First fill wood underneath so it can be placed directly on the floor layer!
        draw_wood_plank_bg(
            c,
            ox,
            oy,
            tones=[(217, 179, 130, 255), (210, 171, 122, 255), (222, 185, 137, 255)],
            seam_col=(182, 141, 95, 255),
            hi_col=(242, 214, 172, 255),
        )
        rx0 = 4 if is_l else 0
        rx1 = 28 if is_r else 32
        ry0 = 3 if is_t else 0
        ry1 = 29 if is_b else 32
        # Drop shadow under rug edge
        if is_b:
            c.rect(ox + rx0, oy + ry1, rx1 - rx0, 2, SHADOW_SOFT)
        if is_r:
            c.rect(ox + rx1, oy + ry0 + 1, 2, ry1 - ry0, SHADOW_SOFT)
        # Woven rug body
        tmp = Canvas(32, 32)
        draw_rug_base(tmp, 0, 0)
        for py in range(ry0, ry1):
            for px in range(rx0, rx1):
                c.set_px(ox + px, oy + py, tmp.get_px(px, py))
        # Trim border & cream accent line
        if is_t:
            c.rect(ox + rx0, oy + ry0, rx1 - rx0, 2, rug_trim)
            c.hline(ox + rx0 + (2 if is_l else 0), oy + ry0 + 3, (rx1 - rx0) - (2 if is_l else 0) - (2 if is_r else 0), rug_cream)
        if is_b:
            c.rect(ox + rx0, oy + ry1 - 2, rx1 - rx0, 2, rug_trim)
            c.hline(ox + rx0 + (2 if is_l else 0), oy + ry1 - 4, (rx1 - rx0) - (2 if is_l else 0) - (2 if is_r else 0), rug_cream)
        if is_l:
            c.rect(ox + rx0, oy + ry0, 2, ry1 - ry0, rug_trim)
            c.vline(ox + rx0 + 3, oy + ry0 + (3 if is_t else 0), (ry1 - ry0) - (3 if is_t else 0) - (3 if is_b else 0), rug_cream)
            # Braided fringe tassels along left edge
            for fy in range(ry0 + 2, ry1 - 1, 3):
                c.hline(ox + rx0 - 3, oy + fy, 3, fringe)
                c.set_px(ox + rx0 - 3, oy + fy + 1, SHADOW_SOFT)
        if is_r:
            c.rect(ox + rx1 - 2, oy + ry0, 2, ry1 - ry0, rug_trim)
            c.vline(ox + rx1 - 4, oy + ry0 + (3 if is_t else 0), (ry1 - ry0) - (3 if is_t else 0) - (3 if is_b else 0), rug_cream)
            for fy in range(ry0 + 2, ry1 - 1, 3):
                c.hline(ox + rx1, oy + fy, 3, fringe)
                c.set_px(ox + rx1 + 2, oy + fy + 1, SHADOW_SOFT)

    # -------------------------------------------------------------------------
    # ROW 1: WALLS, WINDOWS, DOORS & ARCHITECTURAL DECOR (17..32)
    # -------------------------------------------------------------------------

    # 17: Wall Top Cap (deep warm charcoal architectural cap with bevel)
    ox, oy = tile_origin(T_WALL_TOP)
    c.rect(ox, oy, 32, 32, (46, 52, 70, 255))
    c.hline(ox, oy, 32, (32, 36, 50, 255))
    c.hline(ox, oy + 1, 32, (64, 72, 94, 255))
    c.hline(ox, oy + 29, 32, (64, 72, 94, 255))
    c.rect(ox, oy + 30, 32, 2, (30, 34, 48, 255))

    # 18: Wall Face (3/4 cozy warm plaster with crown cap + oak wainscoting + baseboard)
    ox, oy = tile_origin(T_WALL_FACE)
    # Top wall cap edge
    c.rect(ox, oy, 32, 6, (46, 52, 70, 255))
    c.hline(ox, oy, 32, (32, 36, 50, 255))
    c.hline(ox, oy + 5, 32, (68, 76, 98, 255))
    c.hline(ox, oy + 6, 32, INK)
    # Warm cream plaster mid-wall
    c.rect(ox, oy + 7, 32, 16, (222, 215, 204, 255))
    c.hline(ox, oy + 7, 32, (200, 192, 180, 255))  # top shadow from cap
    # Subtle plaster grain
    for px, py in [(5, 11), (19, 14), (27, 10), (11, 18)]:
        c.set_px(ox + px, oy + py, (212, 204, 192, 255))
    # Oak wainscoting & baseboard
    c.hline(ox, oy + 23, 32, (162, 126, 92, 255))
    c.rect(ox, oy + 24, 32, 6, (132, 98, 70, 255))
    for wx in range(4, 32, 8):
        c.vline(ox + wx, oy + 24, 6, (116, 84, 58, 255))
    c.hline(ox, oy + 30, 32, (86, 62, 46, 255))
    c.hline(ox, oy + 31, 32, INK)

    # 19: Modern Matte-Black Framed Glass Office Partition
    ox, oy = tile_origin(T_GLASS_WALL)
    # Soft floor shadow under glass rail
    c.rect(ox, oy + 24, 32, 4, SHADOW_SOFT)
    # Top & bottom matte charcoal aluminum frame
    c.rect(ox, oy + 4, 32, 3, (46, 54, 70, 255))
    c.hline(ox, oy + 4, 32, (74, 86, 108, 255))
    c.hline(ox, oy + 7, 32, INK)
    # Translucent sky-tinted glass pane
    c.rect(ox, oy + 8, 32, 14, (148, 212, 248, 138))
    # Crisp diagonal light reflection streaks
    for i in range(10):
        c.set_px(ox + 5 + i, oy + 18 - i, (236, 248, 255, 170))
        c.set_px(ox + 6 + i, oy + 18 - i, (236, 248, 255, 110))
    for i in range(6):
        c.set_px(ox + 20 + i, oy + 16 - i, (236, 248, 255, 140))
    # Subtle vertical mullion seam
    c.vline(ox + 15, oy + 8, 14, (86, 108, 134, 165))
    # Bottom aluminum kick-rail
    c.rect(ox, oy + 22, 32, 3, (46, 54, 70, 255))
    c.hline(ox, oy + 22, 32, (82, 94, 118, 255))
    c.hline(ox, oy + 25, 32, INK)

    # 20: Sunlit Daylight Window Wall (plaster + recessed modern window)
    ox, oy = tile_origin(T_WINDOW_WALL)
    c.blit_from(c, *tile_origin(T_WALL_FACE), 32, 32, ox, oy)
    # Window outer dark frame
    c.rect(ox + 3, oy + 8, 26, 16, INK)
    c.rect(ox + 4, oy + 9, 24, 14, (74, 84, 104, 255))
    # Sky gradient inside window
    for wy in range(11):
        sky = mix((146, 212, 252, 255), (218, 242, 255, 255), wy / 10.0)
        c.hline(ox + 5, oy + 10 + wy, 22, sky)
    # Soft cloud & distant tree tops
    c.rect(ox + 8, oy + 12, 6, 2, (252, 253, 255, 255))
    c.rect(ox + 10, oy + 11, 3, 1, (252, 253, 255, 255))
    c.rect(ox + 19, oy + 17, 7, 4, (112, 174, 126, 255))
    c.rect(ox + 21, oy + 16, 4, 2, (132, 194, 142, 255))
    # Center mullion & glass glint
    c.vline(ox + 16, oy + 10, 11, (64, 74, 92, 255))
    c.line(ox + 7, oy + 18, oy * 0 + ox + 12, oy + 13, (255, 255, 255, 160))
    # Warm wooden window sill
    c.rect(ox + 2, oy + 22, 28, 3, (176, 134, 94, 255))
    c.hline(ox + 2, oy + 22, 28, (206, 166, 124, 255))
    c.hline(ox + 2, oy + 25, 28, SHADOW_SOFT)

    # 21: Warm Exposed Terracotta Loft Brick Wall
    ox, oy = tile_origin(T_BRICK_WALL)
    # Top charcoal cap
    c.rect(ox, oy, 32, 5, (46, 52, 70, 255))
    c.hline(ox, oy, 32, (32, 36, 50, 255))
    c.hline(ox, oy + 4, 32, (68, 76, 98, 255))
    c.hline(ox, oy + 5, 32, INK)
    # Warm cream mortar fill
    c.rect(ox, oy + 6, 32, 20, (194, 166, 148, 255))
    brick_tones = [
        (166, 86, 68, 255),
        (152, 76, 60, 255),
        (178, 96, 76, 255),
        (144, 70, 56, 255),
    ]
    # 4 staggered brick courses
    for row in range(4):
        by = oy + 6 + row * 5
        shift = 5 if row % 2 else 0
        for col_i in range(4):
            bx0 = (col_i * 10 - shift)
            for px in range(max(0, bx0), min(32, bx0 + 9)):
                col = brick_tones[(row * 3 + col_i) % len(brick_tones)]
                c.rect(ox + px, by + 1, 1, 4, col)
                c.set_px(ox + px, by + 1, shade(col, 1.09))
                c.set_px(ox + px, by + 4, shade(col, 0.88))
    # Dark wood loft baseboard
    c.hline(ox, oy + 26, 32, (132, 92, 64, 255))
    c.rect(ox, oy + 27, 32, 4, (104, 72, 50, 255))
    c.hline(ox, oy + 31, 32, INK)

    # 22: Door Frame (jambs + threshold)
    ox, oy = tile_origin(T_DOOR_FRAME)
    c.rect(ox, oy + 22, 4, 10, (118, 82, 56, 255))
    c.vline(ox + 3, oy + 22, 10, (148, 106, 74, 255))
    c.rect(ox + 28, oy + 22, 4, 10, (118, 82, 56, 255))
    c.vline(ox + 28, oy + 22, 10, (148, 106, 74, 255))

    # 23: Door Lintel (furniture_above — bridges top of doorway at same tile row as glass wall)
    ox, oy = tile_origin(T_DOOR_LINTEL)
    c.rect(ox, oy + 2, 32, 6, (124, 86, 58, 245))
    c.hline(ox, oy + 2, 32, INK)
    c.hline(ox, oy + 3, 32, (162, 118, 82, 245))
    c.hline(ox, oy + 7, 32, (38, 30, 48, 235))
    c.rect(ox, oy + 8, 32, 2, SHADOW_SOFT)

    # 24: Brick Industrial Loft Window
    ox, oy = tile_origin(T_BRICK_WINDOW)
    c.blit_from(c, *tile_origin(T_BRICK_WALL), 32, 32, ox, oy)
    c.rect(ox + 3, oy + 7, 26, 18, INK)
    c.rect(ox + 4, oy + 8, 24, 16, (50, 56, 70, 255))
    for wy in range(12):
        sky = mix((136, 202, 246, 255), (222, 240, 252, 255), wy / 11.0)
        c.hline(ox + 5, oy + 9 + wy, 22, sky)
    # Warm golden sunlight glow + mullions
    c.rect(ox + 6, oy + 17, 8, 4, (116, 170, 122, 255))
    c.rect(ox + 18, oy + 18, 8, 3, (104, 158, 114, 255))
    c.vline(ox + 12, oy + 9, 12, (46, 52, 66, 255))
    c.vline(ox + 20, oy + 9, 12, (46, 52, 66, 255))
    c.hline(ox + 5, oy + 15, 22, (46, 52, 66, 255))
    c.line(ox + 6, oy + 14, ox + 10, oy + 10, (255, 255, 255, 165))
    c.rect(ox + 2, oy + 22, 28, 3, (124, 86, 60, 255))
    c.hline(ox + 2, oy + 22, 28, (158, 114, 82, 255))

    # 25: Acoustic Slatted Wood Accent Wall
    ox, oy = tile_origin(T_WOOD_WALL)
    c.rect(ox, oy, 32, 6, (46, 52, 70, 255))
    c.hline(ox, oy, 32, (32, 36, 50, 255))
    c.hline(ox, oy + 5, 32, (68, 76, 98, 255))
    c.hline(ox, oy + 6, 32, INK)
    # Dark acoustic felt backing + vertical warm oak slats
    c.rect(ox, oy + 7, 32, 20, (54, 46, 44, 255))
    for sx in range(1, 32, 4):
        c.rect(ox + sx, oy + 7, 3, 20, (186, 138, 92, 255))
        c.vline(ox + sx, oy + 7, 20, (206, 158, 110, 255))
        c.vline(ox + sx + 2, oy + 7, 20, (152, 108, 68, 255))
    c.rect(ox, oy + 27, 32, 4, (74, 58, 48, 255))
    c.hline(ox, oy + 31, 32, INK)

    # 26: Vertical Interior Partition Wall (clean top-down thick wall)
    ox, oy = tile_origin(T_WALL_V_MID)
    c.rect(ox + 6, oy, 20, 32, (46, 52, 70, 255))
    c.vline(ox + 6, oy, 32, INK)
    c.vline(ox + 25, oy, 32, INK)
    c.vline(ox + 7, oy, 32, (68, 76, 98, 255))
    c.vline(ox + 24, oy, 32, (34, 38, 54, 255))
    # Subtle drop shadow to the right
    c.rect(ox + 26, oy, 3, 32, SHADOW_SOFT)

    # 27: Vertical Interior Partition Wall Endcap (bottom cap showing plaster face)
    ox, oy = tile_origin(T_WALL_V_END)
    c.rect(ox + 6, oy, 20, 14, (46, 52, 70, 255))
    c.vline(ox + 6, oy, 14, INK)
    c.vline(ox + 25, oy, 14, INK)
    c.vline(ox + 7, oy, 14, (68, 76, 98, 255))
    c.hline(ox + 6, oy + 14, 20, INK)
    # Front endcap plaster + baseboard
    c.rect(ox + 6, oy + 15, 20, 11, (216, 208, 196, 255))
    c.rect(ox + 6, oy + 26, 20, 4, (124, 92, 66, 255))
    c.vline(ox + 6, oy + 15, 15, INK)
    c.vline(ox + 25, oy + 15, 15, INK)
    c.hline(ox + 6, oy + 30, 20, INK)
    c.rect(ox + 7, oy + 31, 20, 1, SHADOW_MED)
    c.rect(ox + 26, oy, 3, 30, SHADOW_SOFT)

    # 28: Outer Side Wall Left (clean architectural cap flush with room interior)
    ox, oy = tile_origin(T_WALL_SIDE_L)
    c.rect(ox, oy, 32, 32, (46, 52, 70, 255))
    c.vline(ox + 30, oy, 32, (68, 76, 98, 255))
    c.vline(ox + 31, oy, 32, INK)

    # 29: Outer Side Wall Right
    ox, oy = tile_origin(T_WALL_SIDE_R)
    c.rect(ox, oy, 32, 32, (46, 52, 70, 255))
    c.vline(ox + 1, oy, 32, (68, 76, 98, 255))
    c.vline(ox, oy, 32, INK)

    # 30: Soft Ambient Floor Shadow (placed on floor row immediately below north walls)
    ox, oy = tile_origin(T_FLOOR_SHADOW)
    c.rect(ox, oy, 32, 3, (28, 22, 40, 56))
    c.rect(ox, oy + 3, 32, 3, (28, 22, 40, 28))
    c.rect(ox, oy + 6, 32, 2, (28, 22, 40, 12))

    # 31: Framed Landscape Painting (hangs cleanly on north wall)
    ox, oy = tile_origin(T_WALL_ART_1)
    c.rect(ox + 6, oy + 9, 20, 14, SHADOW_MED)
    c.rect(ox + 5, oy + 8, 20, 14, (132, 88, 56, 255))
    c.border(ox + 5, oy + 8, 20, 14, INK, 1)
    # Mini sunset mountain art inside frame
    c.rect(ox + 7, oy + 10, 16, 10, (246, 198, 146, 255))
    c.rect(ox + 7, oy + 10, 16, 4, (238, 152, 128, 255))
    c.circle(ox + 18, oy + 13, 2, (255, 240, 192, 255))
    # Mountains
    for mx in range(16):
        mh = max(0, 5 - abs(mx - 5))
        if mh > 0:
            c.vline(ox + 7 + mx, oy + 20 - mh, mh, (86, 98, 128, 255))
        mh2 = max(0, 4 - abs(mx - 12))
        if mh2 > 0:
            c.vline(ox + 7 + mx, oy + 20 - mh2, mh2, (64, 78, 106, 255))

    # 32: Framed Botanical Art + Tiny Floating Shelf
    ox, oy = tile_origin(T_WALL_ART_2)
    c.rect(ox + 8, oy + 8, 16, 14, SHADOW_MED)
    c.rect(ox + 7, oy + 7, 16, 14, (244, 239, 228, 255))
    c.border(ox + 7, oy + 7, 16, 14, (124, 84, 54, 255), 2)
    c.border(ox + 7, oy + 7, 16, 14, INK, 1)
    # Botanical leaf art
    c.line(ox + 15, oy + 18, ox + 15, oy + 11, (68, 128, 86, 255))
    c.rect(ox + 12, oy + 13, 3, 2, (88, 156, 102, 255))
    c.rect(ox + 16, oy + 12, 3, 2, (88, 156, 102, 255))
    c.rect(ox + 13, oy + 15, 2, 2, (74, 138, 92, 255))

    # -------------------------------------------------------------------------
    # ROW 2: CORE FURNITURE (33..48)
    # -------------------------------------------------------------------------

    # 33-34: Cozy Modern Oak Desk (Left: Laptop + Keyboard; Right: Notebook + Steaming Mug)
    desk_top = (202, 154, 106, 255)
    desk_hi = (224, 178, 130, 255)
    desk_front = (166, 118, 76, 255)
    desk_leg = (58, 66, 84, 255)

    # 33: Desk Left
    ox, oy = tile_origin(T_DESK_L)
    c.rect(ox + 3, oy + 25, 29, 5, SHADOW_SOFT)
    # Metal legs
    c.rect(ox + 4, oy + 23, 4, 7, desk_leg)
    c.border(ox + 4, oy + 23, 4, 7, INK, 1)
    # Desk front apron
    c.rect(ox + 2, oy + 19, 30, 6, desk_front)
    c.hline(ox + 2, oy + 24, 30, INK)
    c.vline(ox + 2, oy + 4, 21, INK)
    # Desktop surface
    c.rect(ox + 3, oy + 4, 29, 16, desk_top)
    c.hline(ox + 2, oy + 3, 30, INK)
    c.hline(ox + 3, oy + 4, 29, desk_hi)
    c.hline(ox + 3, oy + 19, 29, (180, 132, 86, 255))
    # Sleek wide monitor/laptop on desk
    c.rect(ox + 11, oy + 5, 16, 10, (44, 52, 68, 255))
    c.border(ox + 11, oy + 5, 16, 10, INK, 1)
    c.rect(ox + 13, oy + 7, 12, 6, (108, 198, 246, 255))
    c.rect(ox + 14, oy + 8, 5, 2, (206, 238, 255, 255))
    c.rect(ox + 14, oy + 11, 8, 1, (64, 146, 206, 255))
    # Stand + mini keyboard
    c.rect(ox + 17, oy + 15, 4, 2, (74, 84, 104, 255))
    c.rect(ox + 12, oy + 17, 12, 2, (226, 232, 240, 255))
    c.hline(ox + 12, oy + 18, 12, (164, 174, 190, 255))
    # Mousepad & mouse
    c.rect(ox + 26, oy + 16, 4, 3, (64, 74, 96, 255))
    c.rect(ox + 27, oy + 16, 2, 2, (226, 232, 240, 255))

    # 34: Desk Right
    ox, oy = tile_origin(T_DESK_R)
    c.rect(ox, oy + 25, 29, 5, SHADOW_SOFT)
    # Drawer pedestal / leg on right
    c.rect(ox + 19, oy + 21, 9, 9, (148, 104, 68, 255))
    c.border(ox + 19, oy + 21, 9, 9, INK, 1)
    c.hline(ox + 21, oy + 25, 5, (214, 178, 134, 255))
    # Desk front apron
    c.rect(ox, oy + 19, 30, 6, desk_front)
    c.hline(ox, oy + 24, 30, INK)
    c.vline(ox + 29, oy + 4, 21, INK)
    # Desktop surface
    c.rect(ox, oy + 4, 29, 16, desk_top)
    c.hline(ox, oy + 3, 30, INK)
    c.hline(ox, oy + 4, 29, desk_hi)
    c.hline(ox, oy + 19, 29, (180, 132, 86, 255))
    # Open notebook & pen
    c.rect(ox + 4, oy + 9, 10, 8, (248, 244, 234, 255))
    c.border(ox + 4, oy + 9, 10, 8, (142, 124, 106, 255), 1)
    c.vline(ox + 9, oy + 10, 6, (194, 184, 172, 255))
    c.hline(ox + 6, oy + 12, 2, (124, 140, 166, 255))
    c.hline(ox + 10, oy + 12, 3, (124, 140, 166, 255))
    c.hline(ox + 10, oy + 14, 2, (124, 140, 166, 255))
    # Steaming terracotta coffee mug
    c.rect(ox + 19, oy + 9, 6, 6, (238, 232, 222, 255))
    c.border(ox + 19, oy + 9, 6, 6, INK, 1)
    c.rect(ox + 20, oy + 10, 4, 2, (112, 68, 44, 255))
    c.set_px(ox + 25, oy + 11, INK)
    c.set_px(ox + 25, oy + 12, INK)
    c.set_px(ox + 21, oy + 7, (255, 255, 255, 170))
    c.set_px(ox + 22, oy + 6, (255, 255, 255, 130))

    # 35: Ergonomic Office Chair Facing UP (seen from behind)
    ox, oy = tile_origin(T_CHAIR_UP)
    c.ellipse(ox + 16, oy + 26, 8, 3, SHADOW_SOFT)
    # 5-star caster wheels
    c.rect(ox + 10, oy + 24, 12, 2, (62, 70, 86, 255))
    c.rect(ox + 15, oy + 21, 2, 6, (50, 56, 70, 255))
    # Seat cushion
    c.rounded_rect(ox + 9, oy + 11, 14, 11, (76, 112, 162, 255), INK)
    c.rect(ox + 11, oy + 12, 10, 3, (98, 136, 186, 255))
    # Armrests
    c.rect(ox + 7, oy + 13, 3, 8, (54, 62, 78, 255))
    c.border(ox + 7, oy + 13, 3, 8, INK, 1)
    c.rect(ox + 22, oy + 13, 3, 8, (54, 62, 78, 255))
    c.border(ox + 22, oy + 13, 3, 8, INK, 1)
    # Curved backrest (bottom side because facing UP)
    c.rounded_rect(ox + 8, oy + 17, 16, 7, (56, 86, 134, 255), INK)
    c.hline(ox + 10, oy + 18, 12, (88, 124, 176, 255))

    # 36: Ergonomic Office Chair Facing DOWN (seen from front)
    ox, oy = tile_origin(T_CHAIR_DOWN)
    c.ellipse(ox + 16, oy + 26, 8, 3, SHADOW_SOFT)
    c.rect(ox + 10, oy + 24, 12, 2, (62, 70, 86, 255))
    c.rect(ox + 15, oy + 21, 2, 6, (50, 56, 70, 255))
    # Backrest at top
    c.rounded_rect(ox + 8, oy + 6, 16, 9, (56, 86, 134, 255), INK)
    c.hline(ox + 10, oy + 7, 12, (88, 124, 176, 255))
    # Seat cushion
    c.rounded_rect(ox + 9, oy + 14, 14, 9, (76, 112, 162, 255), INK)
    c.rect(ox + 11, oy + 15, 10, 4, (98, 136, 186, 255))
    # Armrests
    c.rect(ox + 7, oy + 12, 3, 8, (54, 62, 78, 255))
    c.border(ox + 7, oy + 12, 3, 8, INK, 1)
    c.rect(ox + 22, oy + 12, 3, 8, (54, 62, 78, 255))
    c.border(ox + 22, oy + 12, 3, 8, INK, 1)

    # 37..42: Seamless 3x2 Modern Oak & Cream Conference Table
    conf_surface = (238, 232, 220, 255)
    conf_trim = (188, 142, 96, 255)
    conf_trim_hi = (212, 168, 120, 255)
    conf_apron = (146, 104, 66, 255)
    conf_specs = [
        (T_CONF_TL, True, False, True, False),
        (T_CONF_TM, False, False, True, False),
        (T_CONF_TR, False, True, True, False),
        (T_CONF_BL, True, False, False, True),
        (T_CONF_BM, False, False, False, True),
        (T_CONF_BR, False, True, False, True),
    ]
    for gid, is_l, is_r, is_t, is_b in conf_specs:
        ox, oy = tile_origin(gid)
        x0 = 3 if is_l else 0
        x1 = 29 if is_r else 32
        y0 = 4 if is_t else 0
        y1 = 24 if is_b else 32
        if is_b:
            c.rect(ox + x0, oy + 26, x1 - x0, 4, SHADOW_SOFT)
            # Legs on bottom corners
            if is_l:
                c.rect(ox + 6, oy + 24, 4, 6, (58, 66, 84, 255))
                c.border(ox + 6, oy + 24, 4, 6, INK, 1)
            if is_r:
                c.rect(ox + 22, oy + 24, 4, 6, (58, 66, 84, 255))
                c.border(ox + 22, oy + 24, 4, 6, INK, 1)
            # Front wood apron
            c.rect(ox + x0, oy + 22, x1 - x0, 5, conf_apron)
            c.hline(ox + x0, oy + 26, x1 - x0, INK)
        # Main tabletop fill
        c.rect(ox + x0, oy + y0, x1 - x0, y1 - y0, conf_surface)
        # Warm oak outer wood border trim
        if is_t:
            c.rect(ox + x0, oy + y0, x1 - x0, 3, conf_trim)
            c.hline(ox + x0, oy + y0 + 1, x1 - x0, conf_trim_hi)
            c.hline(ox + x0, oy + y0, x1 - x0, INK)
        if is_b:
            c.rect(ox + x0, oy + y1 - 2, x1 - x0, 2, conf_trim)
        if is_l:
            c.rect(ox + x0, oy + y0, 3, y1 - y0, conf_trim)
            c.vline(ox + x0, oy + y0, (27 if is_b else 32) - y0, INK)
        if is_r:
            c.rect(ox + x1 - 3, oy + y0, 3, y1 - y0, conf_trim)
            c.vline(ox + x1 - 1, oy + y0, (27 if is_b else 32) - y0, INK)
        # Recessed center cable strip & cozy props in middle tiles
        if gid == T_CONF_TM:
            c.rect(ox + 4, oy + 24, 24, 5, (72, 82, 98, 255))
            c.border(ox + 4, oy + 24, 24, 5, (148, 158, 174, 255), 1)
            # Tiny succulent pot in center
            c.circle(ox + 16, oy + 16, 4, (212, 134, 96, 255))
            c.circle(ox + 16, oy + 15, 3, (78, 162, 96, 255))
            c.set_px(ox + 15, oy + 14, (132, 212, 134, 255))
        elif gid == T_CONF_BM:
            c.rect(ox + 6, oy + 6, 8, 7, (252, 250, 244, 255))
            c.border(ox + 6, oy + 6, 8, 7, (170, 178, 190, 255), 1)
            c.hline(ox + 8, oy + 9, 4, (124, 156, 206, 255))
            c.circle(ox + 22, oy + 10, 3, (252, 250, 244, 255))
            c.circle(ox + 22, oy + 10, 2, (112, 72, 46, 255))

    # 43-44 & 46: Plush Mid-Century Teal Sofa (Left, Right, Middle)
    sofa_main = (66, 128, 146, 255)
    sofa_hi = (94, 158, 174, 255)
    sofa_dark = (44, 94, 112, 255)
    sofa_deep = (34, 74, 90, 255)

    def draw_sofa_part(gid, is_l, is_r, pillow_col=None):
        ox, oy = tile_origin(gid)
        x0 = 2 if is_l else 0
        x1 = 30 if is_r else 32
        # Soft drop shadow
        c.rect(ox + x0, oy + 26, x1 - x0, 4, SHADOW_SOFT)
        # Tapered oak legs
        if is_l:
            c.rect(ox + 4, oy + 25, 3, 4, (138, 94, 58, 255))
            c.border(ox + 4, oy + 25, 3, 4, INK, 1)
        if is_r:
            c.rect(ox + 25, oy + 25, 3, 4, (138, 94, 58, 255))
            c.border(ox + 25, oy + 25, 3, 4, INK, 1)
        # Backrest (top)
        c.rect(ox + x0, oy + 4, x1 - x0, 10, sofa_dark)
        c.hline(ox + x0, oy + 4, x1 - x0, INK)
        c.hline(ox + x0, oy + 5, x1 - x0, sofa_hi)
        c.hline(ox + x0, oy + 13, x1 - x0, sofa_deep)
        # Plush seat cushion
        c.rect(ox + x0, oy + 14, x1 - x0, 11, sofa_main)
        c.hline(ox + x0, oy + 15, x1 - x0, sofa_hi)
        c.rect(ox + x0, oy + 23, x1 - x0, 3, sofa_dark)
        c.hline(ox + x0, oy + 26, x1 - x0, INK)
        # Cushion seam
        if is_l:
            c.vline(ox + 31, oy + 14, 10, sofa_deep)
        elif is_r:
            c.vline(ox, oy + 14, 10, sofa_deep)
        else:
            c.vline(ox, oy + 14, 10, sofa_deep)
            c.vline(ox + 31, oy + 14, 10, sofa_deep)
        # Thick rounded armrests
        if is_l:
            c.rect(ox + 2, oy + 5, 6, 21, sofa_dark)
            c.rect(ox + 3, oy + 6, 4, 18, sofa_main)
            c.vline(ox + 3, oy + 6, 17, sofa_hi)
            c.vline(ox + 2, oy + 4, 23, INK)
            c.vline(ox + 8, oy + 9, 14, sofa_deep)
        if is_r:
            c.rect(ox + 24, oy + 5, 6, 21, sofa_dark)
            c.rect(ox + 25, oy + 6, 4, 18, sofa_main)
            c.vline(ox + 25, oy + 6, 17, sofa_hi)
            c.vline(ox + 29, oy + 4, 23, INK)
            c.vline(ox + 23, oy + 9, 14, sofa_deep)
        # Cozy accent throw pillow
        if pillow_col is not None:
            px = ox + 10 if is_l else ox + 14
            c.rounded_rect(px, oy + 10, 8, 7, pillow_col, INK)
            c.rect(px + 2, oy + 11, 4, 2, shade(pillow_col, 1.15))

    draw_sofa_part(T_SOFA_L, True, False, (226, 142, 92, 255))
    draw_sofa_part(T_SOFA_R, False, True, (240, 214, 162, 255))
    draw_sofa_part(T_SOFA_M, False, False, None)

    # 45: Mid-Century Walnut Coffee Table (with art books + teacup)
    ox, oy = tile_origin(T_COFFEE_TABLE)
    c.rect(ox + 3, oy + 24, 26, 5, SHADOW_SOFT)
    # Tapered legs
    c.rect(ox + 5, oy + 22, 3, 6, (98, 62, 38, 255))
    c.rect(ox + 24, oy + 22, 3, 6, (98, 62, 38, 255))
    # Table body
    c.rounded_rect(ox + 2, oy + 6, 28, 18, (148, 96, 58, 255), INK)
    c.rect(ox + 4, oy + 7, 24, 12, (168, 114, 72, 255))
    c.hline(ox + 4, oy + 7, 24, (192, 138, 92, 255))
    c.hline(ox + 4, oy + 20, 24, (116, 72, 42, 255))
    # Stack of two colorful art books
    c.rect(ox + 6, oy + 10, 9, 7, (76, 136, 124, 255))
    c.border(ox + 6, oy + 10, 9, 7, INK, 1)
    c.rect(ox + 8, oy + 12, 5, 3, (242, 232, 212, 255))
    # Warm teacup & saucer
    c.circle(ox + 21, oy + 13, 3, (244, 238, 228, 255))
    c.circle(ox + 21, oy + 13, 2, (124, 78, 48, 255))

    # 47: Cozy Mustard Lounge Armchair Facing Right
    ox, oy = tile_origin(T_ARMCHAIR_R)
    arm_m = (214, 158, 68, 255)
    arm_hi = (234, 184, 96, 255)
    arm_d = (176, 122, 46, 255)
    c.ellipse(ox + 16, oy + 26, 10, 4, SHADOW_SOFT)
    c.rounded_rect(ox + 5, oy + 6, 21, 20, arm_m, INK)
    # Left backrest (thick)
    c.rect(ox + 6, oy + 7, 7, 18, arm_d)
    c.vline(ox + 7, oy + 8, 16, arm_hi)
    # Top & bottom arms
    c.rect(ox + 6, oy + 7, 19, 4, arm_d)
    c.hline(ox + 7, oy + 7, 17, arm_hi)
    c.rect(ox + 6, oy + 21, 19, 4, arm_d)
    # Cushion highlight
    c.rect(ox + 14, oy + 12, 10, 8, arm_hi)
    c.rect(ox + 15, oy + 13, 8, 6, arm_m)

    # 48: Cozy Mustard Lounge Armchair Facing Left (mirror of 47)
    ox, oy = tile_origin(T_ARMCHAIR_L)
    sx, sy = tile_origin(T_ARMCHAIR_R)
    c.copy_region_flipped_h(sx, sy, 32, 32, ox, oy)

    # -------------------------------------------------------------------------
    # ROW 3: PROPS, INTERACTIVE OBJECTS & PLANTS (49..64)
    # -------------------------------------------------------------------------

    # 49: Standalone Monitor on Stand
    ox, oy = tile_origin(T_MONITOR)
    c.ellipse(ox + 16, oy + 24, 7, 2, SHADOW_SOFT)
    c.rect(ox + 13, oy + 18, 6, 5, (72, 82, 100, 255))
    c.rect(ox + 10, oy + 22, 12, 2, (54, 62, 78, 255))
    c.rounded_rect(ox + 5, oy + 5, 22, 14, (42, 50, 66, 255), INK)
    c.rect(ox + 7, oy + 7, 18, 10, (96, 188, 240, 255))
    c.rect(ox + 9, oy + 9, 8, 2, (226, 246, 255, 255))
    c.rect(ox + 9, oy + 12, 12, 2, (62, 142, 198, 255))

    # 50: Lush Potted Plant Base (drawn clipped to isolated 32x32 canvas — zero tile bleed!)
    ox, oy = tile_origin(T_PLANT_BASE)
    pbase = Canvas(32, 32, (0, 0, 0, 0))
    pbase.ellipse(16, 28, 9, 3, SHADOW_MED)
    pbase.rect(10, 18, 12, 10, (186, 102, 64, 255))
    pbase.rect(11, 19, 4, 8, (210, 126, 84, 255))
    pbase.rect(18, 19, 3, 8, (152, 78, 48, 255))
    pbase.border(10, 18, 12, 10, INK, 1)
    pbase.rounded_rect(8, 14, 16, 5, (198, 112, 72, 255), INK)
    pbase.hline(10, 15, 11, (222, 142, 98, 255))
    pbase.rect(11, 14, 10, 2, (74, 50, 38, 255))
    pbase.rect(15, 2, 3, 13, (112, 74, 48, 255))
    pbase.vline(15, 2, 13, (138, 94, 62, 255))
    leaf_d = (42, 114, 66, 255)
    leaf_m = (64, 148, 84, 255)
    leaf_l = (106, 188, 106, 255)
    draw_leaf_cluster(pbase, 10, 9, 5, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pbase, 22, 9, 5, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pbase, 16, 5, 6, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pbase, 12, 2, 5, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pbase, 20, 2, 5, leaf_d, leaf_m, leaf_l)
    c.copy_from_exact(pbase, 0, 0, 32, 32, ox, oy)

    # 51: Lush Potted Plant Canopy (drawn clipped to isolated 32x32 canvas — zero tile bleed!)
    ox, oy = tile_origin(T_PLANT_CANOPY)
    pcan = Canvas(32, 32, (0, 0, 0, 0))
    leaf_l = (114, 196, 112, 255)
    draw_leaf_cluster(pcan, 10, 26, 6, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 22, 26, 6, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 16, 28, 6, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 9, 19, 6, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 23, 19, 6, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 16, 21, 7, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 13, 14, 6, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 19, 15, 5, leaf_d, leaf_m, leaf_l)
    draw_leaf_cluster(pcan, 16, 11, 5, leaf_d, leaf_m, leaf_l)
    c.copy_from_exact(pcan, 0, 0, 32, 32, ox, oy)

    # 52: Tall Walnut Bookshelf Bottom (connects seamlessly to T_BOOKSHELF_T above)
    ox, oy = tile_origin(T_BOOKSHELF_B)
    wood_d = (112, 72, 46, 255)
    wood_m = (146, 98, 64, 255)
    wood_hi = (176, 124, 84, 255)
    shelf_bg = (68, 44, 32, 255)
    c.rect(ox + 3, oy + 28, 26, 3, SHADOW_MED)
    c.rect(ox + 2, oy, 28, 29, wood_m)
    c.vline(ox + 2, oy, 29, INK)
    c.vline(ox + 29, oy, 29, INK)
    c.hline(ox + 2, oy + 28, 28, INK)
    c.rect(ox + 4, oy, 24, 25, shelf_bg)
    # Two book shelves
    book_pal = [
        (206, 86, 78, 255),
        (74, 134, 182, 255),
        (224, 174, 78, 255),
        (86, 154, 114, 255),
        (232, 224, 206, 255),
        (146, 98, 168, 255),
    ]
    for shelf_y, seed in [(11, 0), (23, 3)]:
        bx = ox + 5
        i = 0
        while bx < ox + 26:
            bw = 3 if i % 3 else 4
            bh = 8 + ((i + seed) % 3)
            if bx + bw > ox + 27:
                bw = ox + 27 - bx
            col = book_pal[(i + seed) % len(book_pal)]
            c.rect(bx, oy + shelf_y - bh, bw, bh, col)
            c.vline(bx, oy + shelf_y - bh, bh, shade(col, 1.12))
            c.vline(bx + bw - 1, oy + shelf_y - bh, bh, shade(col, 0.78))
            c.hline(bx, oy + shelf_y - bh + 2, bw, (248, 242, 228, 170))
            bx += bw + 1
            i += 1
        # Shelf plank
        c.rect(ox + 3, oy + shelf_y, 26, 2, wood_hi)
        c.hline(ox + 3, oy + shelf_y + 2, 26, wood_d)
    # Bottom plinth
    c.rect(ox + 3, oy + 25, 26, 3, wood_d)

    # 53: Tall Walnut Bookshelf Top (furniture_above — connects seamlessly at y=31!)
    ox, oy = tile_origin(T_BOOKSHELF_T)
    c.rect(ox + 2, oy + 8, 28, 24, wood_m)
    c.hline(ox + 2, oy + 8, 28, INK)
    c.hline(ox + 3, oy + 9, 26, wood_hi)
    c.vline(ox + 2, oy + 8, 24, INK)
    c.vline(ox + 29, oy + 8, 24, INK)
    c.rect(ox + 4, oy + 12, 24, 20, shelf_bg)
    # Top shelf books + cute trailing ivy plant on roof
    bx = ox + 5
    for i in range(6):
        bw = 3
        bh = 9 + (i % 2)
        col = book_pal[(i + 2) % len(book_pal)]
        c.rect(bx, oy + 29 - bh, bw, bh, col)
        c.vline(bx, oy + 29 - bh, bh, shade(col, 1.12))
        bx += 4
    c.rect(ox + 3, oy + 29, 26, 2, wood_hi)
    c.hline(ox + 3, oy + 31, 26, wood_d)
    # Small potted trailing plant sitting on top of bookshelf
    c.rect(ox + 20, oy + 4, 6, 5, (216, 134, 92, 255))
    c.border(ox + 20, oy + 4, 6, 5, INK, 1)
    draw_leaf_cluster(c, ox + 23, oy + 4, 3, (46, 122, 70, 255), (76, 164, 94, 255), (122, 204, 120, 255))
    # Trailing vine pixels
    c.rect(ox + 26, oy + 8, 2, 4, (64, 148, 84, 255))
    c.rect(ox + 27, oy + 12, 2, 3, (86, 174, 98, 255))

    # 54: Sleek Office Whiteboard (with sticky notes, diagram & markers)
    ox, oy = tile_origin(T_WHITEBOARD)
    c.rect(ox + 3, oy + 25, 26, 4, SHADOW_SOFT)
    # Rolling stand legs
    c.rect(ox + 6, oy + 22, 2, 6, (74, 84, 102, 255))
    c.rect(ox + 24, oy + 22, 2, 6, (74, 84, 102, 255))
    c.hline(ox + 5, oy + 27, 4, INK)
    c.hline(ox + 23, oy + 27, 4, INK)
    # Aluminum frame + crisp white surface
    c.rounded_rect(ox + 2, oy + 3, 28, 20, (248, 250, 252, 255), INK)
    c.border(ox + 3, oy + 4, 26, 18, (148, 160, 178, 255), 1)
    # Colorful sticky notes
    c.rect(ox + 6, oy + 7, 5, 5, (254, 224, 112, 255))
    c.rect(ox + 12, oy + 7, 5, 5, (252, 168, 188, 255))
    c.rect(ox + 6, oy + 13, 5, 4, (148, 232, 198, 255))
    # Mini flowchart sketch on right
    c.rect(ox + 19, oy + 8, 6, 4, (96, 165, 250, 255))
    c.hline(ox + 20, oy + 14, 5, (100, 116, 139, 255))
    c.hline(ox + 20, oy + 16, 4, (100, 116, 139, 255))
    # Marker tray
    c.rect(ox + 6, oy + 21, 20, 2, (112, 124, 144, 255))
    c.rect(ox + 9, oy + 20, 3, 1, (239, 68, 68, 255))
    c.rect(ox + 14, oy + 20, 3, 1, (59, 130, 246, 255))
    c.rect(ox + 19, oy + 20, 3, 1, (16, 185, 129, 255))

    # 55: Presentation TV Screen on Console
    ox, oy = tile_origin(T_TV_SCREEN)
    c.rect(ox + 4, oy + 25, 24, 4, SHADOW_SOFT)
    # Console stand
    c.rect(ox + 13, oy + 21, 6, 5, (54, 62, 78, 255))
    c.rect(ox + 8, oy + 25, 16, 3, (74, 84, 102, 255))
    c.border(ox + 8, oy + 25, 16, 3, INK, 1)
    # Matte black bezel
    c.rounded_rect(ox + 2, oy + 3, 28, 19, (32, 38, 52, 255), INK)
    # Rich presentation slide display
    c.rect(ox + 4, oy + 5, 24, 14, (44, 56, 98, 255))
    c.rect(ox + 4, oy + 5, 24, 3, (79, 70, 229, 255))
    # Stylized chart bars on slide
    c.rect(ox + 7, oy + 13, 3, 4, (56, 189, 248, 255))
    c.rect(ox + 11, oy + 11, 3, 6, (52, 211, 153, 255))
    c.rect(ox + 15, oy + 9, 3, 8, (251, 191, 36, 255))
    c.hline(ox + 20, oy + 10, 6, (226, 232, 240, 255))
    c.hline(ox + 20, oy + 12, 5, (148, 163, 184, 255))
    c.hline(ox + 20, oy + 14, 6, (148, 163, 184, 255))
    # Tiny green power LED
    c.set_px(ox + 26, oy + 20, (52, 211, 153, 255))

    # 56: Glowing Portal Pad
    ox, oy = tile_origin(T_PORTAL_PAD)
    c.ellipse(ox + 16, oy + 17, 13, 11, (48, 42, 74, 220))
    c.ellipse(ox + 16, oy + 16, 12, 10, (98, 74, 182, 220))
    c.ellipse(ox + 16, oy + 16, 9, 7, (139, 92, 246, 235))
    c.ellipse(ox + 16, oy + 16, 6, 4, (196, 181, 253, 245))
    c.ellipse(ox + 16, oy + 16, 3, 2, (245, 243, 255, 255))
    # Sparkle pixels
    for sx, sy in [(7, 11), (25, 12), (10, 22), (23, 21)]:
        c.set_px(ox + sx, oy + sy, (233, 213, 255, 255))

    # 57: Cozy Cafe Espresso Bar Counter
    ox, oy = tile_origin(T_COFFEE_BAR)
    c.rect(ox + 1, oy + 26, 30, 4, SHADOW_SOFT)
    # Dark wood counter front
    c.rect(ox + 1, oy + 18, 30, 10, (98, 64, 44, 255))
    c.border(ox + 1, oy + 18, 30, 10, INK, 1)
    for vx in range(5, 28, 6):
        c.vline(ox + vx, oy + 19, 8, (80, 50, 34, 255))
    # Butcher block top
    c.rect(ox + 1, oy + 4, 30, 15, (206, 162, 118, 255))
    c.border(ox + 1, oy + 4, 30, 15, INK, 1)
    c.hline(ox + 2, oy + 5, 28, (226, 184, 138, 255))
    # Chrome espresso machine (left)
    c.rect(ox + 4, oy + 5, 11, 10, (186, 196, 210, 255))
    c.border(ox + 4, oy + 5, 11, 10, INK, 1)
    c.rect(ox + 5, oy + 6, 9, 3, (226, 234, 244, 255))
    c.rect(ox + 6, oy + 10, 7, 4, (54, 62, 78, 255))
    c.rect(ox + 8, oy + 11, 3, 3, (244, 238, 228, 255))  # cup brewing
    c.set_px(ox + 12, oy + 7, (239, 68, 68, 255))
    # Stacked ceramic mugs & coffee beans jar (right)
    c.rect(ox + 18, oy + 7, 5, 5, (248, 244, 236, 255))
    c.border(ox + 18, oy + 7, 5, 5, INK, 1)
    c.rect(ox + 24, oy + 8, 5, 6, (132, 84, 52, 255))
    c.border(ox + 24, oy + 8, 5, 6, INK, 1)
    c.hline(ox + 25, oy + 7, 3, (214, 174, 120, 255))

    # 58: Warm Mid-Century Floor Lamp (with golden ambient light pool!)
    ox, oy = tile_origin(T_LAMP_POST)
    # Soft warm ambient glow on floor
    c.ellipse(ox + 16, oy + 20, 13, 10, (254, 230, 148, 52))
    c.ellipse(ox + 16, oy + 20, 9, 7, (254, 238, 172, 68))
    # Brass base & slender pole
    c.ellipse(ox + 16, oy + 26, 5, 2, (166, 130, 58, 255))
    c.rect(ox + 15, oy + 14, 2, 12, (196, 158, 72, 255))
    c.vline(ox + 14, oy + 14, 12, INK)
    # Pleated cream lamp shade (warm glowing)
    c.rounded_rect(ox + 9, oy + 4, 14, 11, (254, 242, 198, 255), INK)
    c.rect(ox + 10, oy + 5, 12, 3, (255, 250, 228, 255))
    c.rect(ox + 10, oy + 11, 12, 3, (246, 206, 116, 255))
    c.vline(ox + 13, oy + 5, 9, (238, 212, 148, 255))
    c.vline(ox + 18, oy + 5, 9, (238, 212, 148, 255))

    # 59: Cozy Coral/Terracotta Beanbag
    ox, oy = tile_origin(T_BEANBAG)
    c.ellipse(ox + 16, oy + 25, 11, 4, SHADOW_SOFT)
    c.ellipse(ox + 16, oy + 17, 11, 10, INK)
    c.ellipse(ox + 16, oy + 17, 10, 9, (216, 98, 86, 255))
    c.ellipse(ox + 15, oy + 15, 8, 7, (232, 120, 106, 255))
    c.ellipse(ox + 14, oy + 13, 4, 3, (246, 154, 138, 255))
    # Center seat crease
    c.hline(ox + 13, oy + 18, 6, (182, 74, 66, 255))

    # 60: Workshop Speaker Podium (walnut + mic + laptop)
    ox, oy = tile_origin(T_PODIUM)
    c.rect(ox + 6, oy + 25, 20, 4, SHADOW_SOFT)
    c.rect(ox + 7, oy + 12, 18, 15, (132, 86, 54, 255))
    c.border(ox + 7, oy + 12, 18, 15, INK, 1)
    c.rect(ox + 9, oy + 15, 14, 9, (112, 70, 44, 255))
    # Slanted top surface
    c.rounded_rect(ox + 5, oy + 5, 22, 9, (176, 124, 80, 255), INK)
    c.hline(ox + 7, oy + 6, 18, (202, 152, 106, 255))
    # Laptop & gooseneck mic
    c.rect(ox + 10, oy + 7, 10, 5, (204, 214, 226, 255))
    c.border(ox + 10, oy + 7, 10, 5, (74, 84, 102, 255), 1)
    c.line(ox + 22, oy + 8, ox + 20, oy + 4, INK)
    c.set_px(ox + 19, oy + 4, (54, 62, 78, 255))

    # 61: Cozy Seminar / Workshop Chair Facing Up
    ox, oy = tile_origin(T_WORKSHOP_CHAIR)
    c.ellipse(ox + 16, oy + 25, 7, 3, SHADOW_SOFT)
    # Wooden legs
    c.rect(ox + 10, oy + 22, 2, 5, (124, 84, 54, 255))
    c.rect(ox + 20, oy + 22, 2, 5, (124, 84, 54, 255))
    # Seat cushion (warm sage/olive)
    c.rounded_rect(ox + 9, oy + 10, 14, 11, (108, 148, 122, 255), INK)
    c.rect(ox + 11, oy + 11, 10, 3, (132, 174, 146, 255))
    # Curved oak backrest at bottom (since facing UP toward stage)
    c.rounded_rect(ox + 8, oy + 17, 16, 6, (168, 118, 76, 255), INK)
    c.hline(ox + 10, oy + 18, 12, (196, 148, 104, 255))

    # 62: Round Cafe Bistro Table (with coffee cups & croissant!)
    ox, oy = tile_origin(T_BISTRO_TABLE)
    c.ellipse(ox + 16, oy + 25, 10, 4, SHADOW_SOFT)
    c.rect(ox + 15, oy + 20, 2, 7, (54, 62, 78, 255))
    c.ellipse(ox + 16, oy + 26, 5, 2, (54, 62, 78, 255))
    # Round oak tabletop
    c.ellipse(ox + 16, oy + 14, 12, 10, INK)
    c.ellipse(ox + 16, oy + 15, 11, 9, (158, 110, 68, 255))
    c.ellipse(ox + 16, oy + 13, 11, 8, (206, 158, 108, 255))
    c.ellipse(ox + 15, oy + 12, 9, 6, (220, 174, 124, 255))
    # Two little coffee cups + golden croissant
    c.circle(ox + 11, oy + 12, 2, (248, 244, 236, 255))
    c.set_px(ox + 11, oy + 12, (112, 68, 44, 255))
    c.circle(ox + 20, oy + 15, 2, (248, 244, 236, 255))
    c.set_px(ox + 20, oy + 15, (112, 68, 44, 255))
    c.rect(ox + 15, oy + 10, 4, 2, (226, 166, 74, 255))

    # 63: Matching Coffee Bar Side Counter (pastry display + tea)
    ox, oy = tile_origin(T_COUNTER_EXT)
    c.rect(ox + 1, oy + 26, 30, 4, SHADOW_SOFT)
    c.rect(ox + 1, oy + 18, 30, 10, (98, 64, 44, 255))
    c.border(ox + 1, oy + 18, 30, 10, INK, 1)
    for vx in range(5, 28, 6):
        c.vline(ox + vx, oy + 19, 8, (80, 50, 34, 255))
    c.rect(ox + 1, oy + 4, 30, 15, (206, 162, 118, 255))
    c.border(ox + 1, oy + 4, 30, 15, INK, 1)
    c.hline(ox + 2, oy + 5, 28, (226, 184, 138, 255))
    # Glass pastry dome with cupcakes/croissants
    c.rounded_rect(ox + 4, oy + 6, 13, 10, (214, 236, 248, 210), INK)
    c.rect(ox + 6, oy + 11, 3, 3, (222, 152, 76, 255))
    c.rect(ox + 11, oy + 11, 3, 3, (238, 132, 146, 255))
    c.hline(ox + 6, oy + 7, 5, (255, 255, 255, 190))
    # Matcha tin & napkins
    c.rect(ox + 20, oy + 8, 5, 6, (94, 158, 106, 255))
    c.border(ox + 20, oy + 8, 5, 6, INK, 1)
    c.rect(ox + 26, oy + 10, 3, 5, (248, 244, 236, 255))

    # 64: Collision debug marker (invisible in game)
    ox, oy = tile_origin(T_COLLISION)
    c.rect(ox + 2, oy + 2, 28, 28, (239, 68, 68, 120))

    # -------------------------------------------------------------------------
    # ROW 4: EXTRA COZY DETAILS (65..80)
    # -------------------------------------------------------------------------

    # 65: Cute Single-Tile Potted Snake Plant (cream ceramic pot)
    ox, oy = tile_origin(T_SMALL_PLANT)
    c.ellipse(ox + 16, oy + 27, 7, 3, SHADOW_SOFT)
    c.rounded_rect(ox + 10, oy + 16, 12, 11, (238, 232, 218, 255), INK)
    c.rect(ox + 11, oy + 17, 4, 8, (250, 246, 236, 255))
    c.hline(ox + 11, oy + 20, 10, (196, 142, 108, 255))
    # Upright variegated leaves
    c.rect(ox + 12, oy + 7, 3, 10, (54, 134, 78, 255))
    c.vline(ox + 12, oy + 7, 10, (124, 198, 116, 255))
    c.rect(ox + 16, oy + 5, 3, 12, (46, 118, 68, 255))
    c.vline(ox + 17, oy + 5, 12, (94, 178, 98, 255))
    c.rect(ox + 19, oy + 9, 2, 8, (64, 148, 84, 255))

    # 66: Round Side Table with Cozy Desk Lamp
    ox, oy = tile_origin(T_SIDE_TABLE)
    c.ellipse(ox + 16, oy + 18, 12, 9, (254, 228, 152, 42))
    c.ellipse(ox + 16, oy + 26, 8, 3, SHADOW_SOFT)
    c.ellipse(ox + 16, oy + 18, 9, 7, INK)
    c.ellipse(ox + 16, oy + 18, 8, 6, (164, 112, 70, 255))
    c.ellipse(ox + 16, oy + 17, 7, 5, (192, 138, 92, 255))
    # Little table lamp
    c.rect(ox + 14, oy + 13, 4, 5, (234, 228, 214, 255))
    c.rounded_rect(ox + 11, oy + 6, 10, 8, (254, 238, 186, 255), INK)
    c.hline(ox + 12, oy + 7, 8, (255, 250, 224, 255))

    # 67: Office Water Cooler
    ox, oy = tile_origin(T_WATER_COOLER)
    c.rect(ox + 8, oy + 26, 16, 4, SHADOW_SOFT)
    c.rounded_rect(ox + 9, oy + 13, 14, 14, (232, 236, 242, 255), INK)
    c.rect(ox + 11, oy + 16, 10, 4, (74, 84, 102, 255))
    c.set_px(ox + 13, oy + 17, (239, 68, 68, 255))
    c.set_px(ox + 18, oy + 17, (56, 189, 248, 255))
    # Blue water jug on top
    c.rounded_rect(ox + 10, oy + 4, 12, 10, (125, 206, 248, 235), INK)
    c.rect(ox + 12, oy + 6, 3, 6, (198, 238, 255, 240))

    # 68: Cafe/Office Chair Facing Left (tucked slightly closer to left edge for bistro tables)
    ox, oy = tile_origin(T_CHAIR_LEFT)
    c.ellipse(ox + 12, oy + 25, 7, 3, SHADOW_SOFT)
    c.rounded_rect(ox + 5, oy + 10, 12, 12, (168, 118, 76, 255), INK)
    c.rect(ox + 6, oy + 11, 8, 10, (196, 148, 104, 255))
    c.rect(ox + 15, oy + 8, 4, 16, (138, 92, 56, 255))
    c.border(ox + 15, oy + 8, 4, 16, INK, 1)

    # 69: Cafe/Office Chair Facing Right
    ox, oy = tile_origin(T_CHAIR_RIGHT)
    sx, sy = tile_origin(T_CHAIR_LEFT)
    c.copy_region_flipped_h(sx, sy, 32, 32, ox, oy)

    # 70-71: Plush Teal Sofa Facing UP (seen from behind, facing coffee table!)
    for gid, is_l in [(T_SOFA_UP_L, True), (T_SOFA_UP_R, False)]:
        ox, oy = tile_origin(gid)
        x0 = 2 if is_l else 0
        x1 = 30 if not is_l else 32
        c.rect(ox + x0, oy + 26, x1 - x0, 4, SHADOW_SOFT)
        # Seat visible at top
        c.rect(ox + x0, oy + 5, x1 - x0, 11, sofa_main)
        c.hline(ox + x0, oy + 4, x1 - x0, INK)
        c.hline(ox + x0, oy + 6, x1 - x0, sofa_hi)
        # Tall backrest at bottom
        c.rect(ox + x0, oy + 14, x1 - x0, 12, sofa_dark)
        c.hline(ox + x0, oy + 14, x1 - x0, sofa_hi)
        c.hline(ox + x0, oy + 26, x1 - x0, INK)
        if is_l:
            c.rect(ox + 2, oy + 5, 5, 21, sofa_dark)
            c.vline(ox + 2, oy + 4, 23, INK)
        else:
            c.rect(ox + 25, oy + 5, 5, 21, sofa_dark)
            c.vline(ox + 29, oy + 4, 23, INK)

    # 72: Minimalist Round Wall Clock
    ox, oy = tile_origin(T_WALL_CLOCK)
    c.circle(ox + 16, oy + 15, 7, SHADOW_SOFT)
    c.circle(ox + 16, oy + 14, 7, INK)
    c.circle(ox + 16, oy + 14, 6, (158, 110, 72, 255))
    c.circle(ox + 16, oy + 14, 5, (248, 244, 234, 255))
    c.vline(ox + 16, oy + 11, 4, INK)
    c.hline(ox + 16, oy + 14, 3, (196, 84, 72, 255))

    # 73: Cozy Woven Doormat
    ox, oy = tile_origin(T_DOORMAT)
    c.rounded_rect(ox + 4, oy + 8, 24, 16, (176, 134, 88, 255), (124, 88, 54, 255))
    c.border(ox + 6, oy + 10, 20, 12, (214, 178, 132, 255), 1)

    # 74-75: Wide 2-Tile Mid-Century Walnut Coffee Table (Left + Right)
    # 74: Left half (art books + coaster)
    ox, oy = tile_origin(T_COFFEE_L)
    c.rect(ox + 4, oy + 24, 28, 4, SHADOW_SOFT)
    c.rect(ox + 6, oy + 22, 3, 6, (98, 62, 38, 255))
    c.border(ox + 6, oy + 22, 3, 6, INK, 1)
    c.rect(ox + 3, oy + 19, 29, 5, (124, 78, 46, 255))
    c.hline(ox + 3, oy + 23, 29, INK)
    c.vline(ox + 3, oy + 6, 18, INK)
    c.rect(ox + 4, oy + 7, 28, 13, (168, 114, 72, 255))
    c.hline(ox + 3, oy + 6, 29, INK)
    c.hline(ox + 4, oy + 7, 28, (194, 140, 94, 255))
    # Stacked art books
    c.rect(ox + 9, oy + 10, 11, 7, (76, 136, 124, 255))
    c.border(ox + 9, oy + 10, 11, 7, INK, 1)
    c.rect(ox + 11, oy + 12, 7, 3, (242, 232, 212, 255))
    # Tiny succulent
    c.circle(ox + 26, oy + 13, 3, (238, 232, 222, 255))
    c.circle(ox + 26, oy + 12, 2, (82, 166, 98, 255))

    # 75: Right half (wooden tray + two teacups)
    ox, oy = tile_origin(T_COFFEE_R)
    c.rect(ox, oy + 24, 28, 4, SHADOW_SOFT)
    c.rect(ox + 23, oy + 22, 3, 6, (98, 62, 38, 255))
    c.border(ox + 23, oy + 22, 3, 6, INK, 1)
    c.rect(ox, oy + 19, 29, 5, (124, 78, 46, 255))
    c.hline(ox, oy + 23, 29, INK)
    c.vline(ox + 28, oy + 6, 18, INK)
    c.rect(ox, oy + 7, 28, 13, (168, 114, 72, 255))
    c.hline(ox, oy + 6, 29, INK)
    c.hline(ox, oy + 7, 28, (194, 140, 94, 255))
    # Serving tray with 2 ceramic teacups
    c.rect(ox + 6, oy + 9, 15, 9, (198, 154, 108, 255))
    c.border(ox + 6, oy + 9, 15, 9, (118, 76, 46, 255), 1)
    c.circle(ox + 10, oy + 13, 2, (248, 244, 236, 255))
    c.set_px(ox + 10, oy + 13, (112, 68, 44, 255))
    c.circle(ox + 17, oy + 13, 2, (248, 244, 236, 255))
    c.set_px(ox + 17, oy + 13, (112, 68, 44, 255))

    for out_dir in [ASSETS_MAPS, FE_MAPS]:
        write_png(os.path.join(out_dir, "office_tileset.png"), 512, 256, c.buf)
    return c


# =============================================================================
# COZY CHIBI RPG AVATAR SPRITESHEET GENERATOR (128x192, 4x4 of 32x48 frames)
# =============================================================================
def draw_avatar_frame(c, ox, oy, direction, frame_col, spec):
    """Draw a charming 32x48 chibi RPG character with outlines, 3-tone shading & distinct hair/outfit."""
    skin = spec["skin"]
    skin_sh = shade(skin, 0.87)
    skin_hi = shade(skin, 1.06)
    blush = (238, 152, 152, 140)

    hair = spec["hair"]
    hair_sh = shade(hair, 0.74)
    hair_hi = shade(hair, 1.32)

    shirt = spec["shirt"]
    shirt_sh = shade(shirt, 0.78)
    shirt_hi = shade(shirt, 1.16)
    accent = spec["accent"]

    pants = spec["pants"]
    pants_sh = shade(pants, 0.78)
    shoe = spec["shoe"]
    shoe_sole = spec["shoe_sole"]
    style = spec["style"]  # alex, maya, kai, luna, leo, zoe, omar, hana, rio, nina
    hat_col = spec.get("hat", accent)
    hat_sh = shade(hat_col, 0.76)
    hat_hi = shade(hat_col, 1.18)
    long_hair = style in ("maya", "luna", "hana", "zoe")

    # Walking motion offsets (4 frames: 0=idle, 1=stepA, 2=idle, 3=stepB)
    bob = -1 if frame_col in (1, 3) else 0
    stride = 1 if frame_col == 1 else (-1 if frame_col == 3 else 0)

    # Soft elliptical drop shadow under feet
    c.ellipse(ox + 16, oy + 42, 8, 3, (22, 18, 34, 82))

    if direction == "down":
        # --- LEGS & SHOES ---
        ly_l = oy + 34 + (1 if stride == 1 else (-1 if stride == -1 else 0))
        ly_r = oy + 34 + (-1 if stride == 1 else (1 if stride == -1 else 0))

        # Left leg
        c.rect(ox + 11, ly_l, 4, 6, pants)
        c.vline(ox + 11, ly_l, 6, pants_sh)
        c.vline(ox + 10, ly_l, 7, INK)
        c.rect(ox + 10, ly_l + 6, 5, 3, shoe)
        c.hline(ox + 11, ly_l + 8, 4, shoe_sole)
        c.border(ox + 10, ly_l + 5, 6, 4, INK, 1)

        # Right leg
        c.rect(ox + 17, ly_r, 4, 6, pants)
        c.vline(ox + 20, ly_r, 6, pants_sh)
        c.vline(ox + 21, ly_r, 7, INK)
        c.rect(ox + 17, ly_r + 6, 5, 3, shoe)
        c.hline(ox + 17, ly_r + 8, 4, shoe_sole)
        c.border(ox + 16, ly_r + 5, 6, 4, INK, 1)

        # Inner seam between legs
        c.vline(ox + 15, oy + 34, 6, INK)
        c.vline(ox + 16, oy + 34, 6, INK)

        # --- TORSO & ARMS ---
        ty = oy + 23 + bob
        # Arms (swing slightly opposite to legs)
        arm_l_y = ty + 1 + (-stride)
        arm_r_y = ty + 1 + stride
        # Left arm + hand
        c.rounded_rect(ox + 6, arm_l_y, 5, 9, shirt, INK)
        c.vline(ox + 7, arm_l_y + 1, 5, shirt_hi)
        c.rect(ox + 7, arm_l_y + 7, 3, 2, skin)
        c.hline(ox + 7, arm_l_y + 9, 3, INK)
        # Right arm + hand
        c.rounded_rect(ox + 21, arm_r_y, 5, 9, shirt, INK)
        c.vline(ox + 24, arm_r_y + 1, 5, shirt_sh)
        c.rect(ox + 22, arm_r_y + 7, 3, 2, skin)
        c.hline(ox + 22, arm_r_y + 9, 3, INK)

        # Main torso
        c.rounded_rect(ox + 9, ty, 14, 13, shirt, INK)
        c.rect(ox + 10, ty + 1, 12, 3, shirt_hi)
        c.rect(ox + 10, ty + 10, 12, 2, shirt_sh)

        # Outfit-specific details
        if style == "alex":
            # Hoodie collar, white drawstrings, front kangaroo pocket
            c.rect(ox + 13, ty + 1, 6, 2, shirt_sh)
            c.vline(ox + 14, ty + 2, 4, accent)
            c.vline(ox + 17, ty + 2, 4, accent)
            c.rect(ox + 12, ty + 7, 8, 4, shirt_sh)
            c.hline(ox + 13, ty + 7, 6, shirt_hi)
        elif style == "maya":
            # Cardigan over cream inner tee + little buttons
            c.rect(ox + 14, ty + 1, 4, 10, accent)
            c.set_px(ox + 13, ty + 4, shirt_sh)
            c.set_px(ox + 13, ty + 7, shirt_sh)
        elif style == "kai":
            # Zip jacket with crisp collar & dark tee underneath
            c.rect(ox + 14, ty + 1, 4, 10, accent)
            c.vline(ox + 13, ty + 1, 10, shirt_sh)
            c.vline(ox + 18, ty + 1, 10, shirt_sh)
        elif style == "luna":
            # Cozy knit sweater with cream collar & stripe
            c.rect(ox + 12, ty + 1, 8, 2, accent)
            c.hline(ox + 10, ty + 6, 12, accent)
            c.hline(ox + 10, ty + 8, 12, shirt_sh)
        elif style == "leo":
            # Crisp collared polo / varsity with white collar & chest stripe
            c.rect(ox + 12, ty + 1, 8, 2, accent)
            c.rect(ox + 15, ty + 2, 2, 4, accent)
            c.hline(ox + 10, ty + 8, 12, accent)
        elif style == "zoe":
            # Lavender cropped knit with white hem & heart/star emblem
            c.rect(ox + 10, ty + 9, 12, 3, accent)
            c.rect(ox + 15, ty + 4, 2, 2, accent)
            c.hline(ox + 13, ty + 1, 6, shirt_sh)
        elif style == "omar":
            # Open flannel overshirt over white tee + plaid lines
            c.rect(ox + 14, ty + 1, 4, 10, accent)
            c.hline(ox + 10, ty + 5, 4, shirt_sh)
            c.hline(ox + 18, ty + 5, 4, shirt_sh)
            c.hline(ox + 10, ty + 9, 4, shirt_sh)
            c.hline(ox + 18, ty + 9, 4, shirt_sh)
        elif style == "hana":
            # White collared blouse with coral-red vest & ribbon tie
            c.rect(ox + 11, ty + 3, 10, 8, accent)
            c.rect(ox + 13, ty + 1, 6, 3, shirt_hi)
            c.rect(ox + 15, ty + 3, 2, 4, shade(accent, 0.78))
        elif style == "rio":
            # Sleek techwear hoodie with bright cyan chest chevron & drawstrings
            c.hline(ox + 10, ty + 5, 12, accent)
            c.vline(ox + 14, ty + 2, 3, accent)
            c.vline(ox + 17, ty + 2, 3, accent)
            c.rect(ox + 12, ty + 8, 8, 3, shirt_sh)
        elif style == "nina":
            # Denim/terracotta overalls with shoulder straps & brass buttons
            c.rect(ox + 10, ty + 1, 12, 4, accent)
            c.vline(ox + 12, ty + 1, 5, shirt)
            c.vline(ox + 13, ty + 1, 5, shirt)
            c.vline(ox + 18, ty + 1, 5, shirt)
            c.vline(ox + 19, ty + 1, 5, shirt)
            c.set_px(ox + 12, ty + 5, (251, 191, 36, 255))
            c.set_px(ox + 19, ty + 5, (251, 191, 36, 255))
            c.rect(ox + 13, ty + 7, 6, 3, shirt_sh)

        # --- HEAD & FACE ---
        hy = oy + 7 + bob
        # Back hair peeking behind shoulders for longer / twin-puff styles
        if style == "maya":
            c.rounded_rect(ox + 6, hy + 8, 20, 11, hair_sh, INK)
        elif style == "luna":
            c.rounded_rect(ox + 6, hy + 9, 20, 10, hair_sh, INK)
            c.circle(ox + 25, hy + 5, 4, INK)
            c.circle(ox + 25, hy + 5, 3, hair)
            c.set_px(ox + 24, hy + 4, hair_hi)
        elif style == "hana":
            c.rounded_rect(ox + 5, hy + 8, 22, 13, hair_sh, INK)
        elif style == "zoe":
            # Cute twin pigtails on left and right
            c.rounded_rect(ox + 4, hy + 6, 5, 12, hair_sh, INK)
            c.rounded_rect(ox + 23, hy + 6, 5, 12, hair_sh, INK)
            c.rect(ox + 5, hy + 7, 3, 9, hair)
            c.rect(ox + 24, hy + 7, 3, 9, hair)
        elif style == "nina":
            # Adorable dual afro puffs!
            c.circle(ox + 7, hy + 1, 5, INK)
            c.circle(ox + 7, hy + 1, 4, hair)
            c.set_px(ox + 6, hy, hair_hi)
            c.circle(ox + 24, hy + 1, 5, INK)
            c.circle(ox + 24, hy + 1, 4, hair)
            c.set_px(ox + 23, hy, hair_hi)

        # Rounded chibi head
        c.rounded_rect(ox + 7, hy + 2, 18, 15, skin, INK)
        # Subtle chin & cheek shading
        c.hline(ox + 9, hy + 15, 14, skin_sh)
        c.vline(ox + 8, hy + 7, 7, skin_hi)
        c.vline(ox + 23, hy + 7, 7, skin_sh)
        # Cute ears
        c.rect(ox + 6, hy + 9, 2, 4, skin)
        c.vline(ox + 6, hy + 9, 4, INK)
        c.rect(ox + 24, hy + 9, 2, 4, skin_sh)
        c.vline(ox + 25, hy + 9, 4, INK)

        # Expressive eyes with specular catchlight!
        c.rect(ox + 11, hy + 9, 2, 4, INK)
        c.set_px(ox + 11, hy + 9, (255, 255, 255, 255))
        c.rect(ox + 19, hy + 9, 2, 4, INK)
        c.set_px(ox + 19, hy + 9, (255, 255, 255, 255))
        # Soft rosy blush
        c.rect(ox + 9, hy + 12, 2, 1, blush)
        c.rect(ox + 21, hy + 12, 2, 1, blush)
        # Tiny gentle smile
        c.hline(ox + 15, hy + 14, 2, (164, 102, 92, 255))

        # Face accessories (Leo's pixel glasses!)
        if style == "leo":
            frame_col = (44, 52, 74, 255)
            c.border(ox + 9, hy + 8, 6, 6, frame_col, 1)
            c.border(ox + 17, hy + 8, 6, 6, frame_col, 1)
            c.hline(ox + 15, hy + 10, 2, frame_col)

        # --- HAIR (Front & Crown) ---
        if style == "omar":
            # Warm knit beanie sitting snugly over curly edges
            c.rounded_rect(ox + 7, hy - 3, 18, 8, hat_col, INK)
            c.rect(ox + 9, hy - 2, 14, 2, hat_hi)
            c.rect(ox + 7, hy + 3, 18, 3, hat_sh)
            c.hline(ox + 7, hy + 3, 18, INK)
            for rx in range(9, 24, 3):
                c.vline(ox + rx, hy + 4, 2, hat_col)
            c.rect(ox + 8, hy + 6, 3, 2, hair)
            c.rect(ox + 21, hy + 6, 3, 2, hair)
            c.rect(ox + 7, hy + 6, 2, 4, hair_sh)
            c.rect(ox + 23, hy + 6, 2, 4, hair_sh)
        else:
            c.rounded_rect(ox + 7, hy - 1, 18, 8, hair, INK)
            c.rect(ox + 9, hy, 14, 2, hair_hi)
            if style == "alex":
                c.rect(ox + 8, hy + 5, 4, 3, hair)
                c.rect(ox + 12, hy + 5, 5, 2, hair)
                c.rect(ox + 18, hy + 5, 5, 3, hair)
                c.set_px(ox + 15, hy - 2, hair)
                c.set_px(ox + 16, hy - 2, hair_hi)
                c.rect(ox + 7, hy + 5, 2, 5, hair_sh)
                c.rect(ox + 23, hy + 5, 2, 5, hair_sh)
            elif style == "maya":
                c.rect(ox + 8, hy + 5, 16, 3, hair)
                c.set_px(ox + 15, hy + 7, skin)
                c.rect(ox + 7, hy + 6, 3, 9, hair)
                c.rect(ox + 22, hy + 6, 3, 9, hair)
                c.rect(ox + 20, hy + 5, 3, 2, (251, 191, 36, 255))
            elif style == "kai":
                c.rect(ox + 10, hy - 2, 3, 2, hair)
                c.rect(ox + 15, hy - 3, 4, 3, hair)
                c.rect(ox + 20, hy - 2, 3, 2, hair)
                c.hline(ox + 16, hy - 2, 2, hair_hi)
                c.rect(ox + 8, hy + 5, 3, 3, hair)
                c.rect(ox + 21, hy + 5, 3, 3, hair)
                c.rect(ox + 13, hy + 5, 4, 2, hair)
            elif style == "luna":
                c.rect(ox + 8, hy + 5, 6, 3, hair)
                c.rect(ox + 18, hy + 5, 6, 3, hair)
                c.rect(ox + 7, hy + 6, 3, 8, hair)
                c.rect(ox + 22, hy + 6, 3, 8, hair)
            elif style == "leo":
                # Side-swept golden wavy fringe
                c.rect(ox + 8, hy + 5, 9, 3, hair)
                c.rect(ox + 17, hy + 5, 6, 2, hair)
                c.rect(ox + 11, hy - 2, 6, 2, hair)
                c.hline(ox + 12, hy - 1, 4, hair_hi)
                c.rect(ox + 7, hy + 5, 2, 5, hair_sh)
                c.rect(ox + 23, hy + 5, 2, 4, hair_sh)
            elif style == "zoe":
                # Neat bangs + crisp white hairband
                c.rect(ox + 8, hy + 5, 16, 3, hair)
                c.set_px(ox + 13, hy + 7, skin)
                c.set_px(ox + 18, hy + 7, skin)
                c.hline(ox + 8, hy + 2, 16, accent)
                c.hline(ox + 8, hy + 3, 16, shade(accent, 0.88))
            elif style == "hana":
                # Straight hime-cut bangs + crimson headband
                c.rect(ox + 8, hy + 5, 16, 3, hair)
                c.rect(ox + 7, hy + 6, 3, 10, hair)
                c.rect(ox + 22, hy + 6, 3, 10, hair)
                c.hline(ox + 8, hy + 2, 16, accent)
                c.rect(ox + 19, hy + 1, 3, 2, shade(accent, 1.15))
            elif style == "rio":
                # Undercut bangs + cyan over-ear headphones!
                c.rect(ox + 9, hy + 5, 7, 3, hair)
                c.rect(ox + 17, hy + 5, 5, 2, hair)
                # Headphone arch & earcups
                c.hline(ox + 8, hy - 2, 16, (44, 52, 68, 255))
                c.vline(ox + 6, hy + 1, 8, (44, 52, 68, 255))
                c.vline(ox + 25, hy + 1, 8, (44, 52, 68, 255))
                c.rounded_rect(ox + 4, hy + 8, 4, 6, accent, INK)
                c.rounded_rect(ox + 24, hy + 8, 4, 6, accent, INK)
            elif style == "nina":
                # Curly soft hairline framing forehead
                c.rect(ox + 8, hy + 5, 4, 2, hair)
                c.rect(ox + 14, hy + 5, 4, 2, hair)
                c.rect(ox + 20, hy + 5, 4, 2, hair)
                c.rect(ox + 7, hy + 5, 2, 4, hair_sh)
                c.rect(ox + 23, hy + 5, 2, 4, hair_sh)

    elif direction == "up":
        # --- BACK VIEW ---
        ly_l = oy + 34 + (1 if stride == 1 else (-1 if stride == -1 else 0))
        ly_r = oy + 34 + (-1 if stride == 1 else (1 if stride == -1 else 0))

        c.rect(ox + 11, ly_l, 4, 6, pants)
        c.rect(ox + 10, ly_l + 5, 6, 4, shoe)
        c.border(ox + 10, ly_l + 5, 6, 4, INK, 1)
        c.vline(ox + 10, ly_l, 6, INK)

        c.rect(ox + 17, ly_r, 4, 6, pants)
        c.rect(ox + 16, ly_r + 5, 6, 4, shoe)
        c.border(ox + 16, ly_r + 5, 6, 4, INK, 1)
        c.vline(ox + 21, ly_r, 6, INK)
        c.vline(ox + 15, oy + 34, 6, INK)
        c.vline(ox + 16, oy + 34, 6, INK)

        ty = oy + 23 + bob
        # Swinging arms
        c.rounded_rect(ox + 6, ty + 1 + stride, 5, 9, shirt, INK)
        c.rect(ox + 7, ty + 8 + stride, 3, 2, skin_sh)
        c.rounded_rect(ox + 21, ty + 1 - stride, 5, 9, shirt, INK)
        c.rect(ox + 22, ty + 8 - stride, 3, 2, skin_sh)

        # Back torso
        c.rounded_rect(ox + 9, ty, 14, 13, shirt, INK)
        c.rect(ox + 10, ty + 1, 12, 3, shirt_hi)
        c.rect(ox + 10, ty + 10, 12, 2, shirt_sh)
        if style in ("alex", "rio"):
            c.rounded_rect(ox + 11, ty + 1, 10, 5, shirt_sh, INK)
            c.hline(ox + 12, ty + 2, 8, accent if style == "rio" else shirt)
        elif style == "luna":
            c.hline(ox + 10, ty + 6, 12, accent)
        elif style == "hana":
            c.rect(ox + 11, ty + 3, 10, 8, accent)
        elif style == "nina":
            c.rect(ox + 10, ty + 1, 12, 4, accent)
            c.vline(ox + 12, ty + 1, 5, shirt)
            c.vline(ox + 19, ty + 1, 5, shirt)

        # Back of head (full hair)
        hy = oy + 7 + bob
        if style == "zoe":
            c.rounded_rect(ox + 4, hy + 6, 5, 12, hair_sh, INK)
            c.rounded_rect(ox + 23, hy + 6, 5, 12, hair_sh, INK)
            c.rect(ox + 5, hy + 7, 3, 9, hair)
            c.rect(ox + 24, hy + 7, 3, 9, hair)
        elif style == "nina":
            c.circle(ox + 7, hy + 1, 5, INK)
            c.circle(ox + 7, hy + 1, 4, hair)
            c.circle(ox + 24, hy + 1, 5, INK)
            c.circle(ox + 24, hy + 1, 4, hair)

        hair_h = 20 if style == "hana" else (19 if style in ("maya", "luna") else 16)
        c.rounded_rect(ox + 7, hy - 1, 18, hair_h, hair, INK)
        c.rect(ox + 9, hy + 1, 14, 3, hair_hi)
        c.rect(ox + 9, hy + hair_h - 5, 14, 3, hair_sh)
        if style == "kai":
            c.rect(ox + 10, hy - 2, 3, 2, hair)
            c.rect(ox + 15, hy - 3, 4, 3, hair)
            c.rect(ox + 20, hy - 2, 3, 2, hair)
        elif style == "luna":
            c.circle(ox + 24, hy + 5, 4, INK)
            c.circle(ox + 24, hy + 5, 3, hair)
            c.set_px(ox + 23, hy + 4, hair_hi)
        elif style == "omar":
            c.rounded_rect(ox + 7, hy - 3, 18, 9, hat_col, INK)
            c.rect(ox + 9, hy - 2, 14, 2, hat_hi)
            c.rect(ox + 7, hy + 4, 18, 3, hat_sh)
            c.hline(ox + 7, hy + 4, 18, INK)
        elif style in ("zoe", "hana"):
            c.hline(ox + 8, hy + 2, 16, accent)
        elif style == "rio":
            c.hline(ox + 8, hy - 2, 16, (44, 52, 68, 255))
            c.rounded_rect(ox + 4, hy + 8, 4, 6, accent, INK)
            c.rounded_rect(ox + 24, hy + 8, 4, 6, accent, INK)

    elif direction == "left":
        # --- 3/4 SIDE PROFILE FACING LEFT ---
        ty = oy + 23 + bob
        # Back leg (slightly shaded)
        bx_leg = ox + 15 - stride * 2
        c.rect(bx_leg, oy + 34, 4, 6, pants_sh)
        c.border(bx_leg - 1, oy + 39, 6, 4, INK, 1)
        c.rect(bx_leg, oy + 40, 4, 2, shoe)

        # Front leg
        fx_leg = ox + 13 + stride * 2
        c.rect(fx_leg, oy + 34, 5, 6, pants)
        c.vline(fx_leg - 1, oy + 34, 6, INK)
        c.vline(fx_leg + 5, oy + 34, 6, INK)
        c.rounded_rect(fx_leg - 2, oy + 39, 7, 4, shoe, INK)
        c.hline(fx_leg - 1, oy + 41, 5, shoe_sole)

        # Back arm peeking slightly
        c.rounded_rect(ox + 10 - stride * 2, ty + 2, 4, 8, shirt_sh, INK)

        # Side torso
        c.rounded_rect(ox + 10, ty, 12, 13, shirt, INK)
        c.rect(ox + 11, ty + 1, 10, 3, shirt_hi)
        c.rect(ox + 11, ty + 10, 10, 2, shirt_sh)
        if style == "luna":
            c.hline(ox + 11, ty + 6, 10, accent)
        elif style == "rio":
            c.hline(ox + 11, ty + 5, 10, accent)
        elif style == "hana":
            c.rect(ox + 11, ty + 3, 10, 8, accent)
        elif style == "nina":
            c.rect(ox + 11, ty + 1, 10, 4, accent)

        # Front swinging arm
        arm_x = ox + 14 + stride * 2
        c.rounded_rect(arm_x, ty + 2, 5, 9, shirt, INK)
        c.vline(arm_x + 1, ty + 3, 5, shirt_hi)
        c.rect(arm_x + 1, ty + 9, 3, 2, skin)
        c.hline(arm_x + 1, ty + 11, 3, INK)

        # Side head
        hy = oy + 7 + bob
        if style == "nina":
            c.circle(ox + 21, hy + 1, 5, INK)
            c.circle(ox + 21, hy + 1, 4, hair)
            c.set_px(ox + 20, hy, hair_hi)
        c.rounded_rect(ox + 8, hy + 2, 16, 15, skin, INK)
        c.hline(ox + 10, hy + 15, 12, skin_sh)
        # Single expressive eye facing left + catchlight + blush
        c.rect(ox + 11, hy + 9, 2, 4, INK)
        c.set_px(ox + 11, hy + 9, (255, 255, 255, 255))
        c.rect(ox + 10, hy + 12, 2, 1, blush)
        if style == "leo":
            frame_col = (44, 52, 74, 255)
            c.border(ox + 9, hy + 8, 6, 6, frame_col, 1)
            c.hline(ox + 15, hy + 10, 3, frame_col)

        # Unified seamless side hair silhouette
        back_h = 19 if style == "hana" else (18 if long_hair else 13)
        c.rounded_rect(ox + 8, hy - 1, 17, 8, hair, INK)
        c.rounded_rect(ox + 16, hy + 2, 9, back_h, hair, INK)
        c.rect(ox + 9, hy, 15, 6, hair)
        c.rect(ox + 17, hy + 2, 7, back_h - 2, hair)
        c.rect(ox + 10, hy, 12, 2, hair_hi)
        c.rect(ox + 21, hy + 4, 3, back_h - 5, hair_sh)
        c.rect(ox + 8, hy + 4, 5, 3, hair)
        c.rect(ox + 15, hy + 5, 3, 5, hair)
        if not long_hair:
            c.rect(ox + 16, hy + 9, 3, 4, skin)
            c.set_px(ox + 17, hy + 10, skin_sh)
            c.rect(ox + 19, hy + 7, 5, 7, hair)
            c.rect(ox + 21, hy + 7, 3, 7, hair_sh)
        else:
            c.rect(ox + 16, hy + 6, 8, back_h - 6, hair)
            c.rect(ox + 20, hy + 7, 4, back_h - 8, hair_sh)
            c.vline(ox + 15, hy + 7, back_h - 8, hair_sh)

        if style == "kai":
            c.rect(ox + 10, hy - 2, 4, 2, hair)
            c.rect(ox + 15, hy - 3, 4, 3, hair)
            c.hline(ox + 16, hy - 2, 2, hair_hi)
        elif style == "luna":
            c.circle(ox + 25, hy + 5, 4, INK)
            c.circle(ox + 25, hy + 5, 3, hair)
            c.set_px(ox + 24, hy + 4, hair_hi)
        elif style == "maya":
            c.rect(ox + 15, hy + 5, 3, 2, (251, 191, 36, 255))
        elif style == "omar":
            c.rounded_rect(ox + 8, hy - 3, 17, 8, hat_col, INK)
            c.rect(ox + 10, hy - 2, 12, 2, hat_hi)
            c.rect(ox + 8, hy + 3, 17, 3, hat_sh)
            c.hline(ox + 8, hy + 3, 17, INK)
        elif style in ("zoe", "hana"):
            c.hline(ox + 10, hy + 2, 13, accent)
        elif style == "rio":
            c.hline(ox + 13, hy - 2, 6, (44, 52, 68, 255))
            c.vline(ox + 17, hy - 1, 9, (44, 52, 68, 255))
            c.rounded_rect(ox + 15, hy + 8, 5, 6, accent, INK)


def generate_avatar_spritesheet(filename, spec):
    """128x192 sheet: 4 columns (walk frames) x 4 rows (down, left, right, up), 32x48 per frame."""
    c = Canvas(128, 192, (0, 0, 0, 0))
    for col in range(4):
        draw_avatar_frame(c, col * 32, 0 * 48, "down", col, spec)
        draw_avatar_frame(c, col * 32, 1 * 48, "left", col, spec)
        # Row 2 (right) is clean horizontal mirror of Row 1 (left)!
        c.copy_region_flipped_h(col * 32, 1 * 48, 32, 48, col * 32, 2 * 48)
        draw_avatar_frame(c, col * 32, 3 * 48, "up", col, spec)

    for out_dir in [ASSETS_SPRITES, FE_SPRITES]:
        write_png(os.path.join(out_dir, filename), 128, 192, c.buf)


# =============================================================================
# MAP BUILDING & HIGH-QUALITY PIXEL THUMBNAIL RENDERER
# =============================================================================
def empty_grid(w, h, fill=0):
    return [fill] * (w * h)


def set_tile(grid, w, x, y, gid):
    grid[y * w + x] = gid


def fill_rect(grid, w, x, y, rw, rh, gid):
    for py in range(y, y + rh):
        for px in range(x, x + rw):
            grid[py * w + px] = gid


def fill_woven_rug(floor, w, x, y, rw, rh):
    """Paint a cohesive bordered terracotta woven rug onto the floor layer."""
    for py in range(y, y + rh):
        for px in range(x, x + rw):
            is_l = px == x
            is_r = px == x + rw - 1
            is_t = py == y
            is_b = py == y + rh - 1
            if is_t and is_l:
                gid = T_RUG_TL
            elif is_t and is_r:
                gid = T_RUG_TR
            elif is_b and is_l:
                gid = T_RUG_BL
            elif is_b and is_r:
                gid = T_RUG_BR
            elif is_t:
                gid = T_RUG_T
            elif is_b:
                gid = T_RUG_B
            elif is_l:
                gid = T_RUG_L
            elif is_r:
                gid = T_RUG_R
            else:
                gid = T_RUG_WARM
            set_tile(floor, w, px, py, gid)


def make_tiled_map(name, w, h, floor, walls, furn_b, furn_a, collisions, zones, spawns, objects):
    return {
        "compressionlevel": -1,
        "height": h,
        "infinite": False,
        "layers": [
            {"id": 1, "name": "floor", "type": "tilelayer", "visible": True, "opacity": 1, "x": 0, "y": 0, "width": w, "height": h, "data": floor},
            {"id": 2, "name": "walls", "type": "tilelayer", "visible": True, "opacity": 1, "x": 0, "y": 0, "width": w, "height": h, "data": walls},
            {"id": 3, "name": "furniture_below", "type": "tilelayer", "visible": True, "opacity": 1, "x": 0, "y": 0, "width": w, "height": h, "data": furn_b},
            {"id": 4, "name": "furniture_above", "type": "tilelayer", "visible": True, "opacity": 1, "x": 0, "y": 0, "width": w, "height": h, "data": furn_a},
            {"id": 5, "name": "collisions", "type": "tilelayer", "visible": False, "opacity": 0.5, "x": 0, "y": 0, "width": w, "height": h, "data": collisions},
            {"id": 6, "name": "zones", "type": "objectgroup", "visible": True, "opacity": 1, "x": 0, "y": 0, "draworder": "topdown", "objects": zones},
            {"id": 7, "name": "spawns", "type": "objectgroup", "visible": True, "opacity": 1, "x": 0, "y": 0, "draworder": "topdown", "objects": spawns},
            {"id": 8, "name": "objects", "type": "objectgroup", "visible": True, "opacity": 1, "x": 0, "y": 0, "draworder": "topdown", "objects": objects},
        ],
        "nextlayerid": 9,
        "nextobjectid": 50,
        "orientation": "orthogonal",
        "renderorder": "right-down",
        "tiledversion": "1.10.2",
        "tileheight": 32,
        "tilesets": [
            {
                "columns": 16,
                "firstgid": 1,
                "image": "/assets/maps/office_tileset.png",
                "imageheight": 256,
                "imagewidth": 512,
                "margin": 0,
                "name": "office_tileset",
                "spacing": 0,
                "tilecount": 128,
                "tileheight": 32,
                "tilewidth": 32,
            }
        ],
        "tilewidth": 32,
        "type": "map",
        "version": "1.10",
        "width": w,
        "properties": [{"name": "mapName", "type": "string", "value": name}],
    }


def render_map_preview(tileset_canvas, w, h, floor, walls, furn_b, furn_a, factor=4):
    """Render the ACTUAL composite map tiles and downsample for crisp thumbnails & minimaps."""
    full = Canvas(w * 32, h * 32, (24, 28, 40, 255))
    for layer in (floor, walls, furn_b, furn_a):
        for y in range(h):
            for x in range(w):
                gid = layer[y * w + x]
                if gid > 0:
                    sx, sy = tile_origin(gid)
                    full.blit_from(tileset_canvas, sx, sy, 32, 32, x * 32, y * 32)
    return full.downsample(factor) if factor > 1 else full


def place_plant(furn_b, furn_a, coll, w, px, py):
    set_tile(furn_b, w, px, py, T_PLANT_BASE)
    set_tile(coll, w, px, py, T_COLLISION)
    if py > 0:
        set_tile(furn_a, w, px, py - 1, T_PLANT_CANOPY)


def place_bookshelf(furn_b, furn_a, coll, w, bx, by):
    set_tile(furn_b, w, bx, by, T_BOOKSHELF_B)
    set_tile(coll, w, bx, by, T_COLLISION)
    if by > 0:
        set_tile(furn_a, w, bx, by - 1, T_BOOKSHELF_T)


def build_startup_office(tileset_canvas):
    w, h = 32, 24
    floor = empty_grid(w, h, T_CARPET_GRAY)
    walls = empty_grid(w, h, 0)
    furn_b = empty_grid(w, h, 0)
    furn_a = empty_grid(w, h, 0)
    coll = empty_grid(w, h, 0)

    # Hallway terrazzo & lounge honey-oak wood floor + bordered terracotta rug
    fill_rect(floor, w, 1, 10, 30, 4, T_TERRAZZO)
    fill_rect(floor, w, 19, 14, 12, 9, T_WOOD_FLOOR)
    fill_woven_rug(floor, w, 21, 15, 8, 6)

    # Meeting Room A (top-left)
    fill_rect(floor, w, 1, 1, 9, 8, T_CARPET_BLUE)
    # Meeting Room B (top-right)
    fill_rect(floor, w, 21, 1, 10, 8, T_CARPET_BLUE)
    # Quiet Booth 1 (bottom-left)
    fill_rect(floor, w, 1, 15, 7, 8, T_CARPET_GREEN)

    # Outer perimeter walls (clean caps on sides/bottom, windows on north wall)
    for x in range(w):
        set_tile(walls, w, x, 0, T_WINDOW_WALL if x in (3, 7, 13, 17, 23, 28) else T_WALL_FACE)
        set_tile(walls, w, x, h - 1, T_WALL_TOP)
        set_tile(coll, w, x, 0, T_COLLISION)
        set_tile(coll, w, x, h - 1, T_COLLISION)
    for y in range(h):
        set_tile(walls, w, 0, y, T_WALL_SIDE_L)
        set_tile(walls, w, w - 1, y, T_WALL_SIDE_R)
        set_tile(coll, w, 0, y, T_COLLISION)
        set_tile(coll, w, w - 1, y, T_COLLISION)
    set_tile(walls, w, 0, 0, T_WALL_TOP)
    set_tile(walls, w, w - 1, 0, T_WALL_TOP)
    set_tile(walls, w, 0, h - 1, T_WALL_TOP)
    set_tile(walls, w, w - 1, h - 1, T_WALL_TOP)

    # Subtle ambient floor shadows along north wall
    for x in range(1, w - 1):
        set_tile(furn_b, w, x, 1, T_FLOOR_SHADOW)

    # Wall decor on north wall
    set_tile(furn_b, w, 15, 0, T_WALL_CLOCK)
    set_tile(furn_b, w, 2, 0, T_WALL_ART_2)
    set_tile(furn_b, w, 26, 0, T_WALL_ART_1)

    # Room A partitions (door at x=5..6, y=9)
    for x in range(1, 10):
        if x not in (5, 6):
            set_tile(walls, w, x, 9, T_GLASS_WALL)
            set_tile(coll, w, x, 9, T_COLLISION)
    for y in range(1, 9):
        set_tile(walls, w, 10, y, T_WALL_V_MID)
        set_tile(coll, w, 10, y, T_COLLISION)
    set_tile(walls, w, 10, 9, T_WALL_V_END)
    set_tile(coll, w, 10, 9, T_COLLISION)
    set_tile(furn_a, w, 5, 9, T_DOOR_LINTEL)
    set_tile(furn_a, w, 6, 9, T_DOOR_LINTEL)

    # Room B partitions (door at x=25..26, y=9)
    for x in range(21, 31):
        if x not in (25, 26):
            set_tile(walls, w, x, 9, T_GLASS_WALL)
            set_tile(coll, w, x, 9, T_COLLISION)
    for y in range(1, 9):
        set_tile(walls, w, 20, y, T_WALL_V_MID)
        set_tile(coll, w, 20, y, T_COLLISION)
    set_tile(walls, w, 20, 9, T_WALL_V_END)
    set_tile(coll, w, 20, 9, T_COLLISION)
    set_tile(furn_a, w, 25, 9, T_DOOR_LINTEL)
    set_tile(furn_a, w, 26, 9, T_DOOR_LINTEL)

    # Quiet Booth 1 partitions (door at x=4, y=14)
    for x in range(1, 8):
        if x != 4:
            set_tile(walls, w, x, 14, T_GLASS_WALL)
            set_tile(coll, w, x, 14, T_COLLISION)
    for y in range(14, 22):
        set_tile(walls, w, 8, y, T_WALL_V_MID)
        set_tile(coll, w, 8, y, T_COLLISION)
    set_tile(walls, w, 8, 22, T_WALL_V_END)
    set_tile(coll, w, 8, 22, T_COLLISION)

    # Conference Table & chairs in Meeting Room A
    for dx, gid in [(4, T_CONF_TL), (5, T_CONF_TM), (6, T_CONF_TR)]:
        set_tile(furn_b, w, dx, 4, gid)
        set_tile(coll, w, dx, 4, T_COLLISION)
    for dx, gid in [(4, T_CONF_BL), (5, T_CONF_BM), (6, T_CONF_BR)]:
        set_tile(furn_b, w, dx, 5, gid)
        set_tile(coll, w, dx, 5, T_COLLISION)
    for cx in (4, 5, 6):
        set_tile(furn_b, w, cx, 3, T_CHAIR_DOWN)
        set_tile(furn_b, w, cx, 6, T_CHAIR_UP)
    set_tile(furn_b, w, 5, 1, T_WHITEBOARD)
    set_tile(coll, w, 5, 1, T_COLLISION)
    place_plant(furn_b, furn_a, coll, w, 1, 2)
    set_tile(furn_b, w, 9, 2, T_SMALL_PLANT)
    set_tile(coll, w, 9, 2, T_COLLISION)

    # Conference Table, chairs & TV in Meeting Room B
    for dx, gid in [(24, T_CONF_TL), (25, T_CONF_TM), (26, T_CONF_TR)]:
        set_tile(furn_b, w, dx, 4, gid)
        set_tile(coll, w, dx, 4, T_COLLISION)
    for dx, gid in [(24, T_CONF_BL), (25, T_CONF_BM), (26, T_CONF_BR)]:
        set_tile(furn_b, w, dx, 5, gid)
        set_tile(coll, w, dx, 5, T_COLLISION)
    for cx in (24, 25, 26):
        set_tile(furn_b, w, cx, 3, T_CHAIR_DOWN)
        set_tile(furn_b, w, cx, 6, T_CHAIR_UP)
    set_tile(furn_b, w, 25, 1, T_TV_SCREEN)
    set_tile(coll, w, 25, 1, T_COLLISION)
    place_bookshelf(furn_b, furn_a, coll, w, 29, 2)
    place_bookshelf(furn_b, furn_a, coll, w, 30, 2)

    # Quiet Booth 1 cozy deep-work setup
    set_tile(furn_b, w, 2, 17, T_DESK_L)
    set_tile(furn_b, w, 3, 17, T_DESK_R)
    set_tile(coll, w, 2, 17, T_COLLISION)
    set_tile(coll, w, 3, 17, T_COLLISION)
    set_tile(furn_b, w, 2, 18, T_CHAIR_UP)
    set_tile(furn_b, w, 6, 17, T_LAMP_POST)
    set_tile(coll, w, 6, 17, T_COLLISION)
    set_tile(furn_b, w, 6, 20, T_BEANBAG)
    place_bookshelf(furn_b, furn_a, coll, w, 1, 22)

    # Open bullpen desks (center)
    for row_y in (3, 7, 16, 20):
        for col_x in (12, 16):
            set_tile(furn_b, w, col_x, row_y, T_DESK_L)
            set_tile(furn_b, w, col_x + 1, row_y, T_DESK_R)
            set_tile(coll, w, col_x, row_y, T_COLLISION)
            set_tile(coll, w, col_x + 1, row_y, T_COLLISION)
            set_tile(furn_b, w, col_x, row_y + 1, T_CHAIR_UP)
    set_tile(furn_b, w, 10, 15, T_WATER_COOLER)
    set_tile(coll, w, 10, 15, T_COLLISION)

    # Cozy Lounge sofas, armchairs, wide coffee table & espresso bar
    set_tile(furn_b, w, 23, 16, T_SOFA_L)
    set_tile(furn_b, w, 24, 16, T_SOFA_M)
    set_tile(furn_b, w, 25, 16, T_SOFA_R)
    for sx in (23, 24, 25):
        set_tile(coll, w, sx, 16, T_COLLISION)
    set_tile(furn_b, w, 22, 18, T_ARMCHAIR_R)
    set_tile(coll, w, 22, 18, T_COLLISION)
    set_tile(furn_b, w, 24, 18, T_COFFEE_L)
    set_tile(furn_b, w, 25, 18, T_COFFEE_R)
    set_tile(coll, w, 24, 18, T_COLLISION)
    set_tile(coll, w, 25, 18, T_COLLISION)
    set_tile(furn_b, w, 27, 16, T_LAMP_POST)
    set_tile(coll, w, 27, 16, T_COLLISION)
    set_tile(furn_b, w, 28, 14, T_COFFEE_BAR)
    set_tile(furn_b, w, 29, 14, T_COUNTER_EXT)
    set_tile(coll, w, 28, 14, T_COLLISION)
    set_tile(coll, w, 29, 14, T_COLLISION)

    # Lush Y-sorted plants
    for px, py in [(11, 2), (19, 2), (10, 22), (30, 22), (2, 22)]:
        place_plant(furn_b, furn_a, coll, w, px, py)

    # Portal pads (Hallway <-> Lounge)
    set_tile(furn_b, w, 15, 11, T_PORTAL_PAD)
    set_tile(furn_b, w, 27, 20, T_PORTAL_PAD)

    zones = [
        {
            "id": 1, "name": "Meeting Room A", "type": "zone", "x": 1 * 32, "y": 1 * 32, "width": 9 * 32, "height": 8 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "meeting-room-a"},
                {"name": "zoneName", "type": "string", "value": "Meeting Room A"},
            ],
        },
        {
            "id": 2, "name": "Meeting Room B", "type": "zone", "x": 21 * 32, "y": 1 * 32, "width": 10 * 32, "height": 8 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "meeting-room-b"},
                {"name": "zoneName", "type": "string", "value": "Meeting Room B"},
            ],
        },
        {
            "id": 3, "name": "Quiet Booth 1", "type": "zone", "x": 1 * 32, "y": 15 * 32, "width": 7 * 32, "height": 8 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "quiet-booth-1"},
                {"name": "zoneName", "type": "string", "value": "Quiet Booth 1"},
            ],
        },
    ]

    spawns = [
        {"id": 10, "name": "spawn", "type": "spawn", "x": 14 * 32, "y": 11 * 32, "width": 32, "height": 32, "properties": [{"name": "default", "type": "bool", "value": True}]}
    ]

    objects = [
        {
            "id": 20, "name": "Sprint Whiteboard", "type": "whiteboard", "x": 5 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "whiteboard"},
                {"name": "label", "type": "string", "value": "Sprint Planning Whiteboard"},
                {"name": "boardKey", "type": "string", "value": "room-a-board"},
            ],
        },
        {
            "id": 21, "name": "Presentation TV", "type": "embed", "x": 25 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "embed"},
                {"name": "label", "type": "string", "value": "Product Roadmap & Demo"},
                {"name": "url", "type": "string", "value": "https://en.wikipedia.org/wiki/Spatial_computing"},
            ],
        },
        {
            "id": 22, "name": "Lounge Portal", "type": "portal", "x": 15 * 32, "y": 11 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "portal"},
                {"name": "label", "type": "string", "value": "Teleport to Lounge"},
                {"name": "targetX", "type": "int", "value": 26},
                {"name": "targetY", "type": "int", "value": 20},
            ],
        },
        {
            "id": 23, "name": "Hallway Portal", "type": "portal", "x": 27 * 32, "y": 20 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "portal"},
                {"name": "label", "type": "string", "value": "Teleport to Reception"},
                {"name": "targetX", "type": "int", "value": 14},
                {"name": "targetY", "type": "int", "value": 11},
            ],
        },
    ]

    data = make_tiled_map("Startup Office", w, h, floor, walls, furn_b, furn_a, coll, zones, spawns, objects)
    for out_dir in [ASSETS_MAPS, FE_MAPS, BE_SEED]:
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, "startup-office.json"), "w") as f:
            json.dump(data, f, separators=(",", ":"))
    thumb = render_map_preview(tileset_canvas, w, h, floor, walls, furn_b, furn_a, factor=4)
    for out_dir in [ASSETS_MAPS, FE_MAPS]:
        write_png(os.path.join(out_dir, "startup-office-thumb.png"), thumb.w, thumb.h, thumb.buf)


def build_cozy_lounge(tileset_canvas):
    w, h = 28, 20
    floor = empty_grid(w, h, T_WOOD_FLOOR)
    walls = empty_grid(w, h, 0)
    furn_b = empty_grid(w, h, 0)
    furn_a = empty_grid(w, h, 0)
    coll = empty_grid(w, h, 0)

    # Focus Pod 1 fills entire interior (x=1..9, y=1..8) cleanly with sage carpet!
    fill_rect(floor, w, 1, 1, 9, 8, T_CARPET_GREEN)
    # Workshop Hall walnut parquet deck (x=16..25, y=2..9)
    fill_rect(floor, w, 16, 2, 10, 8, T_STAGE_FLOOR)
    # Central Cozy Lounge cohesive bordered terracotta woven rug (x=10..17, y=12..17)
    fill_woven_rug(floor, w, 10, 12, 8, 6)

    # Outer perimeter walls: loft brick + industrial windows on north, clean dark caps on sides & south
    for x in range(w):
        if 1 <= x <= 9:
            north = T_WOOD_WALL if x in (2, 3, 7, 8) else (T_WINDOW_WALL if x == 5 else T_WALL_FACE)
        else:
            north = T_BRICK_WINDOW if x in (13, 18, 24) else T_BRICK_WALL
        set_tile(walls, w, x, 0, north)
        set_tile(walls, w, x, h - 1, T_WALL_TOP)
        set_tile(coll, w, x, 0, T_COLLISION)
        set_tile(coll, w, x, h - 1, T_COLLISION)
    for y in range(h):
        set_tile(walls, w, 0, y, T_WALL_SIDE_L)
        set_tile(walls, w, w - 1, y, T_WALL_SIDE_R)
        set_tile(coll, w, 0, y, T_COLLISION)
        set_tile(coll, w, w - 1, y, T_COLLISION)
    set_tile(walls, w, 0, 0, T_WALL_TOP)
    set_tile(walls, w, w - 1, 0, T_WALL_TOP)
    set_tile(walls, w, 0, h - 1, T_WALL_TOP)
    set_tile(walls, w, w - 1, h - 1, T_WALL_TOP)

    # Ambient floor shadow strip right below north wall
    for x in range(1, w - 1):
        set_tile(furn_b, w, x, 1, T_FLOOR_SHADOW)

    # Cozy wall art & clock on north wall
    set_tile(furn_b, w, 3, 0, T_WALL_ART_2)
    set_tile(furn_b, w, 15, 0, T_WALL_CLOCK)
    set_tile(furn_b, w, 26, 0, T_WALL_ART_1)

    # Focus Pod 1 partition (door at x=5, y=9)
    for x in range(1, 10):
        if x != 5:
            set_tile(walls, w, x, 9, T_GLASS_WALL)
            set_tile(coll, w, x, 9, T_COLLISION)
    for y in range(1, 9):
        set_tile(walls, w, 10, y, T_WALL_V_MID)
        set_tile(coll, w, 10, y, T_COLLISION)
    set_tile(walls, w, 10, 9, T_WALL_V_END)
    set_tile(coll, w, 10, 9, T_COLLISION)
    set_tile(furn_a, w, 5, 9, T_DOOR_LINTEL)
    set_tile(furn_b, w, 5, 9, T_DOORMAT)

    # --- FOCUS POD 1 FURNITURE (deep work oasis) ---
    # Two sleek workstations
    set_tile(furn_b, w, 2, 3, T_DESK_L)
    set_tile(furn_b, w, 3, 3, T_DESK_R)
    set_tile(coll, w, 2, 3, T_COLLISION)
    set_tile(coll, w, 3, 3, T_COLLISION)
    set_tile(furn_b, w, 2, 4, T_CHAIR_UP)

    set_tile(furn_b, w, 6, 3, T_DESK_L)
    set_tile(furn_b, w, 7, 3, T_DESK_R)
    set_tile(coll, w, 6, 3, T_COLLISION)
    set_tile(coll, w, 7, 3, T_COLLISION)
    set_tile(furn_b, w, 6, 4, T_CHAIR_UP)

    # Bookshelf, warm floor lamp, cozy huddle corner & plant in Focus Pod
    place_bookshelf(furn_b, furn_a, coll, w, 1, 2)
    set_tile(furn_b, w, 9, 2, T_LAMP_POST)
    set_tile(coll, w, 9, 2, T_COLLISION)
    set_tile(furn_b, w, 8, 7, T_SMALL_PLANT)
    set_tile(coll, w, 8, 7, T_COLLISION)
    set_tile(furn_b, w, 2, 7, T_BEANBAG)
    set_tile(furn_b, w, 3, 6, T_SIDE_TABLE)
    set_tile(coll, w, 3, 6, T_COLLISION)

    # --- WORKSHOP HALL (top-right: stage, podium, whiteboard, TV, balanced 2x6 audience rows) ---
    set_tile(furn_b, w, 20, 1, T_WHITEBOARD)
    set_tile(coll, w, 20, 1, T_COLLISION)
    set_tile(furn_b, w, 22, 1, T_TV_SCREEN)
    set_tile(coll, w, 22, 1, T_COLLISION)
    set_tile(furn_b, w, 17, 3, T_PODIUM)
    set_tile(coll, w, 17, 3, T_COLLISION)

    # Two balanced audience seating rows with clean center aisle at x=21
    for cy in (5, 7):
        for cx in (18, 19, 20, 22, 23, 24):
            set_tile(furn_b, w, cx, cy, T_WORKSHOP_CHAIR)
    place_plant(furn_b, furn_a, coll, w, 26, 2)

    # --- CENTRAL COZY LOUNGE (on terracotta woven rug) ---
    # 3-seat teal sofa + wide 2-tile walnut coffee table + facing armchairs + lamp
    set_tile(furn_b, w, 12, 13, T_SOFA_L)
    set_tile(furn_b, w, 13, 13, T_SOFA_M)
    set_tile(furn_b, w, 14, 13, T_SOFA_R)
    for sx in (12, 13, 14):
        set_tile(coll, w, sx, 13, T_COLLISION)
    set_tile(furn_b, w, 13, 15, T_COFFEE_L)
    set_tile(furn_b, w, 14, 15, T_COFFEE_R)
    set_tile(coll, w, 13, 15, T_COLLISION)
    set_tile(coll, w, 14, 15, T_COLLISION)
    set_tile(furn_b, w, 11, 15, T_ARMCHAIR_R)
    set_tile(coll, w, 11, 15, T_COLLISION)
    set_tile(furn_b, w, 16, 15, T_ARMCHAIR_L)
    set_tile(coll, w, 16, 15, T_COLLISION)
    set_tile(furn_b, w, 16, 13, T_SIDE_TABLE)
    set_tile(coll, w, 16, 13, T_COLLISION)

    # --- COFFEE & BISTRO CORNER (bottom-left) ---
    set_tile(furn_b, w, 2, 12, T_COFFEE_BAR)
    set_tile(furn_b, w, 3, 12, T_COUNTER_EXT)
    set_tile(coll, w, 2, 12, T_COLLISION)
    set_tile(coll, w, 3, 12, T_COLLISION)
    set_tile(furn_b, w, 5, 12, T_WATER_COOLER)
    set_tile(coll, w, 5, 12, T_COLLISION)
    # Bistro table with chairs
    set_tile(furn_b, w, 4, 15, T_BISTRO_TABLE)
    set_tile(coll, w, 4, 15, T_COLLISION)
    set_tile(furn_b, w, 3, 15, T_CHAIR_RIGHT)
    set_tile(furn_b, w, 5, 15, T_CHAIR_LEFT)

    # --- READING & CHILL NOOK (bottom-right) ---
    place_bookshelf(furn_b, furn_a, coll, w, 22, 12)
    place_bookshelf(furn_b, furn_a, coll, w, 23, 12)
    set_tile(furn_b, w, 20, 14, T_BEANBAG)
    set_tile(furn_b, w, 23, 15, T_BEANBAG)
    set_tile(furn_b, w, 21, 16, T_LAMP_POST)
    set_tile(coll, w, 21, 16, T_COLLISION)

    # Lush Y-sorted plants framing the space
    for px, py in [(12, 2), (1, 17), (25, 17)]:
        place_plant(furn_b, furn_a, coll, w, px, py)

    zones = [
        {
            "id": 1, "name": "Focus Pod", "type": "zone", "x": 1 * 32, "y": 1 * 32, "width": 9 * 32, "height": 8 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "focus-pod-1"},
                {"name": "zoneName", "type": "string", "value": "Focus Pod 1"},
            ],
        },
        {
            "id": 2, "name": "Workshop Stage", "type": "zone", "x": 16 * 32, "y": 2 * 32, "width": 10 * 32, "height": 8 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "workshop-hall"},
                {"name": "zoneName", "type": "string", "value": "Workshop Hall"},
            ],
        },
    ]
    spawns = [
        {"id": 10, "name": "spawn", "type": "spawn", "x": 13 * 32, "y": 10 * 32, "width": 32, "height": 32, "properties": [{"name": "default", "type": "bool", "value": True}]}
    ]
    objects = [
        {
            "id": 20, "name": "Workshop Board", "type": "whiteboard", "x": 20 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "whiteboard"},
                {"name": "label", "type": "string", "value": "Workshop Brainstorm Board"},
                {"name": "boardKey", "type": "string", "value": "lounge-board"},
            ],
        },
        {
            "id": 21, "name": "Lounge Screen", "type": "embed", "x": 22 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "embed"},
                {"name": "label", "type": "string", "value": "Community Guidelines"},
                {"name": "url", "type": "string", "value": "https://en.wikipedia.org/wiki/Coworking"},
            ],
        },
    ]

    data = make_tiled_map("Cozy Lounge", w, h, floor, walls, furn_b, furn_a, coll, zones, spawns, objects)
    for out_dir in [ASSETS_MAPS, FE_MAPS, BE_SEED]:
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, "cozy-lounge.json"), "w") as f:
            json.dump(data, f, separators=(",", ":"))
    thumb = render_map_preview(tileset_canvas, w, h, floor, walls, furn_b, furn_a, factor=4)
    for out_dir in [ASSETS_MAPS, FE_MAPS]:
        write_png(os.path.join(out_dir, "cozy-lounge-thumb.png"), thumb.w, thumb.h, thumb.buf)


def build_garden_campus(tileset_canvas):
    w, h = 32, 22
    floor = empty_grid(w, h, T_WOOD_FLOOR)
    walls = empty_grid(w, h, 0)
    furn_b = empty_grid(w, h, 0)
    furn_a = empty_grid(w, h, 0)
    coll = empty_grid(w, h, 0)

    # Central sunlit courtyard grass (x=11..20, y=3..18) with terrazzo walkways
    fill_rect(floor, w, 11, 3, 10, 16, T_GRASS)
    fill_rect(floor, w, 14, 1, 4, 20, T_TERRAZZO)  # north-south garden promenade
    fill_rect(floor, w, 10, 9, 12, 3, T_TERRAZZO)  # east-west breezeway connecting wings

    # Left Studio (x=1..9, y=1..20): warm oatmeal carpet
    fill_rect(floor, w, 1, 1, 9, 20, T_CARPET_GRAY)
    # Top-Right Glass Boardroom (x=22..30, y=1..8): slate-blue carpet
    fill_rect(floor, w, 22, 1, 9, 8, T_CARPET_BLUE)
    # Bottom-Right Garden Cafe Lounge (x=22..30, y=10..20): honey-oak + woven rug
    fill_rect(floor, w, 22, 10, 9, 11, T_WOOD_FLOOR)
    fill_woven_rug(floor, w, 23, 14, 7, 5)

    # Outer perimeter walls
    for x in range(w):
        if 11 <= x <= 20:
            north = T_WINDOW_WALL if x in (12, 15, 16, 19) else T_WALL_FACE
        elif 1 <= x <= 9:
            north = T_WINDOW_WALL if x in (3, 7) else T_WOOD_WALL
        else:
            north = T_WINDOW_WALL if x in (24, 28) else T_WALL_FACE
        set_tile(walls, w, x, 0, north)
        set_tile(walls, w, x, h - 1, T_WALL_TOP)
        set_tile(coll, w, x, 0, T_COLLISION)
        set_tile(coll, w, x, h - 1, T_COLLISION)
    for y in range(h):
        set_tile(walls, w, 0, y, T_WALL_SIDE_L)
        set_tile(walls, w, w - 1, y, T_WALL_SIDE_R)
        set_tile(coll, w, 0, y, T_COLLISION)
        set_tile(coll, w, w - 1, y, T_COLLISION)
    for cx, cy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        set_tile(walls, w, cx, cy, T_WALL_TOP)

    for x in range(1, w - 1):
        set_tile(furn_b, w, x, 1, T_FLOOR_SHADOW)

    # North wall decor
    set_tile(furn_b, w, 2, 0, T_WALL_ART_2)
    set_tile(furn_b, w, 14, 0, T_WALL_CLOCK)
    set_tile(furn_b, w, 29, 0, T_WALL_ART_1)

    # Left Studio glass partition along x=10 (wide breezeway opening at y=9..11)
    for y in range(1, 21):
        if y not in (9, 10, 11):
            set_tile(walls, w, 10, y, T_WALL_V_MID)
            set_tile(coll, w, 10, y, T_COLLISION)
    set_tile(walls, w, 10, 8, T_WALL_V_END)
    set_tile(coll, w, 10, 8, T_COLLISION)
    set_tile(furn_b, w, 10, 10, T_DOORMAT)

    # Right Wing vertical wall along x=21 (opening at y=9..11 for breezeway)
    for y in range(1, 21):
        if y not in (9, 10, 11):
            set_tile(walls, w, 21, y, T_WALL_V_MID)
            set_tile(coll, w, 21, y, T_COLLISION)
    set_tile(walls, w, 21, 8, T_WALL_V_END)
    set_tile(coll, w, 21, 8, T_COLLISION)

    # Glass Boardroom south wall (y=9, door at x=25..26)
    for x in range(22, 31):
        if x not in (25, 26):
            set_tile(walls, w, x, 9, T_GLASS_WALL)
            set_tile(coll, w, x, 9, T_COLLISION)
    set_tile(furn_a, w, 25, 9, T_DOOR_LINTEL)
    set_tile(furn_a, w, 26, 9, T_DOOR_LINTEL)

    # --- LEFT DESIGN STUDIO (4 workstations + whiteboard + library) ---
    set_tile(furn_b, w, 5, 1, T_WHITEBOARD)
    set_tile(coll, w, 5, 1, T_COLLISION)
    for row_y in (4, 8, 14, 17):
        for col_x in (2, 6):
            set_tile(furn_b, w, col_x, row_y, T_DESK_L)
            set_tile(furn_b, w, col_x + 1, row_y, T_DESK_R)
            set_tile(coll, w, col_x, row_y, T_COLLISION)
            set_tile(coll, w, col_x + 1, row_y, T_COLLISION)
            set_tile(furn_b, w, col_x, row_y + 1, T_CHAIR_UP)
    place_bookshelf(furn_b, furn_a, coll, w, 1, 2)
    set_tile(furn_b, w, 9, 2, T_WATER_COOLER)
    set_tile(coll, w, 9, 2, T_COLLISION)
    place_plant(furn_b, furn_a, coll, w, 1, 19)
    set_tile(furn_b, w, 9, 19, T_LAMP_POST)
    set_tile(coll, w, 9, 19, T_COLLISION)

    # --- CENTRAL COURTYARD GARDEN (bistro tables, trees, beanbags, portals) ---
    for px, py in [(11, 4), (20, 4), (11, 17), (20, 17)]:
        place_plant(furn_b, furn_a, coll, w, px, py)
    # Outdoor bistro tables on grass lawns
    for bx, by in [(12, 6), (19, 6), (12, 14), (19, 14)]:
        set_tile(furn_b, w, bx, by, T_BISTRO_TABLE)
        set_tile(coll, w, bx, by, T_COLLISION)
    set_tile(furn_b, w, 11, 6, T_CHAIR_RIGHT)
    set_tile(furn_b, w, 13, 6, T_CHAIR_LEFT)
    set_tile(furn_b, w, 18, 6, T_CHAIR_RIGHT)
    set_tile(furn_b, w, 20, 6, T_CHAIR_LEFT)
    set_tile(furn_b, w, 11, 14, T_BEANBAG)
    set_tile(furn_b, w, 20, 14, T_BEANBAG)
    # Garden lamp posts
    for lx, ly in [(13, 3), (18, 3), (13, 18), (18, 18)]:
        set_tile(furn_b, w, lx, ly, T_LAMP_POST)
        set_tile(coll, w, lx, ly, T_COLLISION)
    # Portals connecting North & South Courtyard
    set_tile(furn_b, w, 15, 2, T_PORTAL_PAD)
    set_tile(furn_b, w, 16, 19, T_PORTAL_PAD)

    # --- TOP-RIGHT GLASS BOARDROOM ---
    set_tile(furn_b, w, 26, 1, T_TV_SCREEN)
    set_tile(coll, w, 26, 1, T_COLLISION)
    for dx, gid in [(25, T_CONF_TL), (26, T_CONF_TM), (27, T_CONF_TR)]:
        set_tile(furn_b, w, dx, 4, gid)
        set_tile(coll, w, dx, 4, T_COLLISION)
    for dx, gid in [(25, T_CONF_BL), (26, T_CONF_BM), (27, T_CONF_BR)]:
        set_tile(furn_b, w, dx, 5, gid)
        set_tile(coll, w, dx, 5, T_COLLISION)
    for cx in (25, 26, 27):
        set_tile(furn_b, w, cx, 3, T_CHAIR_DOWN)
        set_tile(furn_b, w, cx, 6, T_CHAIR_UP)
    place_plant(furn_b, furn_a, coll, w, 22, 2)
    place_bookshelf(furn_b, furn_a, coll, w, 30, 2)

    # --- BOTTOM-RIGHT GARDEN CAFE & LOUNGE ---
    set_tile(furn_b, w, 23, 11, T_COFFEE_BAR)
    set_tile(furn_b, w, 24, 11, T_COUNTER_EXT)
    set_tile(coll, w, 23, 11, T_COLLISION)
    set_tile(coll, w, 24, 11, T_COLLISION)
    set_tile(furn_b, w, 29, 11, T_SMALL_PLANT)
    set_tile(coll, w, 29, 11, T_COLLISION)

    set_tile(furn_b, w, 25, 15, T_SOFA_L)
    set_tile(furn_b, w, 26, 15, T_SOFA_M)
    set_tile(furn_b, w, 27, 15, T_SOFA_R)
    for sx in (25, 26, 27):
        set_tile(coll, w, sx, 15, T_COLLISION)
    set_tile(furn_b, w, 26, 17, T_COFFEE_TABLE)
    set_tile(coll, w, 26, 17, T_COLLISION)
    set_tile(furn_b, w, 24, 17, T_ARMCHAIR_R)
    set_tile(coll, w, 24, 17, T_COLLISION)
    set_tile(furn_b, w, 28, 17, T_ARMCHAIR_L)
    set_tile(coll, w, 28, 17, T_COLLISION)
    place_plant(furn_b, furn_a, coll, w, 30, 19)

    zones = [
        {
            "id": 1, "name": "Design Studio", "type": "zone", "x": 1 * 32, "y": 1 * 32, "width": 9 * 32, "height": 20 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "design-studio"},
                {"name": "zoneName", "type": "string", "value": "Design Studio"},
            ],
        },
        {
            "id": 2, "name": "Glass Boardroom", "type": "zone", "x": 22 * 32, "y": 1 * 32, "width": 9 * 32, "height": 8 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "garden-boardroom"},
                {"name": "zoneName", "type": "string", "value": "Glass Boardroom"},
            ],
        },
        {
            "id": 3, "name": "Garden Lounge", "type": "zone", "x": 22 * 32, "y": 10 * 32, "width": 9 * 32, "height": 11 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "garden-lounge"},
                {"name": "zoneName", "type": "string", "value": "Garden Lounge"},
            ],
        },
    ]
    spawns = [
        {"id": 10, "name": "spawn", "type": "spawn", "x": 15 * 32, "y": 10 * 32, "width": 32, "height": 32, "properties": [{"name": "default", "type": "bool", "value": True}]}
    ]
    objects = [
        {
            "id": 20, "name": "Studio Whiteboard", "type": "whiteboard", "x": 5 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "whiteboard"},
                {"name": "label", "type": "string", "value": "Studio Design Board"},
                {"name": "boardKey", "type": "string", "value": "garden-studio-board"},
            ],
        },
        {
            "id": 21, "name": "Boardroom Screen", "type": "embed", "x": 26 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "embed"},
                {"name": "label", "type": "string", "value": "Boardroom Presentation"},
                {"name": "url", "type": "string", "value": "https://en.wikipedia.org/wiki/Biophilic_design"},
            ],
        },
        {
            "id": 22, "name": "North Garden Portal", "type": "portal", "x": 15 * 32, "y": 2 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "portal"},
                {"name": "label", "type": "string", "value": "Teleport to South Garden"},
                {"name": "targetX", "type": "int", "value": 15},
                {"name": "targetY", "type": "int", "value": 19},
            ],
        },
        {
            "id": 23, "name": "South Garden Portal", "type": "portal", "x": 16 * 32, "y": 19 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "portal"},
                {"name": "label", "type": "string", "value": "Teleport to North Garden"},
                {"name": "targetX", "type": "int", "value": 16},
                {"name": "targetY", "type": "int", "value": 2},
            ],
        },
    ]

    data = make_tiled_map("Garden Campus", w, h, floor, walls, furn_b, furn_a, coll, zones, spawns, objects)
    for out_dir in [ASSETS_MAPS, FE_MAPS, BE_SEED]:
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, "garden-campus.json"), "w") as f:
            json.dump(data, f, separators=(",", ":"))
    thumb = render_map_preview(tileset_canvas, w, h, floor, walls, furn_b, furn_a, factor=4)
    for out_dir in [ASSETS_MAPS, FE_MAPS]:
        write_png(os.path.join(out_dir, "garden-campus-thumb.png"), thumb.w, thumb.h, thumb.buf)


def build_townhall_arena(tileset_canvas):
    w, h = 34, 24
    floor = empty_grid(w, h, T_CARPET_GRAY)
    walls = empty_grid(w, h, 0)
    furn_b = empty_grid(w, h, 0)
    furn_a = empty_grid(w, h, 0)
    coll = empty_grid(w, h, 0)

    # Grand Walnut Main Stage (x=10..23, y=1..5)
    fill_rect(floor, w, 10, 1, 14, 5, T_STAGE_FLOOR)
    # West Huddle Room (x=1..7, y=1..14): slate-blue carpet
    fill_rect(floor, w, 1, 1, 7, 14, T_CARPET_BLUE)
    # East Huddle Room (x=26..32, y=1..14): sage-green carpet
    fill_rect(floor, w, 26, 1, 7, 14, T_CARPET_GREEN)
    # South Terrazzo Reception & Refreshments Lobby (x=1..32, y=16..22)
    fill_rect(floor, w, 1, 16, 32, 7, T_TERRAZZO)
    # Lobby Lounge Corner (x=22..31, y=17..22): honey-oak + woven rug
    fill_rect(floor, w, 22, 17, 10, 6, T_WOOD_FLOOR)
    fill_woven_rug(floor, w, 23, 17, 8, 5)

    # Outer perimeter walls
    for x in range(w):
        if 9 <= x <= 24:
            north = T_WOOD_WALL if x not in (11, 16, 17, 22) else T_WALL_FACE
        else:
            north = T_WINDOW_WALL if x in (3, 5, 28, 30) else T_WALL_FACE
        set_tile(walls, w, x, 0, north)
        set_tile(walls, w, x, h - 1, T_WALL_TOP)
        set_tile(coll, w, x, 0, T_COLLISION)
        set_tile(coll, w, x, h - 1, T_COLLISION)
    for y in range(h):
        set_tile(walls, w, 0, y, T_WALL_SIDE_L)
        set_tile(walls, w, w - 1, y, T_WALL_SIDE_R)
        set_tile(coll, w, 0, y, T_COLLISION)
        set_tile(coll, w, w - 1, y, T_COLLISION)
    for cx, cy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        set_tile(walls, w, cx, cy, T_WALL_TOP)

    for x in range(1, w - 1):
        set_tile(furn_b, w, x, 1, T_FLOOR_SHADOW)

    set_tile(furn_b, w, 17, 0, T_WALL_CLOCK)
    set_tile(furn_b, w, 2, 0, T_WALL_ART_1)
    set_tile(furn_b, w, 31, 0, T_WALL_ART_2)

    # West Huddle Room walls (x=8 vertical, y=15 glass south with door at x=4)
    for y in range(1, 15):
        set_tile(walls, w, 8, y, T_WALL_V_MID)
        set_tile(coll, w, 8, y, T_COLLISION)
    set_tile(walls, w, 8, 15, T_WALL_V_END)
    set_tile(coll, w, 8, 15, T_COLLISION)
    for x in range(1, 8):
        if x != 4:
            set_tile(walls, w, x, 15, T_GLASS_WALL)
            set_tile(coll, w, x, 15, T_COLLISION)
    set_tile(furn_a, w, 4, 15, T_DOOR_LINTEL)
    set_tile(furn_b, w, 4, 15, T_DOORMAT)

    # East Huddle Room walls (x=25 vertical, y=15 glass south with door at x=29)
    for y in range(1, 15):
        set_tile(walls, w, 25, y, T_WALL_V_MID)
        set_tile(coll, w, 25, y, T_COLLISION)
    set_tile(walls, w, 25, 15, T_WALL_V_END)
    set_tile(coll, w, 25, 15, T_COLLISION)
    for x in range(26, 33):
        if x != 29:
            set_tile(walls, w, x, 15, T_GLASS_WALL)
            set_tile(coll, w, x, 15, T_COLLISION)
    set_tile(furn_a, w, 29, 15, T_DOOR_LINTEL)
    set_tile(furn_b, w, 29, 15, T_DOORMAT)

    # --- MAIN STAGE (x=10..23, y=1..5) ---
    set_tile(furn_b, w, 14, 1, T_WHITEBOARD)
    set_tile(coll, w, 14, 1, T_COLLISION)
    set_tile(furn_b, w, 19, 1, T_TV_SCREEN)
    set_tile(coll, w, 19, 1, T_COLLISION)
    set_tile(furn_b, w, 16, 3, T_PODIUM)
    set_tile(coll, w, 16, 3, T_COLLISION)
    place_plant(furn_b, furn_a, coll, w, 10, 2)
    place_plant(furn_b, furn_a, coll, w, 23, 2)
    set_tile(furn_b, w, 12, 4, T_LAMP_POST)
    set_tile(coll, w, 12, 4, T_COLLISION)
    set_tile(furn_b, w, 21, 4, T_LAMP_POST)
    set_tile(coll, w, 21, 4, T_COLLISION)
    # Stage quick-portal
    set_tile(furn_b, w, 22, 4, T_PORTAL_PAD)

    # --- AUDITORIUM SEATING (3 rows x 10 seats with 2-tile center aisle at x=16..17) ---
    for ry in (8, 10, 12):
        for cx in (11, 12, 13, 14, 15, 18, 19, 20, 21, 22):
            set_tile(furn_b, w, cx, ry, T_WORKSHOP_CHAIR)

    # --- WEST HUDDLE ROOM (conference setup + whiteboard) ---
    set_tile(furn_b, w, 4, 1, T_WHITEBOARD)
    set_tile(coll, w, 4, 1, T_COLLISION)
    for dx, gid in [(3, T_CONF_TL), (4, T_CONF_TM), (5, T_CONF_TR)]:
        set_tile(furn_b, w, dx, 6, gid)
        set_tile(coll, w, dx, 6, T_COLLISION)
    for dx, gid in [(3, T_CONF_BL), (4, T_CONF_BM), (5, T_CONF_BR)]:
        set_tile(furn_b, w, dx, 7, gid)
        set_tile(coll, w, dx, 7, T_COLLISION)
    for cx in (3, 4, 5):
        set_tile(furn_b, w, cx, 5, T_CHAIR_DOWN)
        set_tile(furn_b, w, cx, 8, T_CHAIR_UP)
    place_bookshelf(furn_b, furn_a, coll, w, 1, 2)
    place_plant(furn_b, furn_a, coll, w, 6, 13)

    # --- EAST HUDDLE ROOM (focus desks + demo TV + chill corner) ---
    set_tile(furn_b, w, 29, 1, T_TV_SCREEN)
    set_tile(coll, w, 29, 1, T_COLLISION)
    for row_y in (4, 8):
        set_tile(furn_b, w, 27, row_y, T_DESK_L)
        set_tile(furn_b, w, 28, row_y, T_DESK_R)
        set_tile(coll, w, 27, row_y, T_COLLISION)
        set_tile(coll, w, 28, row_y, T_COLLISION)
        set_tile(furn_b, w, 27, row_y + 1, T_CHAIR_UP)
    set_tile(furn_b, w, 31, 4, T_LAMP_POST)
    set_tile(coll, w, 31, 4, T_COLLISION)
    set_tile(furn_b, w, 31, 11, T_BEANBAG)
    set_tile(furn_b, w, 27, 12, T_SMALL_PLANT)
    set_tile(coll, w, 27, 12, T_COLLISION)
    place_bookshelf(furn_b, furn_a, coll, w, 32, 2)

    # --- SOUTH RECEPTION & COFFEE LOBBY ---
    set_tile(furn_b, w, 2, 18, T_COFFEE_BAR)
    set_tile(furn_b, w, 3, 18, T_COUNTER_EXT)
    set_tile(furn_b, w, 4, 18, T_COUNTER_EXT)
    for kx in (2, 3, 4):
        set_tile(coll, w, kx, 18, T_COLLISION)
    set_tile(furn_b, w, 6, 18, T_WATER_COOLER)
    set_tile(coll, w, 6, 18, T_COLLISION)
    set_tile(furn_b, w, 9, 20, T_BISTRO_TABLE)
    set_tile(coll, w, 9, 20, T_COLLISION)
    set_tile(furn_b, w, 8, 20, T_CHAIR_RIGHT)
    set_tile(furn_b, w, 10, 20, T_CHAIR_LEFT)
    place_plant(furn_b, furn_a, coll, w, 1, 21)

    # Lobby portal up to stage
    set_tile(furn_b, w, 18, 19, T_PORTAL_PAD)

    # Lobby lounge rug seating (bottom-right)
    set_tile(furn_b, w, 25, 18, T_SOFA_L)
    set_tile(furn_b, w, 26, 18, T_SOFA_M)
    set_tile(furn_b, w, 27, 18, T_SOFA_R)
    for sx in (25, 26, 27):
        set_tile(coll, w, sx, 18, T_COLLISION)
    set_tile(furn_b, w, 26, 20, T_COFFEE_L)
    set_tile(furn_b, w, 27, 20, T_COFFEE_R)
    set_tile(coll, w, 26, 20, T_COLLISION)
    set_tile(coll, w, 27, 20, T_COLLISION)
    set_tile(furn_b, w, 24, 20, T_ARMCHAIR_R)
    set_tile(coll, w, 24, 20, T_COLLISION)
    set_tile(furn_b, w, 29, 20, T_ARMCHAIR_L)
    set_tile(coll, w, 29, 20, T_COLLISION)
    place_plant(furn_b, furn_a, coll, w, 32, 21)

    zones = [
        {
            "id": 1, "name": "Main Stage", "type": "zone", "x": 10 * 32, "y": 1 * 32, "width": 14 * 32, "height": 5 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "main-stage"},
                {"name": "zoneName", "type": "string", "value": "Main Stage"},
            ],
        },
        {
            "id": 2, "name": "Huddle Room West", "type": "zone", "x": 1 * 32, "y": 1 * 32, "width": 7 * 32, "height": 14 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "huddle-west"},
                {"name": "zoneName", "type": "string", "value": "Huddle Room West"},
            ],
        },
        {
            "id": 3, "name": "Huddle Room East", "type": "zone", "x": 26 * 32, "y": 1 * 32, "width": 7 * 32, "height": 14 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "huddle-east"},
                {"name": "zoneName", "type": "string", "value": "Huddle Room East"},
            ],
        },
    ]
    spawns = [
        {"id": 10, "name": "spawn", "type": "spawn", "x": 16 * 32, "y": 19 * 32, "width": 32, "height": 32, "properties": [{"name": "default", "type": "bool", "value": True}]}
    ]
    objects = [
        {
            "id": 20, "name": "Keynote Whiteboard", "type": "whiteboard", "x": 14 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "whiteboard"},
                {"name": "label", "type": "string", "value": "All-Hands Keynote Board"},
                {"name": "boardKey", "type": "string", "value": "townhall-stage-board"},
            ],
        },
        {
            "id": 21, "name": "Main Stage TV", "type": "embed", "x": 19 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "embed"},
                {"name": "label", "type": "string", "value": "Townhall Slides & Demo"},
                {"name": "url", "type": "string", "value": "https://en.wikipedia.org/wiki/Town_hall_meeting"},
            ],
        },
        {
            "id": 22, "name": "West Huddle Board", "type": "whiteboard", "x": 4 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "whiteboard"},
                {"name": "label", "type": "string", "value": "West Breakout Board"},
                {"name": "boardKey", "type": "string", "value": "townhall-west-board"},
            ],
        },
        {
            "id": 23, "name": "East Huddle Screen", "type": "embed", "x": 29 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "embed"},
                {"name": "label", "type": "string", "value": "East Breakout Screen"},
                {"name": "url", "type": "string", "value": "https://en.wikipedia.org/wiki/Design_sprint"},
            ],
        },
        {
            "id": 24, "name": "Stage Portal", "type": "portal", "x": 18 * 32, "y": 19 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "portal"},
                {"name": "label", "type": "string", "value": "Teleport to Main Stage"},
                {"name": "targetX", "type": "int", "value": 18},
                {"name": "targetY", "type": "int", "value": 4},
            ],
        },
        {
            "id": 25, "name": "Lobby Portal", "type": "portal", "x": 22 * 32, "y": 4 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "portal"},
                {"name": "label", "type": "string", "value": "Teleport to Reception Lobby"},
                {"name": "targetX", "type": "int", "value": 16},
                {"name": "targetY", "type": "int", "value": 19},
            ],
        },
    ]

    data = make_tiled_map("Townhall Arena", w, h, floor, walls, furn_b, furn_a, coll, zones, spawns, objects)
    for out_dir in [ASSETS_MAPS, FE_MAPS, BE_SEED]:
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, "townhall-arena.json"), "w") as f:
            json.dump(data, f, separators=(",", ":"))
    thumb = render_map_preview(tileset_canvas, w, h, floor, walls, furn_b, furn_a, factor=4)
    for out_dir in [ASSETS_MAPS, FE_MAPS]:
        write_png(os.path.join(out_dir, "townhall-arena-thumb.png"), thumb.w, thumb.h, thumb.buf)


def build_indie_loft(tileset_canvas):
    w, h = 24, 18
    floor = empty_grid(w, h, T_WOOD_FLOOR)
    walls = empty_grid(w, h, 0)
    furn_b = empty_grid(w, h, 0)
    furn_a = empty_grid(w, h, 0)
    coll = empty_grid(w, h, 0)

    # Top-Left Private Call Booth (x=1..7, y=1..7): sage-green carpet
    fill_rect(floor, w, 1, 1, 7, 7, T_CARPET_GREEN)
    # Bottom-Right Chill Nook woven terracotta rug (x=12..20, y=11..15)
    fill_woven_rug(floor, w, 12, 11, 9, 5)

    # Outer perimeter walls: warm loft brick & industrial windows across the north wall
    for x in range(w):
        if 1 <= x <= 7:
            north = T_WINDOW_WALL if x == 4 else T_WOOD_WALL
        else:
            north = T_BRICK_WINDOW if x in (11, 16, 21) else T_BRICK_WALL
        set_tile(walls, w, x, 0, north)
        set_tile(walls, w, x, h - 1, T_WALL_TOP)
        set_tile(coll, w, x, 0, T_COLLISION)
        set_tile(coll, w, x, h - 1, T_COLLISION)
    for y in range(h):
        set_tile(walls, w, 0, y, T_WALL_SIDE_L)
        set_tile(walls, w, w - 1, y, T_WALL_SIDE_R)
        set_tile(coll, w, 0, y, T_COLLISION)
        set_tile(coll, w, w - 1, y, T_COLLISION)
    for cx, cy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        set_tile(walls, w, cx, cy, T_WALL_TOP)

    for x in range(1, w - 1):
        set_tile(furn_b, w, x, 1, T_FLOOR_SHADOW)

    set_tile(furn_b, w, 2, 0, T_WALL_ART_2)
    set_tile(furn_b, w, 13, 0, T_WALL_CLOCK)
    set_tile(furn_b, w, 18, 0, T_WALL_ART_1)

    # Private Call Booth partitions (x=8 vertical, y=8 glass south with door at x=4)
    for y in range(1, 8):
        set_tile(walls, w, 8, y, T_WALL_V_MID)
        set_tile(coll, w, 8, y, T_COLLISION)
    set_tile(walls, w, 8, 8, T_WALL_V_END)
    set_tile(coll, w, 8, 8, T_COLLISION)
    for x in range(1, 8):
        if x != 4:
            set_tile(walls, w, x, 8, T_GLASS_WALL)
            set_tile(coll, w, x, 8, T_COLLISION)
    set_tile(furn_a, w, 4, 8, T_DOOR_LINTEL)
    set_tile(furn_b, w, 4, 8, T_DOORMAT)

    # --- PRIVATE CALL BOOTH ---
    set_tile(furn_b, w, 2, 3, T_DESK_L)
    set_tile(furn_b, w, 3, 3, T_DESK_R)
    set_tile(coll, w, 2, 3, T_COLLISION)
    set_tile(coll, w, 3, 3, T_COLLISION)
    set_tile(furn_b, w, 2, 4, T_CHAIR_UP)
    place_bookshelf(furn_b, furn_a, coll, w, 6, 2)
    set_tile(furn_b, w, 6, 5, T_BEANBAG)
    set_tile(furn_b, w, 1, 6, T_LAMP_POST)
    set_tile(coll, w, 1, 6, T_COLLISION)

    # --- DEV STUDIO BULLPEN (top-right, 4 paired desks + whiteboard + TV) ---
    set_tile(furn_b, w, 14, 1, T_WHITEBOARD)
    set_tile(coll, w, 14, 1, T_COLLISION)
    set_tile(furn_b, w, 19, 1, T_TV_SCREEN)
    set_tile(coll, w, 19, 1, T_COLLISION)
    for row_y in (3, 7):
        for col_x in (11, 17):
            set_tile(furn_b, w, col_x, row_y, T_DESK_L)
            set_tile(furn_b, w, col_x + 1, row_y, T_DESK_R)
            set_tile(coll, w, col_x, row_y, T_COLLISION)
            set_tile(coll, w, col_x + 1, row_y, T_COLLISION)
            set_tile(furn_b, w, col_x, row_y + 1, T_CHAIR_UP)
    place_plant(furn_b, furn_a, coll, w, 22, 2)
    set_tile(furn_b, w, 10, 2, T_SMALL_PLANT)
    set_tile(coll, w, 10, 2, T_COLLISION)

    # --- ESPRESSO & BISTRO CORNER (bottom-left) ---
    set_tile(furn_b, w, 2, 11, T_COFFEE_BAR)
    set_tile(furn_b, w, 3, 11, T_COUNTER_EXT)
    set_tile(coll, w, 2, 11, T_COLLISION)
    set_tile(coll, w, 3, 11, T_COLLISION)
    set_tile(furn_b, w, 5, 11, T_WATER_COOLER)
    set_tile(coll, w, 5, 11, T_COLLISION)
    set_tile(furn_b, w, 4, 14, T_BISTRO_TABLE)
    set_tile(coll, w, 4, 14, T_COLLISION)
    set_tile(furn_b, w, 3, 14, T_CHAIR_RIGHT)
    set_tile(furn_b, w, 5, 14, T_CHAIR_LEFT)
    place_plant(furn_b, furn_a, coll, w, 1, 15)

    # --- COZY SOFA NOOK (bottom-right on woven rug) ---
    set_tile(furn_b, w, 15, 12, T_SOFA_L)
    set_tile(furn_b, w, 16, 12, T_SOFA_M)
    set_tile(furn_b, w, 17, 12, T_SOFA_R)
    for sx in (15, 16, 17):
        set_tile(coll, w, sx, 12, T_COLLISION)
    set_tile(furn_b, w, 15, 14, T_COFFEE_L)
    set_tile(furn_b, w, 16, 14, T_COFFEE_R)
    set_tile(coll, w, 15, 14, T_COLLISION)
    set_tile(coll, w, 16, 14, T_COLLISION)
    set_tile(furn_b, w, 13, 14, T_ARMCHAIR_R)
    set_tile(coll, w, 13, 14, T_COLLISION)
    set_tile(furn_b, w, 18, 14, T_ARMCHAIR_L)
    set_tile(coll, w, 18, 14, T_COLLISION)
    set_tile(furn_b, w, 19, 12, T_LAMP_POST)
    set_tile(coll, w, 19, 12, T_COLLISION)
    place_bookshelf(furn_b, furn_a, coll, w, 22, 12)
    place_plant(furn_b, furn_a, coll, w, 22, 15)

    zones = [
        {
            "id": 1, "name": "Call Booth", "type": "zone", "x": 1 * 32, "y": 1 * 32, "width": 7 * 32, "height": 7 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "call-booth"},
                {"name": "zoneName", "type": "string", "value": "Private Call Booth"},
            ],
        },
        {
            "id": 2, "name": "Sofa Nook", "type": "zone", "x": 12 * 32, "y": 11 * 32, "width": 9 * 32, "height": 5 * 32,
            "properties": [
                {"name": "zoneId", "type": "string", "value": "sofa-nook"},
                {"name": "zoneName", "type": "string", "value": "Sofa Nook"},
            ],
        },
    ]
    spawns = [
        {"id": 10, "name": "spawn", "type": "spawn", "x": 9 * 32, "y": 10 * 32, "width": 32, "height": 32, "properties": [{"name": "default", "type": "bool", "value": True}]}
    ]
    objects = [
        {
            "id": 20, "name": "Loft Whiteboard", "type": "whiteboard", "x": 14 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "whiteboard"},
                {"name": "label", "type": "string", "value": "Indie Sprint Board"},
                {"name": "boardKey", "type": "string", "value": "indie-loft-board"},
            ],
        },
        {
            "id": 21, "name": "Loft TV", "type": "embed", "x": 19 * 32, "y": 1 * 32, "width": 32, "height": 32,
            "properties": [
                {"name": "objectType", "type": "string", "value": "embed"},
                {"name": "label", "type": "string", "value": "Team Notes & Links"},
                {"name": "url", "type": "string", "value": "https://en.wikipedia.org/wiki/Remote_work"},
            ],
        },
    ]

    data = make_tiled_map("Indie Dev Loft", w, h, floor, walls, furn_b, furn_a, coll, zones, spawns, objects)
    for out_dir in [ASSETS_MAPS, FE_MAPS, BE_SEED]:
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, "indie-loft.json"), "w") as f:
            json.dump(data, f, separators=(",", ":"))
    thumb = render_map_preview(tileset_canvas, w, h, floor, walls, furn_b, furn_a, factor=4)
    for out_dir in [ASSETS_MAPS, FE_MAPS]:
        write_png(os.path.join(out_dir, "indie-loft-thumb.png"), thumb.w, thumb.h, thumb.buf)


def main():
    tileset_canvas = generate_tileset()

    avatars = {
        "avatar_alex.png": {
            "style": "alex",
            "skin": (244, 202, 168, 255),
            "hair": (54, 38, 34, 255),
            "shirt": (72, 134, 224, 255),
            "accent": (244, 246, 250, 255),
            "pants": (58, 74, 102, 255),
            "shoe": (46, 52, 68, 255),
            "shoe_sole": (236, 240, 246, 255),
        },
        "avatar_maya.png": {
            "style": "maya",
            "skin": (248, 212, 184, 255),
            "hair": (92, 42, 106, 255),
            "shirt": (218, 98, 146, 255),
            "accent": (248, 242, 232, 255),
            "pants": (56, 58, 76, 255),
            "shoe": (74, 48, 56, 255),
            "shoe_sole": (44, 30, 38, 255),
        },
        "avatar_kai.png": {
            "style": "kai",
            "skin": (228, 178, 140, 255),
            "hair": (36, 44, 62, 255),
            "shirt": (46, 154, 114, 255),
            "accent": (42, 48, 62, 255),
            "pants": (166, 142, 108, 255),
            "shoe": (118, 78, 54, 255),
            "shoe_sole": (234, 228, 216, 255),
        },
        "avatar_luna.png": {
            "style": "luna",
            "skin": (246, 206, 176, 255),
            "hair": (136, 66, 42, 255),
            "shirt": (226, 158, 56, 255),
            "accent": (248, 240, 220, 255),
            "pants": (54, 72, 108, 255),
            "shoe": (106, 68, 46, 255),
            "shoe_sole": (68, 44, 32, 255),
        },
        "avatar_leo.png": {
            "style": "leo",
            "skin": (236, 192, 156, 255),
            "hair": (214, 166, 74, 255),
            "shirt": (204, 68, 76, 255),
            "accent": (246, 244, 238, 255),
            "pants": (50, 66, 98, 255),
            "shoe": (54, 58, 72, 255),
            "shoe_sole": (240, 242, 248, 255),
        },
        "avatar_zoe.png": {
            "style": "zoe",
            "skin": (250, 214, 190, 255),
            "hair": (56, 168, 162, 255),
            "shirt": (138, 102, 214, 255),
            "accent": (248, 246, 252, 255),
            "pants": (52, 54, 74, 255),
            "shoe": (76, 56, 102, 255),
            "shoe_sole": (242, 238, 248, 255),
        },
        "avatar_omar.png": {
            "style": "omar",
            "skin": (166, 114, 82, 255),
            "hair": (38, 30, 32, 255),
            "hat": (216, 146, 52, 255),
            "shirt": (76, 118, 78, 255),
            "accent": (242, 238, 228, 255),
            "pants": (58, 62, 74, 255),
            "shoe": (92, 62, 44, 255),
            "shoe_sole": (224, 214, 198, 255),
        },
        "avatar_hana.png": {
            "style": "hana",
            "skin": (248, 216, 194, 255),
            "hair": (36, 34, 46, 255),
            "shirt": (244, 240, 232, 255),
            "accent": (214, 82, 86, 255),
            "pants": (48, 58, 86, 255),
            "shoe": (66, 44, 42, 255),
            "shoe_sole": (42, 28, 28, 255),
        },
        "avatar_rio.png": {
            "style": "rio",
            "skin": (216, 168, 130, 255),
            "hair": (42, 46, 58, 255),
            "shirt": (62, 70, 88, 255),
            "accent": (56, 196, 218, 255),
            "pants": (44, 48, 60, 255),
            "shoe": (48, 54, 68, 255),
            "shoe_sole": (56, 196, 218, 255),
        },
        "avatar_nina.png": {
            "style": "nina",
            "skin": (146, 94, 64, 255),
            "hair": (38, 26, 26, 255),
            "shirt": (214, 112, 76, 255),
            "accent": (246, 236, 216, 255),
            "pants": (62, 84, 118, 255),
            "shoe": (118, 76, 48, 255),
            "shoe_sole": (236, 224, 204, 255),
        },
    }
    for fname, spec in avatars.items():
        generate_avatar_spritesheet(fname, spec)

    build_startup_office(tileset_canvas)
    build_cozy_lounge(tileset_canvas)
    build_garden_campus(tileset_canvas)
    build_townhall_arena(tileset_canvas)
    build_indie_loft(tileset_canvas)
    print("Generated Pixo tileset, spritesheets, thumbnails, and 5 template maps.")


if __name__ == "__main__":
    main()
