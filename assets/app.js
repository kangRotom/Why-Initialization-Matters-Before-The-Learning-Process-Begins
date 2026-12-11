const get = id => document.getElementById(id);
const colors = {green: "#00664d", orange: "#a54313", blue: "#235982", grid: "#c9d5ca", text: "#465d53"};
const scientific = value => value.toExponential(2);
const chainDepth = 100;

function plotLine(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawPlot(id, series, options) {
  const canvas = get(id);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);

  const left = 47, right = width - (options.endLabels ? 112 : 14);
  const top = 16, bottom = height - 37;
  const xMin = options.xMin ?? 0;
  const x = step => left + (step - xMin) * (right - left) / (options.steps - xMin);
  const y = exponent => bottom - (exponent - options.low) * (bottom - top) / (options.high - options.low);
  const pointY = value => y(Math.max(options.low, Math.min(options.high, Math.log10(value))));
  const plottable = value => value > 0 && Number.isFinite(value);
  ctx.font = "11px system-ui";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 1;
  ctx.textAlign = "right";
  for (const tick of options.ticks) {
    const target = options.targets?.includes(tick);
    ctx.strokeStyle = tick === 0 || target ? colors.text : colors.grid;
    ctx.setLineDash(target ? [4, 4] : []);
    plotLine(ctx, left, y(tick), right, y(tick));
    ctx.setLineDash([]);
    ctx.fillStyle = colors.text;
    ctx.fillText(tick === 0 ? "1" : options.tickLabels?.[tick] ?? "10^" + tick, left - 5, y(tick));
  }

  ctx.textAlign = "center";
  for (const tick of options.xTicks) {
    ctx.strokeStyle = colors.grid;
    plotLine(ctx, x(tick), top, x(tick), bottom);
    ctx.fillText(String(tick), x(tick), bottom + 11);
  }
  ctx.fillText(options.xLabel, (left + right) / 2, bottom + 28);

  if (options.cursor !== undefined) {
    ctx.strokeStyle = colors.text;
    ctx.setLineDash([2, 3]);
    plotLine(ctx, x(options.cursor), top, x(options.cursor), bottom);
    ctx.setLineDash([]);
  }

  for (const line of series) {
    ctx.strokeStyle = line.color;
    ctx.fillStyle = line.color;
    ctx.lineWidth = 2;
    ctx.setLineDash(line.dash || []);
    ctx.beginPath();
    let connected = false;
    line.values.forEach((value, index) => {
      if (!plottable(value)) {
        connected = false;
        return;
      }
      const px = x(index + xMin);
      const py = pointY(value);
      if (connected) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      connected = true;
    });
    ctx.stroke();
    ctx.setLineDash([]);
    line.values.forEach((value, index) => {
      if (!plottable(value)) return;
      const exponent = Math.log10(value);
      const px = x(index + xMin);
      const py = pointY(value);
      if (exponent > options.high || exponent < options.low) {
        const direction = exponent > options.high ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(px, py + direction * 7);
        ctx.lineTo(px - 4, py - direction);
        ctx.lineTo(px + 4, py - direction);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, index + xMin === options.marker ? 4 : 1.8, 0, 2 * Math.PI);
        ctx.fill();
      }
    });
    if (options.endLabels && line.values.length) {
      const index = line.values.length - 1;
      ctx.textAlign = "left";
      ctx.fillText(line.label, x(index + xMin) + 6, pointY(line.values[index]) + line.labelOffset);
    }
    if (line.stop !== undefined) {
      ctx.strokeStyle = line.color;
      ctx.setLineDash([4, 3]);
      plotLine(ctx, x(line.stop), top, x(line.stop), bottom);
      ctx.setLineDash([]);
    }
  }
}

function magnitude(value) {
  return value < 0.0001 ? scientific(value) : value.toLocaleString("en-US", {maximumFractionDigits: 5});
}

function renderChain() {
  const depth = Number(get("depth").value);
  const multipliers = [
    {factor: 1.1, name: "1.1×", color: colors.orange, labelOffset: -13},
    {factor: 1, name: "1×", color: colors.green, dash: [2, 3], labelOffset: 0},
    {factor: 0.9, name: "0.9×", color: colors.blue, dash: [5, 3], labelOffset: 13}
  ];
  const series = multipliers.map(({factor, name, color, dash, labelOffset}) => ({
    values: Array.from({length: depth + 1}, (_, index) => factor ** index),
    label: name + " · " + formatLoss(factor ** depth), color, dash,
    labelOffset: depth < 20 ? labelOffset : 0
  }));
  get("depth-value").value = depth;
  get("chain-readout").value = series.map(line => line.label).join(", ");
  drawPlot("chain", series, {steps: chainDepth, low: -5, high: 5, ticks: [-5,-4,-2,0,2,4,5], tickLabels: {"-2":"0.01","2":"100"}, targets: [-2,2], xTicks: [0,25,50,75,100], xLabel:"Layers crossed", cursor:depth, marker:depth, endLabels:true});
}

