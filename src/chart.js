// The results chart: your minute, and the same minute if nobody had pressed.

const AMBER = '#ffb052';
const BONE = '#ece5d8';
const INK = 'rgba(6, 8, 12, .85)';
const TOP = 24;                                              // room above the line for its label

// mine, nobody: lists of [time, brain, flow] covering the same period
export function drawChart(canvas, mine, nobody, labels) {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const g = canvas.getContext('2d');
  g.scale(ratio, ratio);
  if (mine.length < 2) return;

  const t0 = mine[0][0];
  const t1 = mine.at(-1)[0];
  const x = (t) => ((t - t0) / (t1 - t0)) * w;
  const y = (flow) => h - 3 - flow * (h - 3 - TOP);
  const trace = (points) => points.forEach(([t, , flow], i) => (i ? g.lineTo(x(t), y(flow)) : g.moveTo(x(t), y(flow))));

  const fill = g.createLinearGradient(0, TOP, 0, h);
  fill.addColorStop(0, 'rgba(255, 176, 82, .5)');
  fill.addColorStop(1, 'rgba(255, 176, 82, 0)');
  g.beginPath();
  g.moveTo(0, h);
  mine.forEach(([t, , flow]) => g.lineTo(x(t), y(flow)));
  g.lineTo(w, h);
  g.fillStyle = fill;
  g.fill();

  g.lineJoin = 'round';
  g.beginPath();
  trace(nobody);
  g.setLineDash([5, 5]);
  g.strokeStyle = BONE;
  g.globalAlpha = 0.75;
  g.lineWidth = 1.5;
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;

  g.beginPath();
  trace(mine);
  g.strokeStyle = AMBER;
  g.lineWidth = 2;
  g.stroke();

  const write = (words, at, height, align, colour) => {
    g.font = '500 15px "Instrument Sans", sans-serif';
    g.textAlign = align;
    g.lineWidth = 5;
    g.strokeStyle = INK;                                     // a dark edge, so it reads over the line
    g.strokeText(words, at, height);
    g.fillStyle = colour;
    g.fillText(words, at, height);
  };
  // keep the two labels apart when the player's line ends near the bottom
  const end = Math.min(y(mine.at(-1)[2]) - 9, h - 34);
  write(labels.nobody, w / 2, h - 13, 'center', BONE);
  write(labels.you, w - 2, end, 'right', AMBER);
}
