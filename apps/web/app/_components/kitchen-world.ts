// A small orthographic stage. All geometry is modelled in street coordinates
// so the buildings, shadows and rider share the same moving camera.
type Point = [number, number, number];
type Pair = [number, number];
type Paint = { depth: number; draw: () => void };

// Fractions of the delivery scroll range, with a final hold on the receipt.
const ARRIVE = 0.32;
const LOAD = 0.64;
const LEAVE = 0.94;
export function deliveryStatus(deliveryProgress: number) {
  if (deliveryProgress < ARRIVE) return "Rider arriving";
  if (deliveryProgress < LOAD) return "Loading the bike";
  if (deliveryProgress < LEAVE) return "Out for delivery";
  return "Delivered";
}
function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}
export function paintKitchenWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  pointer: number,
  chapter: number,
  seconds: number,
  reduced: boolean,
  deliveryProgress: number,
  release: number,
) {
  const angle =
    0.65 -
    0.46 * Math.sin(progress * Math.PI) +
    progress * 0.18 +
    pointer * 0.045;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  // A gentle push-in, framed so the roof and the plate edges stay in view.
  // On tall, narrow screens the plate is limited by width, so let it fill it.
  const fit =
    height > width * 1.05 ? width / 11.6 : Math.min(width / 13.2, height / 9.6);
  const zoom =
    fit *
    (1 + 0.12 * Math.sin(progress * Math.PI));
  const project = ([x, y, z]: Point): Pair => [
    width * 0.5 + (x * cos - z * sin) * zoom,
    height * 0.56 + ((x * sin + z * cos) * 0.49 - y * 0.88) * zoom,
  ];
  const queue: Paint[] = [];
  const polygon = (points: Point[], fill: string, stroke?: string) => {
    ctx.beginPath();
    points.forEach((point, i) => {
      const [x, y] = project(point);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
  };
  const line = (a: Point, b: Point, c: string, w = 0.025) => {
    const p = project(a),
      q = project(b);
    ctx.beginPath();
    ctx.moveTo(...p);
    ctx.lineTo(...q);
    ctx.strokeStyle = c;
    ctx.lineWidth = w * zoom;
    ctx.stroke();
  };
  const object = (x: number, z: number, draw: () => void) =>
    queue.push({ depth: x * sin + z * cos, draw });
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    top: string,
    front: string,
    side: string,
  ) => {
    const a = x + w,
      b = y + h,
      c = z + d;
    polygon(
      [
        [x, b, z],
        [a, b, z],
        [a, b, c],
        [x, b, c],
      ],
      top,
    );
    polygon(
      [
        [x, b, c],
        [a, b, c],
        [a, y, c],
        [x, y, c],
      ],
      front,
    );
    polygon(
      [
        [a, b, z],
        [a, b, c],
        [a, y, c],
        [a, y, z],
      ],
      side,
    );
  };
  const ellipse = (p: Point, rx: number, ry: number, color: string) => {
    const [x, y] = project(p);
    ctx.beginPath();
    ctx.ellipse(x, y, rx * zoom, ry * zoom, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const lettering = (
    x: number,
    y: number,
    z: number,
    label: string,
    size: number,
    color: string,
  ) => {
    const p = project([x, y, z]);
    ctx.save();
    ctx.transform(cos, sin * 0.49, 0, 0.88, p[0], p[1]);
    ctx.fillStyle = color;
    ctx.font = "800 " + zoom * size + "px Gabarito, sans-serif";
    ctx.fillText(label, 0, 0);
    ctx.restore();
  };
  ctx.clearRect(0, 0, width, height);
  // The grid is projected with the scene, including during the camera turn.
  for (let i = -22; i <= 22; i++) {
    line([i, -0.65, -22], [i, -0.65, 22], "#b5d5a816", 0.013);
    line([-22, -0.65, i], [22, -0.65, i], "#b5d5a816", 0.013);
  }
  {
    const scale = ctx.getTransform().a || 1;
    ctx.save();
    ctx.shadowColor = "rgba(18, 39, 31, 0.24)";
    ctx.shadowBlur = 1.1 * zoom * scale;
    ctx.shadowOffsetY = 0.45 * zoom * scale;
    polygon(
      [
        [-4.5, -0.55, -3.5],
        [4.5, -0.55, -3.5],
        [4.5, -0.55, 3.5],
        [-4.5, -0.55, 3.5],
      ],
      "#243e35",
    );
    ctx.restore();
  }
  box(-4.5, -0.55, -3.5, 9, 0.4, 7, "#698877", "#243e35", "#314c40");
  box(-4.5, -0.15, -3.5, 9, 0.15, 7, "#b5b49a", "#7d806a", "#858a75");
  box(-4.5, 0, 1.25, 9, 0.035, 1.65, "#495c55", "#38453d", "#38453d");
  for (let x = -4.4; x < 4.3; x += 0.9)
    box(x, 0.042, 2.04, 0.45, 0.012, 0.065, "#edcc75", "#edcc75", "#edcc75");
  for (let i = 0; i < 6; i++)
    box(
      2.6,
      0.045,
      1.38 + i * 0.235,
      0.65,
      0.01,
      0.115,
      "#e5e1c9",
      "#e5e1c9",
      "#e5e1c9",
    );
  // Sidewalk pavers and curb.
  for (let x = -4.45; x < 4.5; x += 0.52) {
    box(x, 0.02, 0.98, 0.5, 0.1, 0.23, "#e2d9b9", "#aaa98e", "#999a80");
  }
  const tree = (x: number, z: number, s: number) => {
    object(x, z, () => {
      ellipse([x, 0.03, z], 0.53 * s, 0.2 * s, "#364c3966");
      box(
        x - 0.27 * s,
        0,
        z - 0.24 * s,
        0.54 * s,
        0.18,
        0.48 * s,
        "#ad8c67",
        "#8c6846",
        "#76553b",
      );
      box(
        x - 0.07 * s,
        0.18,
        z - 0.07 * s,
        0.14 * s,
        0.83 * s,
        0.14 * s,
        "#ac855c",
        "#9c7952",
        "#624b38",
      );
      const top: Point = [x, 1.2 * s, z];
      ellipse(top, 0.49 * s, 0.57 * s, "#3d6746");
      ellipse([x - 0.1 * s, 1.32 * s, z], 0.39 * s, 0.44 * s, "#729453");
      ellipse([x - 0.16 * s, 1.42 * s, z], 0.25 * s, 0.29 * s, "#99ac68");
    });
  };
  tree(-3.75, -1.4, 1.1);
  tree(3.68, -2.5, 1.22);
  object(0, -1, () => {
    box(-2.85, 0, -2.7, 5.1, 2.28, 2.94, "#e5c69c", "#f2d7ab", "#bb996e");
    box(-2.98, 2.28, -2.83, 5.36, 0.17, 3.2, "#a66343", "#a96541", "#854733");
    box(-2.82, 2.45, -2.67, 5.04, 0.07, 2.88, "#b37a53", "#d79c71", "#965d40");
    for (let x = -2.68; x < 2.15; x += 0.19)
      line([x, 2.53, -2.64], [x, 2.53, 0.17], "#d398678c", 0.032);
    box(-2.18, 2.52, -2.2, 1.05, 0.52, 0.8, "#e1cfac", "#bac3ad", "#8a9c90");
    for (let y = 2.62; y < 2.99; y += 0.09)
      line([-2.06, y, -1.39], [-1.25, y, -1.39], "#586e62", 0.032);
    box(0.55, 2.52, -2.1, 0.47, 0.5, 0.45, "#b8beb0", "#9aab99", "#71887b");
    box(0.47, 2.99, -2.18, 0.63, 0.09, 0.61, "#dee0ce", "#bac4b3", "#89968a");
    // Deep shop window, mullions and warm light from the pass.
    box(-2.56, 0.37, 0.24, 3.04, 1.16, 0.06, "#aec5b3", "#214e43", "#203f34");
    for (let n = 0; n < 3; n++) {
      const x = -2.47 + n * 0.98;
      box(
        x,
        0.55,
        0.31,
        0.84,
        0.75,
        0.015,
        "#bea875",
        progress > 0.15
          ? n === 1
            ? "#ffcc70"
            : "#e0bc82"
          : n === 1
            ? "#deb873"
            : "#a3aa86",
        "#a5a27e",
      );
      if (chapter === 1 && n < 2) {
        // Draw the recessed cookline through this pane, before its glass and awning.
        const pane: Point[] = [
          [x, 0.55, 0.325],
          [x + 0.84, 0.55, 0.325],
          [x + 0.84, 1.3, 0.325],
          [x, 1.3, 0.325],
        ];
        ctx.save();
        ctx.beginPath();
        pane.forEach((corner, i) => {
          const point = project(corner);
          if (i === 0) ctx.moveTo(...point);
          else ctx.lineTo(...point);
        });
        ctx.closePath();
        ctx.clip();
        const centre = x + 0.33;
        const cycle = reduced ? 0.28 : (seconds * 0.82 + n * 0.46) % 1;
        const toss = Math.sin(cycle * Math.PI);
        const panY = 0.67 + 0.1 * toss;
        const tilt = -0.13 + 0.46 * Math.sin(2 * Math.PI * cycle);
        const pan = project([centre, panY, 0.17]);
        ctx.save();
        ctx.translate(...pan);
        ctx.rotate(tilt);
        ctx.lineCap = "round";
        ctx.lineWidth = 0.065 * zoom;
        ctx.strokeStyle = "#352e24";
        ctx.beginPath();
        ctx.moveTo(0.19 * zoom, 0);
        ctx.lineTo(0.44 * zoom, -0.09 * zoom);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.28 * zoom, 0.114 * zoom, 0, 0, Math.PI);
        ctx.fillStyle = "#263a35";
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(
          0,
          -0.018 * zoom,
          0.28 * zoom,
          0.075 * zoom,
          0,
          0,
          2 * Math.PI,
        );
        ctx.fillStyle = "#52625b";
        ctx.fill();
        ctx.restore();
        for (let k = 0; k < 5; k++) {
          const dx = (k - 2) * 0.067;
          ellipse(
            [
              centre + dx + 0.13 * Math.sin(2 * Math.PI * cycle),
              panY + 0.07 + (0.29 + 0.025 * k) * toss,
              0.17,
            ],
            0.053,
            0.041,
            k % 2 ? "#e39c38" : "#af5e2b",
          );
        }
        ctx.restore();
      }
      line([x + 0.07, 0.58, 0.33], [x + 0.65, 1.26, 0.33], "#f5e4b85c", 0.045);
    }
    box(-2.61, 0.31, 0.24, 3.14, 0.12, 0.2, "#917151", "#714e35", "#795437");
    // Enamel bowls on the pass and a printed ticket when payment arrives.
    for (const x of [-2.21, -1.91, -1.61]) {
      ellipse([x, 0.51, 0.42], 0.13, 0.075, "#7a6448");
      ellipse([x, 0.54, 0.42], 0.14, 0.055, "#f6e4bf");
      ellipse([x, 0.55, 0.42], 0.105, 0.039, "#b86836");
    }
    {
      const drop =
        chapter === 0 && !reduced ? 0.75 * (1 - ease(seconds / 0.75)) : 0;
      box(
        -0.38,
        0.82 + drop,
        0.34,
        0.39,
        0.47,
        0.018,
        "#fff7db",
        "#fff3d5",
        "#dbcbac",
      );
      line(
        [-0.33, 1.17 + drop, 0.37],
        [-0.07, 1.17 + drop, 0.37],
        "#526a51",
        0.018,
      );
      line(
        [-0.33, 1.1 + drop, 0.37],
        [-0.12, 1.1 + drop, 0.37],
        "#526a51",
        0.018,
      );
    }
    // The leaf swings outward on its left jamb; the opening stays recessed.
    box(0.76, 0.05, 0.24, 1.14, 1.61, 0.08, "#395746", "#1c3329", "#2c493e");
    const swing =
      ease(release / 0.28) *
      (1 - ease((release - 0.72) / 0.28)) *
      Math.PI *
      0.49;
    const doorPoint = (u: number, y: number): Point => [
      0.78 + u * Math.cos(swing),
      y,
      0.33 + u * Math.sin(swing),
    ];
    const panel = (
      left: number,
      right: number,
      bottom: number,
      top: number,
      colour: string,
    ) =>
      polygon(
        [
          doorPoint(left, bottom),
          doorPoint(right, bottom),
          doorPoint(right, top),
          doorPoint(left, top),
        ],
        colour,
      );
    panel(0, 1.1, 0.12, 1.62, "#315644");
    panel(0.1, 0.99, 0.5, 1.49, "#799785");
    line(doorPoint(0.86, 0.65), doorPoint(0.86, 0.84), "#f5b52e", 0.055);
    box(-2.64, 1.79, 0.26, 4.68, 0.39, 0.12, "#38684d", "#154c38", "#1a3a2c");
    lettering(-2.09, 1.87, 0.4, "NKECHI’S KITCHEN", 0.315, "#f9edd4");
    for (let n = 0; n < 15; n++) {
      const x = -2.74 + n * 0.325,
        c = n % 2 ? "#f9ead0" : "#528660";
      polygon(
        [
          [x, 1.76, 0.3],
          [x + 0.327, 1.76, 0.3],
          [x + 0.327, 1.53, 0.91],
          [x, 1.53, 0.91],
        ],
        c,
      );
      box(x, 1.4, 0.88, 0.326, 0.13, 0.05, c, n % 2 ? "#dfcdab" : "#376a48", c);
    }
    for (let n = 0; n < 3; n++) {
      const z = -2.41 + n * 0.8;
      box(2.25, 0.68, z, 0.04, 0.91, 0.55, "#8b8367", "#947a55", "#486452");
      box(
        2.3,
        0.74,
        z + 0.04,
        0.015,
        0.79,
        0.47,
        "#937e62",
        "#947a55",
        "#91a08a",
      );
    }
    box(0.66, 0, 0.27, 1.37, 0.12, 0.52, "#c4b293", "#a4987e", "#8e826c");
  });
  tree(-3.46, 0.48, 0.9);
  tree(3.48, 0.37, 0.83);
  // Sandwich board and two outdoor stools.
  object(-1.9, 0.76, () => {
    box(-2.0, 0.03, 0.62, 0.27, 0.32, 0.28, "#e0ab4e", "#ae813b", "#8f6833");
  });
  object(0.2, 0.84, () => {
    box(-0.04, 0.02, 0.7, 0.48, 0.65, 0.12, "#e6c794", "#a47e59", "#805d3f");
    box(0.0, 0.12, 0.83, 0.4, 0.49, 0.02, "#34523c", "#324e3c", "#243c2c");
    lettering(0.055, 0.41, 0.86, "MENU", 0.107, "#f6e5b7");
  });
  if (chapter === 1) {
    object(-0.95, 1.03, () => {
      for (const [index, x] of [-2.14, -1.16].entries()) {
        const panY = 0.72;
        for (let k = 0; k < 6; k++) {
          const rise = reduced
            ? (k + 0.5) / 6
            : (seconds * 0.53 + k / 6 + index * 0.15) % 1;
          const drift = 0.2 * Math.sin(rise * 5 + index) + 0.3 * rise;
          ellipse(
            [x + drift, panY + 0.24 + 1.4 * rise, 0.84 + 0.26 * rise],
            0.08 + 0.14 * rise,
            0.12 + 0.14 * rise,
            `rgba(251,246,224,${0.38 * Math.sin(Math.PI * rise)})`,
          );
        }
      }
    });
  }
  const arriving = reduced
    ? Number(deliveryProgress >= ARRIVE * 0.5)
    : ease(deliveryProgress / ARRIVE);
  const loading = reduced
    ? Number(deliveryProgress >= LOAD)
    : ease((deliveryProgress - ARRIVE) / (LOAD - ARRIVE));
  const leaving = reduced
    ? Number(deliveryProgress >= LEAVE)
    : ease((deliveryProgress - LOAD) / (LEAVE - LOAD));
  const riderX = -7.5 + 8.9 * arriving + 13 * leaving;
  const onPlate = (x: number) =>
    reduced ? 1 : ease((x + 5.1) / 1.1) * ease((4.4 - x) / 1.1);
  if (chapter === 3 && deliveryProgress < LEAVE)
    object(riderX, 2.52, () => {
      const x = riderX,
        z = 2.51;
      ctx.save();
      ctx.globalAlpha = onPlate(x);
      ellipse([x, 0.04, z], 0.75, 0.15, "#27382f77");
      for (const dx of [-0.43, 0.45]) {
        ellipse([x + dx, 0.25, z + 0.02], 0.17, 0.21, "#243a32");
        ellipse([x + dx, 0.25, z + 0.02], 0.088, 0.112, "#b8b7a1");
      }
      box(
        x - 0.57,
        0.38,
        z - 0.23,
        0.76,
        0.27,
        0.37,
        "#e6b448",
        "#d49528",
        "#ae7723",
      );
      box(
        x - 0.08,
        0.66,
        z - 0.14,
        0.45,
        0.13,
        0.28,
        "#514e3a",
        "#3a4033",
        "#31392e",
      );
      line([x + 0.24, 0.46, z], [x + 0.44, 0.91, z], "#d5c7a0", 0.08);
      ellipse([x + 0.12, 0.95, z], 0.145, 0.23, "#3b7355");
      ellipse([x + 0.15, 1.21, z], 0.118, 0.13, "#885c3d");
      ellipse([x + 0.15, 1.29, z], 0.145, 0.105, "#f7bc42");
      ctx.restore();
    });
  if (
    (chapter === 2 && release > 0.22) ||
    (chapter === 3 && deliveryProgress < LEAVE)
  ) {
    const t = chapter === 2 ? 0 : loading;
    const x = 1.44 * (1 - t) + (riderX - 0.3) * t;
    const glide = ease((release - 0.22) / 0.53);
    const z = 0.17 + 0.77 * glide + 1.57 * t;
    const y =
      0.12 + 0.35 * (1 - glide) + 0.53 * t + 0.16 * Math.sin(t * Math.PI);
    object(x, z + 0.65, () => {
      ctx.save();
      const reveal = ease((release - 0.22) / 0.13);
      ctx.globalAlpha = reveal * (t > 0 ? onPlate(x + 0.3) : 1);
      ellipse([x, 0.11, z], 0.32, 0.12, "#38463244");
      box(
        x - 0.24,
        y,
        z - 0.15,
        0.48,
        0.5,
        0.32,
        "#edc27c",
        "#dba562",
        "#b3814b",
      );
      box(
        x - 0.2,
        y + 0.47,
        z - 0.16,
        0.4,
        0.085,
        0.34,
        "#f1d79a",
        "#e8bb75",
        "#bd8c52",
      );
      box(
        x - 0.067,
        y + 0.16,
        z + 0.178,
        0.14,
        0.16,
        0.008,
        "#0d5c45",
        "#0d5c45",
        "#0d5c45",
      );
      line([x - 0.12, y + 0.55, z], [x - 0.1, y + 0.69, z], "#865e34", 0.026);
      line([x - 0.1, y + 0.69, z], [x + 0.1, y + 0.69, z], "#865e34", 0.026);
      line([x + 0.1, y + 0.69, z], [x + 0.12, y + 0.55, z], "#865e34", 0.026);
      ctx.restore();
    });
  }
  queue.sort((a, b) => a.depth - b.depth).forEach((item) => item.draw());
}
