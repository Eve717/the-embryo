let cam, prevFrame;
let pgTrace, pgOverlay;
let system;

/* ---- input ---- */
let motionEnergy = 0;
let threshold = 18;

/* ---- waving heuristic ---- */
let waveScore = 0;
let waving = false;
let flowHistory = [];
const FLOW_WIN = 18;

/* ---- stages ---- */
const STAGE_COVER = 0;
const STAGE_HEART = 1;
const STAGE_GROW  = 2;

let stage = STAGE_COVER;
let waveHold = 0;
let waveHoldToAdvance = 22;   // shorter
let stageShift = 0;           // ritual transition flash (0..1)

/* ---- cover ---- */
let coverImg;
let coverAlpha = 255;
let coverFadeSpeed = 6;

/* ---- camera reveal ---- */
let cameraReveal = 0;
let cameraRevealSpeed = 0.006;

/* ---- growth ---- */
let branchRate = 0.02;
let growRateMax = 1.2;
let retractRate = 0.9;

function preload() {
  coverImg = loadImage("back.png");
}

function setup() {
  const c = createCanvas(windowWidth, windowHeight);
  c.parent("sketch-holder");
  pixelDensity(1);

  pgTrace = createGraphics(width, height);
  pgTrace.clear();

  pgOverlay = createGraphics(width, height);
  pgOverlay.clear();

  system = new EmbryoSystem(width * 0.5, height * 0.5);

  try {
    cam = createCapture(VIDEO);
    cam.size(640, 480);
    cam.hide();
    prevFrame = createImage(cam.width, cam.height);
  } catch (e) {
    cam = null;
  }
}

function draw() {
  drawFallbackBackground();

  computeMotionEnergyOrMouse();
  updateWaving();

  /* ---------- STAGE 0: COVER ---------- */
  if (stage === STAGE_COVER) {
    drawCover();

    if (waving) {
      coverAlpha -= coverFadeSpeed;
      if (coverAlpha <= 0) {
        coverAlpha = 0;
        stage = STAGE_HEART;
      }
    }
    return;
  }

  /* ---------- Stage camera reveal only in stage2 ---------- */
  if (stage === STAGE_GROW) {
    cameraReveal = min(1, cameraReveal + cameraRevealSpeed);
    drawCameraIfReady(cameraReveal);
  }

  /* ---------- Stage logic ---------- */
  if (stage === STAGE_HEART) {
    if (waving) waveHold++;
    else waveHold = max(0, waveHold - 1); // softer rollback

    if (waveHold > waveHoldToAdvance) {
      stage = STAGE_GROW;
      system.unlockStage2();

      stageShift = 1;         // start ritual flash
      cameraReveal = 0;       // reset reveal so it fades in cleanly
    }
  } else if (stage === STAGE_GROW) {
    if (waving) {
      const r = map(motionEnergy, threshold, threshold * 3, 0.25, growRateMax, true);
      system.grow(r, branchRate);
    } else {
      system.retract(retractRate);
    }
  }

  drawCRTOverlay();
  image(pgTrace, 0, 0);

  if (stage === STAGE_HEART) {
    system.drawHeartCore(waveScore, stageShift);
  } else {
    system.drawCoreGlow(stageShift);
  }

  drawStageShiftOverlay();
}

/* ---------- motion ---------- */

function computeMotionEnergyOrMouse() {
  if (cam) {
    cam.loadPixels();
    if (cam.pixels && cam.pixels.length && prevFrame) {
      prevFrame.loadPixels();
      let sum = 0;
      const step = 12;
      for (let y = 0; y < cam.height; y += step) {
        for (let x = 0; x < cam.width; x += step) {
          const i = 4 * (y * cam.width + x);
          sum += abs(cam.pixels[i] - prevFrame.pixels[i]);
        }
      }
      motionEnergy = sum / 100;
      prevFrame.copy(cam, 0, 0, cam.width, cam.height, 0, 0, cam.width, cam.height);
      return;
    }
  }
  motionEnergy = (abs(mouseX - pmouseX) + abs(mouseY - pmouseY)) * 0.6;
}

