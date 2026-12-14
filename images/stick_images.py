"""Explainer images for the Silksong Stick Tuning settings. Every zone is drawn from the same sums the game does."""
import math, os, sys
import cairocffi as cairo

W, H = 1600, 900
SURFACE = (0x19 / 255, 0x19 / 255, 0x19 / 255)
TEXT = (0xef / 255, 0xef / 255, 0xef / 255)
TEXT2 = (0x9c / 255, 0x9c / 255, 0x9c / 255)
BLUE = (0x33 / 255, 0x8c / 255, 0xed / 255)      # up
ORANGE = (0xe7 / 255, 0x66 / 255, 0x24 / 255)    # down
AQUA = (0x00 / 255, 0xa8 / 255, 0x88 / 255)      # walking
SIDE = (0x3d / 255, 0x3d / 255, 0x3d / 255)      # everything else on the stick
DEAD = (0x26 / 255, 0x26 / 255, 0x26 / 255)      # inner dead zone
RING = (0x8a / 255, 0x8a / 255, 0x8a / 255)

UP, DOWN, LEFT, RIGHT = (0, 1), (0, -1), (-1, 0), (1, 0)


def text(ctx, s, x, y, size=22, color=TEXT, weight='Regular', align='left'):
    family = 'Inter' if weight == 'Regular' else 'Inter ' + weight
    ctx.select_font_face(family, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(size)
    ext = ctx.text_extents(s)
    width = ext[4]
    if align == 'center':
        x -= width / 2
    elif align == 'right':
        x -= width
    ctx.set_source_rgb(*color)
    ctx.move_to(x, y)
    ctx.show_text(s)
    return width


def page(title, subtitle):
    surface = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    ctx = cairo.Context(surface)
    ctx.set_source_rgb(*SURFACE)
    ctx.paint()
    text(ctx, title, 70, 92, 44, TEXT, 'SemiBold')
    text(ctx, subtitle, 70, 136, 23, TEXT2)
    return surface, ctx


def rot(d, phi):
    c, s = math.cos(phi), math.sin(phi)
    return (d[0] * c - d[1] * s, d[0] * s + d[1] * c)


class Stick:
    def __init__(self, ctx, cx, cy, R, inner=0.2, outer=0.9):
        self.ctx, self.cx, self.cy, self.R, self.inner, self.outer = ctx, cx, cy, R, inner, outer

    def pt(self, p):
        return (self.cx + p[0] * self.R, self.cy - p[1] * self.R)

    def base(self):
        ctx = self.ctx
        ctx.arc(self.cx, self.cy, self.R, 0, 2 * math.pi)
        ctx.set_source_rgb(*SIDE)
        ctx.fill()

    def _fill(self, pts, color):
        ctx = self.ctx
        ctx.move_to(*self.pt(pts[0]))
        for p in pts[1:]:
            ctx.line_to(*self.pt(p))
        ctx.close_path()
        ctx.set_source_rgb(*color)
        ctx.fill_preserve()
        ctx.set_source_rgb(*SURFACE)       # a thin gap between zones
        ctx.set_line_width(2)
        ctx.stroke()

    def round_zone(self, d, thr, color):
        """Round dead zone: held when cos(angle from d) x strength is over thr."""
        phimax = math.acos(thr)
        n = 120
        pts = []
        for i in range(n + 1):
            phi = -phimax + 2 * phimax * i / n
            m = self.inner + (self.outer - self.inner) * thr / math.cos(phi)
            pts.append(tuple(m * v for v in rot(d, phi)))
        for i in range(n + 1):
            phi = phimax - 2 * phimax * i / n
            pts.append(rot(d, phi))
        self._fill(pts, color)

    def axis_zone(self, d, thr, color):
        """Per axis dead zone: only the part of the stick along d is judged."""
        yc = self.inner + (self.outer - self.inner) * thr
        phic = math.acos(min(1, yc))
        n = 120
        pts = [rot(d, -phic + 2 * phic * i / n) for i in range(n + 1)]
        self._fill(pts, color)

    def wedge(self, d, angle_deg, min_tilt, color):
        a = math.radians(angle_deg)
        n = 120
        pts = [tuple(min_tilt * v for v in rot(d, -a + 2 * a * i / n)) for i in range(n + 1)]
        pts += [rot(d, a - 2 * a * i / n) for i in range(n + 1)]
        self._fill(pts, color)

    def dead(self, square=False, label=True):
        ctx = self.ctx
        r = self.inner * self.R
        if square:
            # per axis: a cross of ignored bands, drawn as the two bands inside the stick
            ctx.save()
            ctx.arc(self.cx, self.cy, self.R, 0, 2 * math.pi)
            ctx.clip()
            ctx.rectangle(self.cx - r, self.cy - r, 2 * r, 2 * r)
            ctx.set_source_rgb(*DEAD)
            ctx.fill()
            ctx.restore()
        else:
            ctx.arc(self.cx, self.cy, r, 0, 2 * math.pi)
            ctx.set_source_rgb(*DEAD)
            ctx.fill()

    def rings(self):
        ctx = self.ctx
        ctx.set_line_width(2)
        ctx.set_source_rgb(*RING)
        ctx.arc(self.cx, self.cy, self.R, 0, 2 * math.pi)
        ctx.stroke()
        ctx.set_dash([7, 7])
        ctx.set_line_width(1.5)
        ctx.arc(self.cx, self.cy, self.outer * self.R, 0, 2 * math.pi)
        ctx.stroke()
        ctx.set_dash([])
        # a small cross at the center
        ctx.set_line_width(1.5)
        ctx.move_to(self.cx - 6, self.cy); ctx.line_to(self.cx + 6, self.cy)
        ctx.move_to(self.cx, self.cy - 6); ctx.line_to(self.cx, self.cy + 6)
        ctx.stroke()

    def label(self, s, p, size=22, color=TEXT, weight='Medium'):
        x, y = self.pt(p)
        text(self.ctx, s, x, y + size * 0.36, size, color, weight, 'center')


def legend(ctx, items, y=842, x=70):
    for color, name in items:
        ctx.set_source_rgb(*color)
        ctx.rectangle(x, y - 17, 22, 22)
        ctx.fill()
        if color in (DEAD,):
            ctx.set_source_rgb(*RING); ctx.set_line_width(1); ctx.rectangle(x + .5, y - 16.5, 21, 21); ctx.stroke()
        x += 32
        x += text(ctx, name, x, y, 21, TEXT2) + 44


def dashed_ring_key(ctx, y=842, x=940, s='Dashed ring: outer dead zone, full tilt from here out'):
    ctx.set_source_rgb(*RING)
    ctx.set_dash([7, 7]); ctx.set_line_width(1.5)
    ctx.move_to(x, y - 7); ctx.line_to(x + 40, y - 7); ctx.stroke()
    ctx.set_dash([])
    text(ctx, s, x + 52, y, 21, TEXT2)


def caption(ctx, cx, y, line1, line2=None):
    text(ctx, line1, cx, y, 24, TEXT, 'SemiBold', 'center')
    if line2:
        text(ctx, line2, cx, y + 32, 20, TEXT2, 'Regular', 'center')


def attack_stick(ctx, cx, cy, R, inner=0.2, outer=0.9, up=0.5, down=0.5, shape='round', labels=True, ud=0.68, side=0.66):
    s = Stick(ctx, cx, cy, R, inner, outer)
    s.base()
    if shape == 'round':
        s.round_zone(UP, up, BLUE)
        s.round_zone(DOWN, down, ORANGE)
        s.dead()
    else:
        s.dead(square=True)
        s.axis_zone(UP, up, BLUE)
        s.axis_zone(DOWN, down, ORANGE)
    s.rings()
    if labels:
        s.label('Up', (0, ud))
        s.label('Down', (0, -ud))
        s.label('Side', (-side, 0), color=TEXT)
        s.label('Side', (side, 0), color=TEXT)
    return s


def save(surface, out, name):
    path = os.path.join(out, name)
    surface.write_to_png(path)
    print(path)


def image1(out):
    surface, ctx = page('How the game picks an attack direction',
                        'The left stick seen from above, with the game\'s own values. These are also the mod\'s defaults.')
    cx, cy, R = 470, 500, 290
    s = attack_stick(ctx, cx, cy, R, labels=False)
    s.label('Up attack', (0, 0.70), 26)
    s.label('Down attack', (0, -0.70), 26)
    s.label('Side attack', (-0.62, 0), 24)
    s.label('Side attack', (0.62, 0), 24)
    s.label('Ignored', (0, -0.115), 17, TEXT2, 'Regular')
    # clock marks where the zones end at full tilt
    for deg, name in ((30, '2 o\'clock'), (-30, '4 o\'clock'), (210, '8 o\'clock'), (150, '10 o\'clock')):
        a = math.radians(deg)
        p = (math.cos(a), math.sin(a))
        x0, y0 = s.pt(p); x1, y1 = s.pt((p[0] * 1.06, p[1] * 1.06))
        ctx.set_source_rgb(*TEXT2); ctx.set_line_width(2)
        ctx.move_to(x0, y0); ctx.line_to(x1, y1); ctx.stroke()
        lx, ly = s.pt((p[0] * 1.10, p[1] * 1.10))
        text(ctx, name, lx, ly + 7, 20, TEXT2, 'Regular', 'left' if p[0] > 0 else 'right')

    x = 930
    y = 290
    notes = [
        (ORANGE, 'Down attack', ['The stick is in the orange zone at the moment', 'the swing starts, and Hornet is in the air.',
                                 'At full tilt that means past 4 or 8 o\'clock.', 'Straight down needs 55% tilt, a diagonal needs 70%.']),
        (BLUE, 'Up attack', ['The same shape, pointing up.']),
        (SIDE, 'Side attack', ['Everywhere else. A light diagonal while running', 'lands here, which is why down attacks get missed.']),
        (DEAD, 'Ignored', ['The inner dead zone. Under 20% tilt nothing counts.']),
    ]
    for color, name, lines in notes:
        ctx.set_source_rgb(*color)
        ctx.rectangle(x, y - 20, 24, 24); ctx.fill()
        if color == DEAD:
            ctx.set_source_rgb(*RING); ctx.set_line_width(1); ctx.rectangle(x + .5, y - 19.5, 23, 23); ctx.stroke()
        text(ctx, name, x + 38, y, 26, TEXT, 'SemiBold')
        yy = y + 34
        for l in lines:
            text(ctx, l, x + 38, yy, 21, TEXT2)
            yy += 29
        y = yy + 26
    ctx.set_source_rgb(*RING); ctx.set_dash([7, 7]); ctx.set_line_width(1.5)
    ctx.move_to(x - 6, y - 8); ctx.line_to(x + 30, y - 8); ctx.stroke(); ctx.set_dash([])
    text(ctx, 'Dashed ring', x + 38, y, 26, TEXT, 'SemiBold')
    text(ctx, 'The outer dead zone. From 90% tilt out, the stick', x + 38, y + 34, 21, TEXT2)
    text(ctx, 'counts as pushed all the way.', x + 38, y + 63, 21, TEXT2)
    save(surface, out, '1 How the game picks an attack direction.png')


def three(out, name, title, subtitle, panels, legend_items, ring_key=True):
    surface, ctx = page(title, subtitle)
    R = 215
    for i, (draw, c1, c2) in enumerate(panels):
        cx = 290 + i * 510
        draw(ctx, cx, 455, R)
        caption(ctx, cx, 455 + R + 52, c1, c2)
    legend(ctx, legend_items)
    if ring_key:
        dashed_ring_key(ctx)
    save(surface, out, name)


ATTACK_LEGEND = [(BLUE, 'Up attack'), (ORANGE, 'Down attack'), (SIDE, 'Side attack'), (DEAD, 'Ignored')]


def image2(out):
    three(out, '2 Down and Up thresholds.png', 'Down and Up thresholds',
          'How strongly the stick has to point down or up before it counts. Lower numbers make the zone bigger.',
          [(lambda c, x, y, R: attack_stick(c, x, y, R), 'Down 0.5, Up 0.5', 'The game'),
           (lambda c, x, y, R: attack_stick(c, x, y, R, down=0.35), 'Down 0.35, Up 0.5', 'Down reaches closer to level'),
           (lambda c, x, y, R: attack_stick(c, x, y, R, down=0.25, up=0.25), 'Down 0.25, Up 0.25', 'Both wide, little room left for side attacks')],
          ATTACK_LEGEND)


def walk_stick(ctx, cx, cy, R, thr, at=0.71, stands=True):
    s = Stick(ctx, cx, cy, R)
    s.base()
    s.round_zone(LEFT, thr, AQUA)
    s.round_zone(RIGHT, thr, AQUA)
    s.dead()
    s.rings()
    s.label('Left', (-at, 0), 22)
    s.label('Right', (at, 0), 22)
    if stands:
        s.label('Stands', (0, 0.72), 20, TEXT)
        s.label('Stands', (0, -0.72), 20, TEXT)


def image3(out):
    three(out, '3 Left and Right thresholds.png', 'Left and Right thresholds',
          'How strongly the stick has to point sideways before Hornet walks.',
          [(lambda c, x, y, R: walk_stick(c, x, y, R, 0.3), 'Left 0.3, Right 0.3', 'The game'),
           (lambda c, x, y, R: walk_stick(c, x, y, R, 0.15, stands=False), 'Left 0.15, Right 0.15', 'Walks with a lighter push'),
           (lambda c, x, y, R: walk_stick(c, x, y, R, 0.6, at=0.81), 'Left 0.6, Right 0.6', 'Easier to aim up or down without drifting')],
          [(AQUA, 'Walks that way'), (SIDE, 'Stands still'), (DEAD, 'Ignored')])


def image4(out):
    three(out, '4 Dead zone.png', 'Dead zone',
          'Inner is how far the stick moves before anything counts. Outer is where it counts as pushed all the way.',
          [(lambda c, x, y, R: attack_stick(c, x, y, R), 'Inner 0.2, Outer 0.9, Round', 'The game'),
           (lambda c, x, y, R: attack_stick(c, x, y, R, inner=0.1, outer=0.7, ud=0.54, side=0.42), 'Inner 0.1, Outer 0.7, Round', 'Every zone starts with less tilt'),
           (lambda c, x, y, R: attack_stick(c, x, y, R, shape='axis'), 'Inner 0.2, Outer 0.9, PerAxis', 'Up and down judged apart from left and right')],
          ATTACK_LEGEND)


def angle_stick(ctx, cx, cy, R, down_angle, up_angle, min_tilt, side_labels=True, size=22):
    s = Stick(ctx, cx, cy, R)
    s.base()
    s.wedge(UP, up_angle, min_tilt, BLUE)
    s.wedge(DOWN, down_angle, min_tilt, ORANGE)
    s.rings()
    s.label('Up', (0, 0.76), size)
    s.label('Down', (0, -0.76), size)
    if side_labels:
        s.label('Side', (-0.70, 0.10), 20)
        s.label('Side', (0.70, 0.10), 20)
    # the angle, marked just outside the stick from straight down to the edge of the zone
    a = math.radians(down_angle)
    ctx.set_source_rgb(*TEXT); ctx.set_line_width(2)
    ctx.move_to(cx, cy + R * 1.0); ctx.line_to(cx, cy + R * 1.09); ctx.stroke()
    ex, ey = cx + math.sin(a) * R, cy + math.cos(a) * R
    ctx.move_to(ex, ey); ctx.line_to(cx + math.sin(a) * R * 1.09, cy + math.cos(a) * R * 1.09); ctx.stroke()
    ctx.arc(cx, cy, R * 1.05, math.pi / 2 - a, math.pi / 2)
    ctx.stroke()
    lx = cx + math.sin(a / 2) * R * 1.15
    ly = cy + math.cos(a / 2) * R * 1.15
    text(ctx, '%d\u00b0' % down_angle, lx, ly + 8, 20, TEXT, 'Medium', 'center')


def image5(out):
    three(out, '5 Attack direction Angle rule.png', 'Attack direction: the Angle rule',
          'Goes by where the stick points, with one tilt for every direction. The thresholds are not used for attacks.',
          [(lambda c, x, y, R: angle_stick(c, x, y, R, 60, 60, 0.55), 'Down 60, Up 60, Minimum Tilt 0.55', 'Closest to vanilla'),
           (lambda c, x, y, R: angle_stick(c, x, y, R, 70, 60, 0.4), 'Down 70, Up 60, Minimum Tilt 0.4', 'EasierDownAttacks'),
           (lambda c, x, y, R: angle_stick(c, x, y, R, 75, 65, 0.35), 'Down 75, Up 65, Minimum Tilt 0.35', 'MostForgiving')],
          [(BLUE, 'Up attack'), (ORANGE, 'Down attack'), (SIDE, 'Side attack')], ring_key=False)


def image6(out):
    surface, ctx = page('Direction Memory and the attack buffer',
                        'A quick flick down, with attack pressed while the last swing is still finishing.')
    x0, x1 = 380, 1000
    t0, t1 = 0.0, 0.5
    def X(t):
        return x0 + (t - t0) / (t1 - t0) * (x1 - x0)
    rows = {'cool': 250, 'attack': 340, 'buffer': 430, 'stick': 540, 'memory': 630}
    hbar = 38
    swing = 0.27
    press = 0.15

    def bar(row, a, b, color, alpha=1.0):
        ctx.set_source_rgba(color[0], color[1], color[2], alpha)
        y = rows[row] - hbar / 2
        ctx.rectangle(X(a), y, X(b) - X(a), hbar)
        ctx.fill()

    def rowlabel(row, name, sub=None):
        text(ctx, name, 70, rows[row] + (0 if sub else 8), 23, TEXT, 'Medium')
        if sub:
            text(ctx, sub, 70, rows[row] + 27, 18, TEXT2)

    # time axis
    ay = 720
    ctx.set_source_rgb(*RING); ctx.set_line_width(1.5)
    ctx.move_to(x0, ay); ctx.line_to(x1, ay); ctx.stroke()
    for i in range(6):
        t = i * 0.1
        ctx.move_to(X(t), ay); ctx.line_to(X(t), ay + 8); ctx.stroke()
        text(ctx, '%.1f s' % t, X(t), ay + 34, 19, TEXT2, 'Regular', 'center')

    rowlabel('cool', 'Last swing', 'still on cooldown')
    bar('cool', 0.0, swing, (0.36, 0.36, 0.36))
    rowlabel('attack', 'Attack button', 'pressed early and held')
    bar('attack', press, 0.44, (0.62, 0.62, 0.62))
    rowlabel('buffer', 'Attack buffer', 'vanilla 0.16 s, presets 0.24 and 0.3')
    bar('buffer', press, press + 0.16, AQUA, 0.9)
    rowlabel('stick', 'Stick pointing down', 'a quick flick')
    bar('stick', 0.06, 0.21, ORANGE)
    rowlabel('memory', 'Direction Memory', '0.1 s here, MostForgiving 0.15')
    bar('memory', 0.21, 0.31, ORANGE, 0.45)

    # the swing
    ctx.set_source_rgb(*TEXT); ctx.set_line_width(2.5)
    ctx.move_to(X(swing), 196); ctx.line_to(X(swing), ay); ctx.stroke()
    text(ctx, 'The swing starts here', X(swing), 184, 22, TEXT, 'SemiBold', 'center')

    nx = 1050
    for row, a, b in (('buffer', 'The cooldown ends inside the buffer,', 'so the swing goes off.'),
                      ('stick', 'The stick has already left down.', 'Vanilla gives a side attack.'),
                      ('memory', 'Down still counts here.', 'Both presets give a down attack.')):
        text(ctx, a, nx, rows[row] - 5, 21, TEXT)
        text(ctx, b, nx, rows[row] + 23, 21, TEXT2)

    text(ctx, 'The game reads the stick when the swing starts, not when attack is pressed. Attack has to still be held at that moment.',
         70, 842, 21, TEXT2)
    save(surface, out, '6 Direction Memory and the attack buffer.png')


def image7(out):
    surface, ctx = page('Snapback Guard',
                        'A flick to the right, then letting go. The stick springs back past the middle before it settles.')
    x0, x1, yt, yb = 250, 1150, 215, 745
    t1 = 0.25
    def X(t): return x0 + t / t1 * (x1 - x0)
    def Y(v): return (yt + yb) / 2 - v * (yb - yt) / 2

    # the guard's box: opposite side, under Guard Tilt, for Guard Time after the stick leaves the right
    left_at = 0.0885
    ctx.set_source_rgba(AQUA[0], AQUA[1], AQUA[2], 0.28)
    ctx.rectangle(X(left_at), Y(0), X(left_at + 0.1) - X(left_at), Y(-0.8) - Y(0))
    ctx.fill()

    # axes
    ctx.set_source_rgb(*RING); ctx.set_line_width(1.5)
    ctx.move_to(x0, Y(0)); ctx.line_to(x1, Y(0)); ctx.stroke()
    ctx.move_to(x0, yt); ctx.line_to(x0, yb); ctx.stroke()
    for v, name in ((1, 'Full right'), (0, 'Middle'), (-1, 'Full left')):
        text(ctx, name, x0 - 18, Y(v) + 7, 20, TEXT2, 'Regular', 'right')
    for i in range(6):
        t = i * 0.05
        ctx.set_source_rgb(*RING)
        ctx.move_to(X(t), yb); ctx.line_to(X(t), yb + 8); ctx.stroke()
        text(ctx, '%.2f s' % t, X(t), yb + 34, 19, TEXT2, 'Regular', 'center')

    # where walking starts in the game: 0.3 after the dead zone is 41% tilt
    ctx.set_dash([7, 7]); ctx.set_source_rgb(*RING); ctx.set_line_width(1.5)
    for v in (0.41, -0.41):
        ctx.move_to(x0, Y(v)); ctx.line_to(x1, Y(v)); ctx.stroke()
    ctx.set_source_rgb(*AQUA)
    ctx.move_to(x0, Y(-0.8)); ctx.line_to(x1, Y(-0.8)); ctx.stroke()
    ctx.set_dash([])
    text(ctx, 'Hornet walks right above this', x1 + 16, Y(0.41) + 7, 20, TEXT2)
    text(ctx, 'Hornet walks left below this', x1 + 16, Y(-0.41) + 7, 20, TEXT2)
    text(ctx, 'Guard Tilt 0.8', x1 + 16, Y(-0.8) + 7, 20, TEXT)

    # the stick
    pts = [(0, 0), (0.012, 0.05), (0.03, 1), (0.078, 1), (0.085, 0.75), (0.092, 0.05), (0.097, -0.38), (0.103, -0.58),
           (0.110, -0.50), (0.118, -0.22), (0.126, 0.04), (0.134, 0.10), (0.145, 0.03), (0.16, 0), (0.25, 0)]
    def curve(points, color, width):
        ctx.set_source_rgb(*color); ctx.set_line_width(width)
        ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.move_to(X(points[0][0]), Y(points[0][1]))
        for t, v in points[1:]:
            ctx.line_to(X(t), Y(v))
        ctx.stroke()
    curve(pts, TEXT, 3.5)
    # the part of the spring back that the game acts on
    dip = [(0.0974, -0.41), (0.103, -0.58), (0.110, -0.50), (0.1126, -0.41)]
    curve(dip, ORANGE, 5)

    text(ctx, 'Flick right', X(0.054), Y(1) - 16, 21, TEXT, 'Medium', 'center')
    text(ctx, 'Let go', X(0.086) + 14, Y(0.78), 21, TEXT, 'Medium')
    # callouts
    nx = X(0.195)
    text(ctx, 'The spring back', nx, Y(-0.56), 21, TEXT, 'SemiBold')
    text(ctx, 'One frame of this turns Hornet around in the game.', nx, Y(-0.56) + 29, 20, TEXT2)
    text(ctx, 'Guard Time 0.1', X(left_at + 0.05), Y(-0.8) - 14, 20, TEXT, 'Medium', 'center')

    text(ctx, 'Vanilla has no guard. EasierDownAttacks uses 0.1 seconds and 0.8, shown here. MostForgiving uses 0.12 seconds and 0.85.',
         70, 832, 20, TEXT2)
    text(ctx, 'A real turn goes past Guard Tilt and counts right away. The curve is drawn to show the idea, it isn\'t measured from a controller.', 70, 862, 20, TEXT2)
    save(surface, out, '7 Snapback Guard.png')


def image0(out):
    surface, ctx = page('Three presets',
                        'Vanilla is the game. The other two change where attacks come from on the stick and how forgiving the timing is.')
    cols = [600, 960, 1320]
    names = ['Vanilla', 'EasierDownAttacks', 'MostForgiving']
    subs = ['The game, the mod changes nothing', 'Wider down, lighter push', 'Further on everything']
    cy, R = 365, 128
    for i, cx in enumerate(cols):
        text(ctx, names[i], cx, 196, 27, TEXT, 'SemiBold', 'center')
        text(ctx, subs[i], cx, 224, 18, TEXT2, 'Regular', 'center')
    s = attack_stick(ctx, cols[0], cy, R, labels=False)
    s.label('Up', (0, 0.70), 19); s.label('Down', (0, -0.70), 19)
    angle_stick(ctx, cols[1], cy, R, 70, 60, 0.4, side_labels=False, size=19)
    angle_stick(ctx, cols[2], cy, R, 75, 65, 0.35, side_labels=False, size=19)

    rows = [
        ('An attack goes by', ['the Up and Down thresholds', 'where the stick points', 'where the stick points']),
        ('Down attack zone', ['up to 60° off straight down', '70° off straight down', '75° off straight down']),
        ('Tilt needed', ['55% to 88%', '40%', '35%']),
        ('A flick still counts for', ['no time', '0.1 seconds', '0.15 seconds']),
        ('Attack faces a flick', ['no', 'no', 'for 0.1 seconds']),
        ('Early attack press kept for', ['0.16 s, button held', '0.24 s, button held', '0.3 s, a tap is enough']),
        ('Early jump press kept for', ['0.04 seconds', '0.04 seconds', '0.1 seconds']),
        ('Snapback guard', ['off', '0.1 seconds', '0.12 seconds']),
    ]
    y = 560
    for label, values in rows:
        ctx.set_source_rgb(0.2, 0.2, 0.2); ctx.set_line_width(1)
        ctx.move_to(70, y - 26); ctx.line_to(1530, y - 26); ctx.stroke()
        text(ctx, label, 70, y, 20, TEXT2)
        for cx, v in zip(cols, values):
            text(ctx, v, cx, y, 20, TEXT, 'Regular', 'center')
        y += 37
    legend(ctx, [(BLUE, 'Up attack'), (ORANGE, 'Down attack'), (SIDE, 'Side attack'), (DEAD, 'Ignored')], y=866)
    save(surface, out, '0 Presets compared.png')


def thumbnail(out):
    """Image 1's stick with nothing around it, drawn big enough to read at thumbnail size."""
    surface = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    ctx = cairo.Context(surface)
    ctx.set_source_rgb(*SURFACE)
    ctx.paint()
    cx, cy, R = W / 2, H / 2, 415
    s = attack_stick(ctx, cx, cy, R, labels=False)
    # heavier outline and ring than the full size images, they have to survive being shrunk
    ctx.set_source_rgb(*RING); ctx.set_line_width(4)
    ctx.arc(cx, cy, R, 0, 2 * math.pi); ctx.stroke()
    s.label('Up attack', (0, 0.70), 64, TEXT, 'SemiBold')
    s.label('Down attack', (0, -0.70), 64, TEXT, 'SemiBold')
    s.label('Side', (-0.60, 0), 58, TEXT, 'SemiBold')
    s.label('Side', (0.60, 0), 58, TEXT, 'SemiBold')
    save(surface, out, '8 Thumbnail stick zones.png')


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for f in (image0, image1, image2, image3, image4, image5, image6, image7, thumbnail):
        f(out)