function varianceMultipliers(fanIn, fanOut, rule) {
  const variance = {xavier: 2 / (fanIn + fanOut), forward: 1 / fanIn, backward: 1 / fanOut}[rule];
  return {forward: fanIn * variance, backward: fanOut * variance};
}

function renderXavierTrack(cell, value, minExponent, maxExponent) {
  const position = exponent => (exponent - minExponent) / (maxExponent - minExponent) * 100;
  const end = position(Math.log2(value));
  const baseline = position(0);
  const track = cell.querySelector(".xavier-track");
  cell.querySelector(".xavier-value").textContent = magnitude(value) + "×";
  track.style.setProperty("--position", end + "%");
  track.style.setProperty("--start", Math.min(end, baseline) + "%");
  track.style.setProperty("--distance", Math.abs(end - baseline) + "%");
}

function renderXavier() {
  const [inputWidth, outputWidth] = ["input", "output"].map(side =>
    Number(document.querySelector(`input[name="xavier-${side}-width"]:checked`).value));
  for (const row of get("xavier-rules").querySelectorAll("tbody tr")) {
    const multipliers = varianceMultipliers(inputWidth, outputWidth, row.dataset.rule);
    for (const cell of row.querySelectorAll("[data-pass]")) {
      renderXavierTrack(cell, multipliers[cell.dataset.pass], -2, 2);
    }
    const worstFold = Math.max(multipliers.forward, multipliers.backward,
      1 / multipliers.forward, 1 / multipliers.backward);
    renderXavierTrack(row.querySelector(".xavier-gap"), worstFold, 0, 2);
  }
  const xavier = varianceMultipliers(inputWidth, outputWidth, "xavier");
  const retained = Math.round(xavier.forward * xavier.backward * 100);
  get("xavier-pair").value = `Across ${inputWidth} → ${outputWidth} → ${inputWidth}, Xavier retains ${retained}% of the starting variance in either direction.`;
}

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
}

function normalSample(random) {
  return Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
}

const layerWidths = [4, 12, 12, 12, 12, 12, 12, 1];
const trainingSteps = 30;
const learningRate = 0.02;
const dataRandom = randomGenerator(89);
const examples = Array.from({length: 32}, () => {
  const input = Array.from({length: 4}, () => 2 * dataRandom() - 1);
  const [a, b, c, d] = input;
  return {input, target: 0.8 * a - 0.6 * b + 0.5 * Math.max(0, c + d)};
});

function makeLayers(scale) {
  const random = randomGenerator(1337);
  return layerWidths.slice(1).map((size, index) => {
    const fanIn = layerWidths[index];
    const isOutput = index === layerWidths.length - 2;
    const deviation = Math.sqrt((isOutput ? 1 : 2 * scale) / fanIn);
    const weights = Array.from({length: size}, () =>
      Array.from({length: fanIn}, () => deviation * normalSample(random)));
    return {weights, biases: Array(size).fill(0)};
  });
}

function forward(layers, input) {
  const activations = [input];
  layers.forEach(({weights, biases}, index) => {
    const previous = activations.at(-1);
    const output = weights.map((row, neuron) => {
      const z = row.reduce((sum, weight, j) => sum + weight * previous[j], biases[neuron]);
      return index === layers.length - 1 ? z : Math.max(0, z);
    });
    activations.push(output);
  });
  return activations;
}

function measureStep(layers) {
  const gradients = layers.map(({weights, biases}) => ({
    weights: weights.map(row => row.map(() => 0)), biases: biases.map(() => 0)
  }));
  let loss = 0;
  for (const {input, target} of examples) {
    const activations = forward(layers, input);
    const error = activations.at(-1)[0] - target;
    loss += 0.5 * error * error / examples.length;
    let delta = [error / examples.length];
    for (let index = layers.length - 1; index >= 0; index--) {
      const previous = activations[index];
      const gradient = gradients[index];
      const nextDelta = previous.map(() => 0);
      layers[index].weights.forEach((row, neuron) => {
        gradient.biases[neuron] += delta[neuron];
        row.forEach((weight, j) => {
          gradient.weights[neuron][j] += delta[neuron] * previous[j];
          nextDelta[j] += weight * delta[neuron];
        });
      });
      delta = nextDelta.map((value, j) => previous[j] > 0 ? value : 0);
    }
  }
  const rms = index => {
    const values = gradients[index].weights.flat();
    return Math.hypot(...values) / Math.sqrt(values.length);
  };
  return {gradients, loss, profile: layers.slice(0, -1).map((_, index) => rms(index))};
}