/* ---------- waving heuristic ---------- */

function updateWaving() {
  if (motionEnergy <= threshold) {
    waveScore = lerp(waveScore, 0, 0.15);
    waving = waveScore > 0.6;
    return;
  }

  const flowX = estimateHorizontalFlowInCenter();

  if (abs(flowX) > 0.5) {
    flowHistory.push(Math.sign(flowX));
    if (flowHistory.length > FLOW_WIN) flowHistory.shift();
  }

  let flips = 0;
  for (let i = 1; i < flowHistory.length; i++) {
    if (flowHistory[i] !== flowHistory[i - 1]) flips++;
  }

  const raw = flips >= 3 && abs(flowX) > 1.2 ? 1 : 0;
  waveScore = lerp(waveScore, raw, raw ? 0.35 : 0.08);
  waving = waveScore > 0.6;
}

function estimateHorizontalFlowInCenter() {
  if (!cam || !cam.pixels || !prevFrame) return 0;

  const w = cam.width, h = cam.height;
  const x0 = floor(w * 0.3), x1 = floor(w * 0.7);
  const y0 = floor(h * 0.25), y1 = floor(h * 0.75);

  let sum = 0, count = 0;
  const step = 10;

  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = 4 * (y * w + x);
      const diff = cam.pixels[i] - prevFrame.pixels[i];
      const dir = x < w * 0.5 ? -1 : 1;
      sum += diff * dir;
      count++;
    }
  }
  return count ? sum / count : 0;
}

/* ---------- visuals ---------- */

function drawFallbackBackground() {
  noStroke();
  for (let y = 0; y < height; y += 4) {
    fill(20, 90, 100, map(y, 0, height, 40, 120));
    rect(0, y, width, 4);
  }
  fill(0, 120);
  rect(0, 0, width, height);
}

function drawCameraIfReady(alpha01) {
  if (!cam) return;
  cam.loadPixels();
  if (!cam.pixels || !cam.pixels.length) return;

  const s = max(width / cam.width, height / cam.height);
  push();
  tint(255, 255 * alpha01);
  image(cam, (width - cam.width * s) / 2, (height - cam.height * s) / 2, cam.width * s, cam.height * s);
  pop();

  fill(0, 140 * alpha01);
  rect(0, 0, width, height);
}

function drawCRTOverlay() {
  pgOverlay.clear();
  pgOverlay.noStroke();
  pgOverlay.fill(120, 220, 210, 28);
  pgOverlay.rect(0, 0, width, height);

  for (let y = 0; y < height; y += 3) {
    pgOverlay.stroke(120, 230, 220, 18 + 14 * sin((y + frameCount) * 0.07));
    pgOverlay.line(0, y, width, y);
  }

  blendMode(SCREEN);
  image(pgOverlay, 0, 0);
  blendMode(BLEND);
}

function drawCover() {
  push();

  if (coverImg) {
    const s = max(width / coverImg.width, height / coverImg.height);
    tint(255, coverAlpha);
    image(
      coverImg,
      (width - coverImg.width * s) / 2,
      (height - coverImg.height * s) / 2,
      coverImg.width * s,
      coverImg.height * s
    );
  }

  noStroke();
  fill(20, 90, 100, 150 * (coverAlpha / 255));
  rect(0, 0, width, height);

  for (let y = 0; y < height; y += 3) {
    stroke(120, 230, 220, 20 * (coverAlpha / 255));
    line(0, y, width, y);
  }

  const breathe = 1 + 0.018 * sin(frameCount * 0.06);
  const excite = waving ? 1 : 0;
  const jitterX = excite * random(-1.6, 1.6);
  const jitterY = excite * random(-0.9, 0.9);
  const scaleAmt = breathe * (1 + excite * 0.035);

  push();
  translate(width / 2 + jitterX, height * 0.72 + jitterY);
  scale(scaleAmt);
  textAlign(CENTER, CENTER);

  noStroke();
  fill(120, 230, 220, coverAlpha * 0.35);
  textSize(28);
  text("Try to Wave", 0, 1);

  fill(180, 255, 240, coverAlpha);
  textSize(24);
  text("Try to Wave", 0, 0);
  pop();

  pop();
}

