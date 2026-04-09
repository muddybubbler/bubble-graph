/**
 * Offline check: do any knob combos yield high Vmax but long 0→100 / 100→Vmax?
 * Mirrors computeGearboxLayout + computeStraightLineEstimates from index.html.
 * (UI meters use raw sec0100 / sec100v for bar width — not span-normalized.)
 */
function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

function computeGearboxLayout(lenNorm, spNorm) {
  var L = clamp((lenNorm + 1) * 0.5, 0, 1);
  var S = clamp((spNorm + 1) * 0.5, 0, 1);
  var nominalGears = clamp(5 + Math.round(3 * (0.42 * L + 0.58 * S)), 5, 8);
  var topCluster = clamp((L * 0.62 + 0.22) * clamp(1.2 - S, 0, 1.35) * 1.35, 0, 1);
  var gearOverload = clamp((nominalGears - 5) / 3, 0, 1);
  var cullIndex = clamp(0.75 * topCluster * (0.55 + 0.45 * gearOverload), 0, 1);
  var drop = 0;
  if (nominalGears >= 8) {
    if (cullIndex > 0.68) drop = 3;
    else if (cullIndex > 0.46) drop = 2;
    else if (cullIndex > 0.24) drop = 1;
  } else if (nominalGears === 7) {
    if (cullIndex > 0.58) drop = 2;
    else if (cullIndex > 0.26) drop = 1;
  } else if (nominalGears === 6) {
    if (cullIndex > 0.48) drop = 1;
  }
  var effectiveGears = clamp(nominalGears - drop, 5, 8);
  var culledTop = nominalGears - effectiveGears;
  return {
    L,
    S,
    nominalGears,
    effectiveGears,
    culledTop,
    cullIndex,
  };
}

function gearingExtremityNorm(lenNorm, spNorm) {
  return clamp(Math.sqrt(lenNorm * lenNorm + spNorm * spNorm) / Math.sqrt(2), 0, 1);
}

function computeStraightLineEstimates(fw, rw, gl, gs) {
  var lenN = (gl - 7) / 7;
  var spN = (gs - 7) / 7;
  var gbx = computeGearboxLayout(lenN, spN);
  var L = gbx.L;
  var S = gbx.S;
  var gExt = gearingExtremityNorm(lenN, spN);
  var gAmp = Math.pow(gExt, 1.42);

  var fwN = (fw - 7) / 7;
  var rwN = (rw - 7) / 7;
  var wingDrag = clamp(0.5 + 0.21 * fwN + 0.29 * rwN, 0.3, 1.22);
  var weatherDrag = 1;

  var baseV = 318;

  var gearReachMul = 0.91 + L * 0.13 + (S - 0.5) * 0.05 + gbx.effectiveGears * 0.009;
  var ratioCapKph = baseV * gearReachMul;
  var aeroCapKph = (baseV * 1.04) / Math.max(0.22, wingDrag * weatherDrag);

  var vmaxKph = Math.min(ratioCapKph, aeroCapKph);
  vmaxKph *= 1 - 0.078 * Math.pow(gExt, 1.18);
  vmaxKph = clamp(vmaxKph, 172, 348);

  var punch = clamp(1.05 - L * 0.38 - (wingDrag - 0.5) * 0.35, 0.42, 1.2);
  var sec0100 = clamp(2.7 + (1 / punch) * 1.75, 2.5, 6.2);
  sec0100 *= 1 + 0.52 * gAmp + 0.28 * gAmp * Math.pow(Math.max(0, lenN), 1.15);

  var span = Math.max(5, vmaxKph - 100);
  var topBog = L * clamp(1.05 - S, 0, 1.1) * 1.05;
  var sec100v =
    span * 0.044 * wingDrag * weatherDrag * (0.95 + topBog * 0.62 + gbx.cullIndex * 0.18);
  sec100v *= 1 + 0.72 * gAmp + 1.05 * topBog * gAmp + 0.55 * gbx.cullIndex * gAmp;
  sec100v = clamp(sec100v, 1.4, 28);

  return {
    vmaxKph,
    sec0100,
    sec100v,
    topBog,
    wingDrag,
    ratioCapKph,
    aeroCapKph,
    L,
    S,
    gExt,
    effectiveGears: gbx.effectiveGears,
  };
}

const KNOB_MAX = 14;
const results = [];
for (let fw = 0; fw <= KNOB_MAX; fw++) {
  for (let rw = 0; rw <= KNOB_MAX; rw++) {
    for (let gl = 0; gl <= KNOB_MAX; gl++) {
      for (let gs = 0; gs <= KNOB_MAX; gs++) {
        const e = computeStraightLineEstimates(fw, rw, gl, gs);
        results.push({ fw, rw, gl, gs, ...e });
      }
    }
  }
}