function train(scale) {
  const layers = makeLayers(scale);
  const measurements = [];
  for (let step = 0; step <= trainingSteps; step++) {
    const {gradients, loss, profile} = measureStep(layers);
    if (![loss, ...profile].every(Number.isFinite)) break;
    measurements.push({loss, profile});
    if (step === trainingSteps) break;
    layers.forEach((layer, index) => {
      layer.weights.forEach((row, neuron) => {
        layer.biases[neuron] -= learningRate * gradients[index].biases[neuron];
        row.forEach((weight, j) => {
          row[j] = weight - learningRate * gradients[index].weights[neuron][j];
        });
      });
    });
  }
  return measurements;
}

const runs = Object.fromEntries([0.25, 1, 4].map(scale => [scale, train(scale)]));

const trainingPanels = [
  {name: "¼ × He", scale: 0.25, color: colors.blue, dash: [5,3]},
  {name: "He", scale: 1, color: colors.green},
  {name: "4 × He", scale: 4, color: colors.orange, dash: [2,3]}
];

function formatLoss(value) {
  return value >= 100000 || (value > 0 && value < 0.001) ? scientific(value)
    : value.toLocaleString("en-US", {maximumSignificantDigits: value >= 100 ? 4 : 3});
}

function renderTraining() {
  const step = Number(get("step").value);
  get("step-value").value = step;
  get("step-once").disabled = step >= trainingSteps;

  const heInitial = runs[1][0].profile[0];
  const history = (metric) => trainingPanels.map(panel => {
    const run = runs[panel.scale];
    return {...panel, values: run.slice(0, step + 1).map(point => metric(point, run)),
      stop: step >= run.length ? run.length : undefined};
  });
  const updateMetric = point => point.profile[0] / heInitial;
  const lossMetric = (point, run) => point.loss / run[0].loss;
  const readMetric = metric => trainingPanels.map(({name, scale}) => {
    const run = runs[scale];
    const point = run[step];
    return name + ": " + (point ? formatLoss(metric(point, run)) + "×" : "diverged");
  }).join(" · ");
  const axisMax = step <= 5 ? 5 : Math.ceil(step / 5) * 5;
  const xTicks = [...new Set([0, Math.floor(axisMax/2), axisMax])];
  const historyOptions = {steps:axisMax, xTicks, xLabel:"Completed updates", cursor:step, marker:step};
  drawPlot("training-update", history(updateMetric),
    {...historyOptions, low:-3, high:4, ticks:[-3,-2,0,2,4]});
  const detail = get("loss-detail").checked;
  const lossAxis = detail
    ? {low:Math.log10(0.5), high:Math.log10(1.1),
      ticks:[Math.log10(0.5), Math.log10(0.6),Math.log10(0.8),0,Math.log10(1.1)],
      tickLabels:Object.fromEntries([0.5,0.6,0.8,1.1].map(value=>[Math.log10(value),String(value)]))}
    : {low:-1, high:4, ticks:[-1,0,1,2,3,4]};
  drawPlot("training-loss", history(lossMetric), {...historyOptions, ...lossAxis});
  get("training-update-readout").value = readMetric(updateMetric);
  get("training-loss-readout").value = readMetric(lossMetric);

  const profile = trainingPanels.map(panel => ({
    ...panel, values:runs[panel.scale][step]?.profile ?? []
  }));
  drawPlot("training-profile", profile, {xMin:1, steps:6, xTicks:[1,2,3,4,5,6], xLabel:"Hidden layer", low:-5, high:3, ticks:[-5,-4,-2,0,2,3]});
  get("training-profile").setAttribute("aria-label", "RMS gradients, layers 1–6. " + profile.map(line =>
    line.name + ": " + (line.values.length ? line.values.map(scientific).join(", ") : "diverged")).join(" · "));
  get("training-profile-readout").value = profile.map(line =>
    line.name + ": " + (line.values.length ? scientific(Math.min(...line.values)) + "–" + scientific(Math.max(...line.values)) : "diverged")).join(" · ");

  const high = runs[4];
  get("training-status").textContent = step === 0
    ? "Step once to compare the loss changes."
    : "After one update, loss at 4 × He rose from " + formatLoss(high[0].loss) + " to " + formatLoss(high[1].loss) + "." +
      (step >= high.length ? " Its run diverged at update " + high.length + "." : "");
}

get("step-once").addEventListener("click", () => {
  get("step").stepUp();
  renderTraining();
});
for (const [ids, render] of [
  [["depth"], renderChain],
  [["step", "loss-detail"], renderTraining]
]) {
  for (const id of ids) get(id).addEventListener("input", render);
  window.addEventListener("resize", render);
  render();
}
for (const input of document.querySelectorAll('input[name="xavier-input-width"], input[name="xavier-output-width"]')) {
  input.addEventListener("change", renderXavier);
}
renderXavier();