function drawStageShiftOverlay() {
  if (stageShift <= 0.001) return;

  const k = stageShift;
  stageShift *= 0.88; // decay

  push();
  blendMode(SCREEN);

  // pale cyan flash
  noStroke();
  fill(140, 240, 230, 120 * k);
  rect(0, 0, width, height);

  // aggressive scanline burst
  stroke(160, 255, 240, 70 * k);
  const spacing = 2;
  for (let y = 0; y < height; y += spacing) {
    const a = 10 + 30 * k * sin((y + frameCount * 8) * 0.09);
    stroke(140, 240, 230, a);
    line(0, y, width, y);
  }

  blendMode(BLEND);
  pop();
}

/* ---------- resize ---------- */

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);

  const t = createGraphics(width, height);
  t.image(pgTrace, 0, 0);
  pgTrace = t;

  pgOverlay = createGraphics(width, height);

  if (system && system.origin) {
    system.origin.set(width * 0.5, height * 0.5);
  }
}

/* ---------- embryo system ---------- */

class EmbryoSystem {
  constructor(x, y) {
    this.origin = createVector(x, y);
    this.tips = [];
    this.segments = [];
    this.acc = 0;
    this.unlocked2 = false;

    for (let i = 0; i < 18; i++) {
      this.tips.push(new Tip(x, y, (TWO_PI * i) / 18, this));
    }
  }

  unlockStage2() {
    this.unlocked2 = true;
  }

  drawHeartCore(w, shift) {
    const t = frameCount * 0.05;
    const beat =
      pow(max(0, sin(t)), 6) +
      0.7 * pow(max(0, sin(t + 0.9)), 10);

    const ritualBoost = 1 + shift * 0.9;
    const r = (36 + 24 * beat + w * 12) * ritualBoost;

    push();
    blendMode(ADD);
    noStroke();
    fill(255, 170);
    ellipse(this.origin.x, this.origin.y, r * 2);

    fill(255, 30 + 80 * shift);
    ellipse(this.origin.x, this.origin.y, r * 2.8);
    pop();
  }

  grow(rate, branchRate) {
    if (!this.unlocked2) return;
    this.acc += rate;
    if (this.acc < 1) return;
    this.acc -= 1;

    for (let tip of this.tips) {
      tip.step();
      this.segments.push([tip.prev.x, tip.prev.y, tip.pos.x, tip.pos.y]);
      this.drawSeg(tip.prev.x, tip.prev.y, tip.pos.x, tip.pos.y);
      if (random() < branchRate) this.tips.push(tip.branch());
    }
  }

  retract(rate) {
    const n = ceil(rate * 10);
    this.segments.splice(-n, n);
    pgTrace.clear();
    for (let s of this.segments) this.drawSeg(...s);
    this.acc = max(0, this.acc - rate);
  }

  drawSeg(x1, y1, x2, y2) {
    pgTrace.stroke(255, 120);
    pgTrace.strokeWeight(2);
    pgTrace.line(x1, y1, x2, y2);
  }

  drawCoreGlow(shift) {
    const boost = 1 + shift * 0.8;
    push();
    blendMode(ADD);
    noStroke();
    fill(255, 160);
    ellipse(this.origin.x, this.origin.y, 120 * boost);
    fill(255, 20 + 70 * shift);
    ellipse(this.origin.x, this.origin.y, 220 * boost);
    pop();
  }
}

class Tip {
  constructor(x, y, a, sys) {
    this.sys = sys;
    this.pos = createVector(x, y);
    this.prev = this.pos.copy();
    this.angle = a;
    this.t = random(1000);
    this.stepLen = random(6, 14);
  }
  step() {
    this.prev.set(this.pos);
    this.angle += (noise(this.t) - 0.5) * 0.35;
    this.t += 0.03;
    this.pos.x += cos(this.angle) * this.stepLen;
    this.pos.y += sin(this.angle) * this.stepLen;
  }
  branch() {
    return new Tip(this.pos.x, this.pos.y, this.angle + random(-0.6, 0.6), this.sys);
  }
}