results.sort((a, b) => b.vmaxKph - a.vmaxKph);
const vmaxVals = results.map((r) => r.vmaxKph).sort((a, b) => a - b);
const p90 = vmaxVals[Math.floor(vmaxVals.length * 0.9)];

/** “High Vmax” = at or above ~90th percentile of grid */
const highV = results.filter((r) => r.vmaxKph >= p90);
/** Deliberately slow to reach that speed: both launch and high-speed pull are heavy */
const slowReach = highV.filter((r) => r.sec0100 >= 5.0 && r.sec100v >= 14);

console.log("Grid: 15^4 =", results.length, "combos (default circuit baseV=318, dry).");
console.log("Vmax range:", vmaxVals[0], "…", vmaxVals[vmaxVals.length - 1], "  p90 ≈", p90.toFixed(1));
console.log("Combos in top 10% Vmax:", highV.length);
console.log(
  "Of those, BOTH sec0100≥5.0 AND sec100v≥14 (slow to reach, still top-tier Vmax):",
  slowReach.length
);

const hiFast = highV.filter((r) => r.sec0100 <= 3.8 && r.sec100v <= 8);
console.log("Of those, sec0100≤3.8 AND sec100v≤8 (fast reach, still top-tier Vmax):", hiFast.length);

const band320 = results.filter((r) => r.vmaxKph >= 320);
let minS1 = 99,
  minS2 = 99,
  minBoth = null;
for (const r of band320) {
  if (r.sec100v < minS2) minS2 = r.sec100v;
  if (r.sec0100 < minS1) minS1 = r.sec0100;
  const sum = r.sec0100 + r.sec100v;
  if (!minBoth || sum < minBoth.sum) minBoth = { sum, ...r };
}
console.log("Vmax≥320: min 0→100 =", minS1.toFixed(2), "s  |  min 100→Vmax =", minS2.toFixed(2), "s");
console.log("Vmax≥320: smallest (0→100)+(100→Vmax):", minBoth.sum.toFixed(2), "s @ fw", minBoth.fw, "rw", minBoth.rw, "gl", minBoth.gl, "gs", minBoth.gs, "Vmax", minBoth.vmaxKph.toFixed(1));

const fast320 = band320.filter((r) => r.sec0100 <= minS1 + 0.35 && r.sec100v <= minS2 + 1.5);
console.log("Combos within ~0.35s of best 0→100 and ~1.5s of best 100→V among Vmax≥320:", fast320.length);

if (slowReach.length) {
  slowReach.sort((a, b) => b.sec100v + b.sec0100 - (a.sec100v + a.sec0100));
  const x = slowReach[0];
  console.log("\nExample — high Vmax but long road to get there:");
  console.log(
    "  fw rw gl gs:",
    x.fw,
    x.rw,
    x.gl,
    x.gs,
    "→ Vmax",
    x.vmaxKph.toFixed(1),
    "km/h  |  0→100",
    x.sec0100.toFixed(2),
    "s  |  100→Vmax",
    x.sec100v.toFixed(2),
    "s"
  );
  console.log(
    "  L",
    x.L.toFixed(2),
    "S",
    x.S.toFixed(2),
    "topBog",
    x.topBog.toFixed(3),
    "wingDrag",
    x.wingDrag.toFixed(2),
    "gears",
    x.effectiveGears
  );
} else {
  console.log("\nFAIL: no combo in top 10% Vmax is simultaneously slow on both legs.");
}

const longStackSlow = results.filter(
  (r) => r.vmaxKph >= 326 && r.gl >= 12 && r.sec0100 >= 5.5 && r.sec100v >= 15
);
if (longStackSlow.length) {
  longStackSlow.sort((a, b) => b.vmaxKph - a.vmaxKph);
  const u = longStackSlow[0];
  console.log("\nHigh Vmax + long stack (gl≥12) still slow to accelerate:");
  console.log(
    "  fw rw gl gs:",
    u.fw,
    u.rw,
    u.gl,
    u.gs,
    "→ Vmax",
    u.vmaxKph.toFixed(1),
    "wingDrag",
    u.wingDrag.toFixed(2),
    "0→100",
    u.sec0100.toFixed(2),
    "s  100→Vmax",
    u.sec100v.toFixed(2),
    "s",
    "L",
    u.L.toFixed(2)
  );
}

if (fast320.length) {
  fast320.sort((a, b) => b.vmaxKph - a.vmaxKph);
  const f = fast320[0];
  console.log("\nContrast — still very high Vmax, quicker to get there (lower L / more aero):");
  console.log(
    "  fw rw gl gs:",
    f.fw,
    f.rw,
    f.gl,
    f.gs,
    "→ Vmax",
    f.vmaxKph.toFixed(1),
    "km/h  |  0→100",
    f.sec0100.toFixed(2),
    "s  |  100→Vmax",
    f.sec100v.toFixed(2),
    "s",
    " L",
    f.L.toFixed(2)
  );
}
