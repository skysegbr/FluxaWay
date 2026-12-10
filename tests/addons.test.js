// Tests for the canvas add-ons: PipelineCanvas (fluxaway-canvas.js) and
// ZoomStage (fluxaway-zoom.js). Both are imperative controllers wrapped in a
// FluxaWay component, so the tests drive them through real DOM events and the
// controllerRef API.

import { h, render, unmount, useState } from "../dist/fluxaway.js";
import { PipelineCanvas } from "../dist/fluxaway-canvas.js";
import {
  ZOOM_SHAPES,
  ZOOM_SURFACES,
  ZOOM_TRANSITIONS,
  ZoomStage,
} from "../dist/fluxaway-zoom.js";
import { test, assert, assertEqual, mountPoint, flush } from "./runner.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function mouse(type, target, opts = {}) {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...opts }));
}

function pointer(type, target, opts = {}) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, ...opts }));
}

function key(target, k) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
}

const CANVAS_SIZE = "width:400px;height:300px";

const PIPELINE_NODES = [
  { id: 1, label: "Extract", x: 40, y: 40, status: "success" },
  { id: 2, label: "Transform", x: 40, y: 260, deps: [1] },
  { id: 3, label: "Load", x: 300, y: 260, deps: [1] },
];

// ── PipelineCanvas ──────────────────────────────────────────

test("PipelineCanvas: renders a node group per node and a connection per dep", async () => {
  const container = mountPoint();

  function App() {
    return h(PipelineCanvas, { nodes: PIPELINE_NODES, style: CANVAS_SIZE });
  }

  render(App, container);
  await flush();

  const nodeEls = container.querySelectorAll(".m-pnode");
  assertEqual(nodeEls.length, 3, "expected one SVG group per node");
  const labels = [...container.querySelectorAll(".m-pnode-label")].map((t) => t.textContent);
  assertEqual(labels.join(","), "Extract,Transform,Load");
  assertEqual(container.querySelectorAll(".m-pipeline-conn").length, 2, "expected one connection per dep edge");
  assert(container.querySelector(".m-minimap-wrap"), "expected the mini-map to render");
});

test("PipelineCanvas: updating the nodes prop adds/removes nodes and connections", async () => {
  const container = mountPoint();
  let setNodes;

  function App() {
    const [nodes, set] = useState(PIPELINE_NODES);
    setNodes = set;
    return h(PipelineCanvas, { nodes, style: CANVAS_SIZE });
  }

  render(App, container);
  await flush();
  assertEqual(container.querySelectorAll(".m-pnode").length, 3);

  setNodes(PIPELINE_NODES.filter((n) => n.id !== 3));
  await flush();
  assertEqual(container.querySelectorAll(".m-pnode").length, 2, "expected the removed node to leave the DOM");
  assertEqual(container.querySelectorAll(".m-pipeline-conn").length, 1, "expected the removed node's connection to go too");

  setNodes([...PIPELINE_NODES, { id: 4, label: "Report", x: 300, y: 40, deps: [3] }]);
  await flush();
  assertEqual(container.querySelectorAll(".m-pnode").length, 4);
  assertEqual(container.querySelectorAll(".m-pipeline-conn").length, 3);
});

test("PipelineCanvas: edit and delete buttons report the node id", async () => {
  const container = mountPoint();
  const edited = [];
  const deleted = [];

  function App() {
    return h(PipelineCanvas, {
      nodes: PIPELINE_NODES,
      style: CANVAS_SIZE,
      onNodeEdit: (id) => edited.push(id),
      onNodeDelete: (id) => deleted.push(id),
    });
  }

  render(App, container);
  await flush();

  const firstNode = container.querySelector(".m-pnode");
  mouse("mousedown", firstNode.querySelector(".m-pnode-edit-btn"));
  assertEqual(edited.join(","), "1", "expected onNodeEdit with the node's id");

  mouse("mousedown", firstNode.querySelector(".m-pnode-del-btn"));
  assertEqual(deleted.join(","), "1", "expected onNodeDelete with the node's id");
});

test("PipelineCanvas: selecting a node and pressing Delete reports onNodeDelete", async () => {
  const container = mountPoint();
  const deleted = [];

  function App() {
    return h(PipelineCanvas, {
      nodes: PIPELINE_NODES,
      style: CANVAS_SIZE,
      onNodeDelete: (id) => deleted.push(id),
    });
  }

  render(App, container);
  await flush();

  const nodes = container.querySelectorAll(".m-pnode");
  mouse("mousedown", nodes[1]); // select "Transform"
  mouse("mouseup", document);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
  assertEqual(deleted.join(","), "2", "expected Delete to remove the selected node");
});

test("PipelineCanvas: dragging from an output port to another node's input port connects them", async () => {
  const container = mountPoint();
  const connected = [];

  function App() {
    return h(PipelineCanvas, {
      nodes: PIPELINE_NODES,
      style: CANVAS_SIZE,
      onNodeConnect: (fromId, toId) => connected.push(`${fromId}->${toId}`),
    });
  }

  render(App, container);
  await flush();

  const nodes = container.querySelectorAll(".m-pnode");
  mouse("mousedown", nodes[1].querySelector(".m-pnode-port-out")); // from "Transform"
  mouse("mouseup", nodes[2].querySelector(".m-pnode-port-in"));    // to "Load"
  assertEqual(connected.join(","), "2->3", "expected onNodeConnect(fromId, toId)");

  // Dropping a connection on its own node must not connect.
  mouse("mousedown", nodes[0].querySelector(".m-pnode-port-out"));
  mouse("mouseup", nodes[0].querySelector(".m-pnode-port-in"));
  assertEqual(connected.length, 1, "expected a self-connection to be ignored");
});

test("PipelineCanvas: double-clicking a connection reports onConnectionDelete", async () => {
  const container = mountPoint();
  const removed = [];

  function App() {
    return h(PipelineCanvas, {
      nodes: PIPELINE_NODES,
      style: CANVAS_SIZE,
      onConnectionDelete: (fromId, toId) => removed.push(`${fromId}->${toId}`),
    });
  }

  render(App, container);
  await flush();

  const hit = container.querySelector(".m-pipeline-conn-hit");
  hit.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  assertEqual(removed.length, 1, "expected onConnectionDelete on double-click");
  assert(/^1->/.test(removed[0]), "expected the connection to originate from the dep");
});

test("PipelineCanvas: controllerRef exposes the controller; zoomStep rescales the world transform", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };

  function App() {
    return h(PipelineCanvas, { nodes: PIPELINE_NODES, style: CANVAS_SIZE, controllerRef });
  }

  render(App, container);
  await flush();
  await sleep(30); // let the mount-time fitView (scheduled via rAF) settle

  const ctrl = controllerRef.current;
  assert(ctrl, "expected controllerRef.current to be set on mount");
  const before = ctrl.scale;
  ctrl.zoomStep(2);
  assert(Math.abs(ctrl.scale - Math.min(4, before * 2)) < 1e-9, "expected zoomStep to multiply the scale (clamped)");

  const world = container.querySelector("svg > g");
  assert(world.getAttribute("transform").includes(`scale(${ctrl.scale})`), "expected the world transform to reflect the new scale");
});

test("PipelineCanvas: unmount destroys the controller and empties the wrapper", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };

  function App() {
    return h(PipelineCanvas, { nodes: PIPELINE_NODES, style: CANVAS_SIZE, controllerRef });
  }

  render(App, container);
  await flush();
  assert(container.querySelector("svg"), "sanity: canvas mounted");

  unmount(container);
  assertEqual(container.querySelector("svg"), null, "expected the SVG to be removed on unmount");
  assertEqual(controllerRef.current, null, "expected controllerRef to be cleared on unmount");
});

test("PipelineCanvas: unmount cancels its pending fit frame", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  const pending = new Map();
  const originalRequest = window.requestAnimationFrame;
  const originalCancel = window.cancelAnimationFrame;
  let nextFrame = 1;

  window.requestAnimationFrame = (callback) => {
    const id = nextFrame++;
    pending.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => pending.delete(id);

  try {
    render(
      () => h(PipelineCanvas, { nodes: PIPELINE_NODES, style: CANVAS_SIZE, controllerRef }),
      container,
    );
    await flush();
    const ctrl = controllerRef.current;
    assert(ctrl, "sanity: controller mounted");
    assertEqual(pending.size, 1, "expected one pending mount-time fit");

    unmount(container);
    assertEqual(pending.size, 0, "destroy should cancel the pending fit");
    assertEqual(ctrl.scale, 1, "a destroyed controller must not fit a detached wrapper");
  } finally {
    window.requestAnimationFrame = originalRequest;
    window.cancelAnimationFrame = originalCancel;
  }
});

// ── ZoomStage ───────────────────────────────────────────────

const ZOOM_FRAMES = [
  { id: "intro", x: 0, y: 0, w: 400, h: 300, content: h("p", null, "intro") },
  { id: "detail", x: 500, y: 100, w: 200, h: 150, content: h("p", null, "detail") },
  { id: "overview", x: 0, y: 0, w: 1200, h: 900, content: h("p", null, "overview") },
];

function zoomApp(extraProps = {}) {
  return () => h(ZoomStage, {
    frames: ZOOM_FRAMES,
    padding: 0,
    style: CANVAS_SIZE,
    ...extraProps,
  });
}

test("ZoomStage: renders every frame at its world position, painting larger frames behind", async () => {
  const container = mountPoint();
  render(zoomApp(), container);
  await flush();

  const frameEls = container.querySelectorAll(".m-zoom-frame");
  assertEqual(frameEls.length, 3, "expected every frame mounted simultaneously");

  // DOM order is area-descending so overview (biggest) paints first.
  assertEqual(frameEls[0].textContent, "overview");

  const detail = [...frameEls].find((el) => el.textContent === "detail");
  assertEqual(detail.style.left, "500px");
  assertEqual(detail.style.top, "100px");
  assertEqual(detail.style.width, "200px");
  assertEqual(detail.style.height, "150px");

  const active = container.querySelector(".m-zoom-frame-active");
  assertEqual(active.textContent, "intro", "expected the first frame in the sequence to start active");
});

test("ZoomStage: mount fits the camera to the first frame", async () => {
  const container = mountPoint();
  render(zoomApp(), container);
  await flush();

  // Viewport 400x300, frame intro is 400x300 at (0,0) with padding 0:
  // scale 1, centered on (200,150).
  const world = container.querySelector(".m-zoom-world");
  assertEqual(
    world.style.transform,
    "translate(200px, 150px) scale(1) rotate(0deg) translate(-200px, -150px)",
    "expected the camera to frame the initial frame exactly",
  );
});

test("ZoomStage: v2 exposes motion presets and becomes visible only after its camera is ready", async () => {
  const container = mountPoint();
  render(zoomApp(), container);
  await flush();

  assertEqual(ZOOM_TRANSITIONS.join(","), "glide,arc,dolly,orbit,focus,cut");
  assertEqual(ZOOM_SURFACES.join(","), "card,none,glass");
  assertEqual(ZOOM_SHAPES.join(","), "rect,circle,pill");
  assert(container.querySelector(".m-zoom-stage-ready"), "the fitted stage must reveal its world");
  assertEqual(container.querySelector('[data-zoom-frame-id="intro"]').dataset.zoomPhase, "settled");
});

test("ZoomStage: camera targets, surfaces, shapes and state-aware renderers stay independent", async () => {
  const container = mountPoint();
  const states = [];
  const frames = [{
    id: "subject",
    x: 20,
    y: 30,
    w: 240,
    h: 240,
    camera: { cx: 100, cy: 80, scale: 1.5, rotate: 12 },
    surface: "none",
    shape: "circle",
    frameClassName: "subject-frame",
    render: (state) => {
      states.push(state.phase);
      return h("span", null, "subject");
    },
  }];
  render(() => h(ZoomStage, { frames, padding: 0, style: CANVAS_SIZE }), container);
  await flush();

  const frame = container.querySelector(".subject-frame");
  assert(frame.classList.contains("m-zoom-frame-surface-none"));
  assert(frame.classList.contains("m-zoom-frame-shape-circle"));
  assert(states.includes("settled"), "the renderer receives the settled lifecycle phase");
  assertEqual(
    container.querySelector(".m-zoom-world").style.transform,
    "translate(200px, 150px) scale(1.5) rotate(-12deg) translate(-100px, -80px)",
  );
});

test("ZoomStage: a flight reports departing, arriving and settled without remounting frames", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  const starts = [];
  const ends = [];
  render(zoomApp({
    controllerRef,
    duration: 48,
    transition: "arc",
    onTransitionStart: (event) => starts.push(event),
    onTransitionEnd: (event) => ends.push(event),
  }), container);
  await flush();

  controllerRef.current.next();
  await flush();
  assert(container.querySelector(".m-zoom-stage-moving"));
  assert(container.querySelector('[data-zoom-frame-id="intro"]').classList.contains("m-zoom-frame-departing"));
  assert(container.querySelector('[data-zoom-frame-id="detail"]').classList.contains("m-zoom-frame-arriving"));
  assertEqual(starts[0].preset, "arc");

  await sleep(90);
  await flush();
  assert(!container.querySelector(".m-zoom-stage-moving"));
  assert(container.querySelector('[data-zoom-frame-id="detail"]').classList.contains("m-zoom-frame-settled"));
  assertEqual(controllerRef.current.settledIndex, 1);
  assertEqual(controllerRef.current.moving, false);
  assertEqual(ends[0].to.id, "detail");
  assert(typeof controllerRef.current.prepare === "function");
});

test("ZoomStage: grabbing the free camera cancels flight state instead of leaving the stage moving", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  render(zoomApp({ controllerRef, freeZoom: true, duration: 240 }), container);
  await flush();

  controllerRef.current.next();
  await flush();
  const stage = container.querySelector(".m-zoom-stage");
  assert(stage.classList.contains("m-zoom-stage-moving"));
  stage.dispatchEvent(new WheelEvent("wheel", {
    deltaY: -100,
    clientX: 200,
    clientY: 150,
    bubbles: true,
    cancelable: true,
  }));
  await flush();
  assert(!stage.classList.contains("m-zoom-stage-moving"));
  assertEqual(controllerRef.current.moving, false);
});

test("ZoomStage: de-promotes an oversized world so it can't tile and flicker", async () => {
  // A normal deck (world 1200x900) stays composited for a smooth GPU tween.
  const small = mountPoint();
  render(zoomApp(), small);
  await flush();
  assertEqual(
    small.querySelector(".m-zoom-world").style.willChange,
    "transform",
    "a world within the GPU budget stays promoted",
  );

  // A world past the ~4096px texture limit would tile as a compositor layer,
  // blanking tiles as the camera scales — so it is painted on the main thread.
  const big = mountPoint();
  const bigFrames = [
    { id: "a", x: 0, y: 0, w: 800, h: 600, content: h("p", null, "a") },
    { id: "overview", x: 0, y: 0, w: 6500, h: 4800, content: h("p", null, "overview") },
  ];
  render(() => h(ZoomStage, { frames: bigFrames, padding: 0, style: CANVAS_SIZE }), big);
  await flush();
  assertEqual(
    big.querySelector(".m-zoom-world").style.willChange,
    "auto",
    "an oversized world is painted on the main thread, not tiled",
  );
});

test("ZoomStage: controllerRef next/prev/goTo drive the active frame and onIndexChange", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  const indexes = [];

  render(zoomApp({ controllerRef, onIndexChange: (i) => indexes.push(i) }), container);
  await flush();

  const ctrl = controllerRef.current;
  assertEqual(ctrl.index, 0);
  assertEqual(ctrl.frames.length, 3);

  ctrl.goTo("detail", { animate: false });
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "detail");
  assertEqual(controllerRef.current.index, 1, "expected the exposed index to track navigation");

  // Camera jumped (no animation): viewport 400x300 vs frame 200x150 → scale 2.
  const world = container.querySelector(".m-zoom-world");
  assertEqual(
    world.style.transform,
    "translate(200px, 150px) scale(2) rotate(0deg) translate(-600px, -175px)",
    "expected jumpTo to re-fit the camera onto the target frame",
  );

  controllerRef.current.prev();
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "intro");
  assertEqual(indexes.join(","), "1,0", "expected onIndexChange for each navigation");
});

test("ZoomStage: prev at the first frame and next at the last frame are no-ops", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  const indexes = [];

  render(zoomApp({ controllerRef, onIndexChange: (i) => indexes.push(i) }), container);
  await flush();

  controllerRef.current.prev();
  await flush();
  assertEqual(indexes.length, 0, "expected prev on the first frame to do nothing");

  controllerRef.current.goTo(2, { animate: false });
  await flush();
  controllerRef.current.next();
  await flush();
  assertEqual(indexes.join(","), "2", "expected next on the last frame to do nothing");
});

test("ZoomStage: ArrowRight advances, but not while typing in an input", async () => {
  const container = mountPoint();
  render(zoomApp(), container);
  await flush();

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "detail");

  const input = document.createElement("input");
  container.appendChild(input);
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "detail", "expected keyboard nav to ignore key presses inside form fields");
  input.remove();
});

test("ZoomStage: clicking the stage advances only when advanceOnClick is enabled", async () => {
  const container = mountPoint();
  render(zoomApp({ advanceOnClick: false }), container);
  await flush();

  mouse("click", container.querySelector(".m-zoom-stage"));
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "intro", "expected advanceOnClick:false to disable click navigation");

  const container2 = mountPoint();
  render(zoomApp(), container2);
  await flush();
  mouse("click", container2.querySelector(".m-zoom-stage"));
  await flush();
  assertEqual(container2.querySelector(".m-zoom-frame-active").textContent, "detail", "expected a stage click to advance by default");
});

test("ZoomStage: the path prop reorders and filters the navigation sequence", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };

  render(zoomApp({ path: ["overview", "intro"], controllerRef }), container);
  await flush();

  assertEqual(controllerRef.current.frames.length, 2, "expected the sequence to contain only path entries");
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "overview", "expected the path order to define the starting frame");

  controllerRef.current.next();
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "intro");
});

test("ZoomStage: Home and End jump to the first and last frame", async () => {
  const container = mountPoint();
  render(zoomApp(), container);
  await flush();

  key(document, "End");
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "overview", "End jumps to the last frame");

  key(document, "Home");
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "intro", "Home jumps to the first frame");
});

test("ZoomStage: keyboard nav ignores SELECT and contentEditable, not just inputs", async () => {
  const container = mountPoint();
  render(zoomApp(), container);
  await flush();

  const select = document.createElement("select");
  container.appendChild(select);
  key(select, "ArrowRight");
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "intro", "an arrow inside a <select> must not advance the stage");

  const editable = document.createElement("div");
  editable.contentEditable = "true";
  container.appendChild(editable);
  key(editable, "ArrowRight");
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "intro", "an arrow inside contentEditable must not advance the stage");

  select.remove();
  editable.remove();
});

test("ZoomStage: changing the padding prop re-fits the current frame immediately", async () => {
  const container = mountPoint();
  let setPad;
  const App = () => {
    const [pad, sp] = useState(0.3);
    setPad = sp;
    return h(ZoomStage, { frames: ZOOM_FRAMES, padding: pad, style: CANVAS_SIZE });
  };
  render(App, container);
  await flush();

  const world = container.querySelector(".m-zoom-world");
  // 400x300 frame in a 400x300 viewport: padding 0.3 → scale 0.4.
  assert(/scale\(0\.4\)/.test(world.style.transform), `expected padding to shrink the fit, got ${world.style.transform}`);

  setPad(0);
  await flush();
  assert(/scale\(1\)/.test(world.style.transform), `expected the padding change to re-fit immediately (scale 1 at padding 0), got ${world.style.transform}`);
});

test("ZoomStage: a horizontal swipe steps through the sequence", async () => {
  const container = mountPoint();
  render(zoomApp(), container);
  await flush();
  const stage = container.querySelector(".m-zoom-stage");

  pointer("pointerdown", stage, { clientX: 300, clientY: 100 });
  pointer("pointerup", stage, { clientX: 200, clientY: 100 });
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "detail", "a leftward swipe advances");

  pointer("pointerdown", stage, { clientX: 200, clientY: 100 });
  pointer("pointerup", stage, { clientX: 320, clientY: 100 });
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "intro", "a rightward swipe retreats");
});

test("ZoomStage: freeZoom wheels to zoom and drags to pan the camera", async () => {
  const container = mountPoint();
  render(zoomApp({ freeZoom: true, padding: 0 }), container);
  await flush();
  const stage = container.querySelector(".m-zoom-stage");
  const world = container.querySelector(".m-zoom-world");

  // intro fits at scale 1; a scroll-up over the centre zooms in around it.
  stage.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: 200, clientY: 150, bubbles: true, cancelable: true }));
  await flush();
  const scale = Number(/scale\(([\d.]+)\)/.exec(world.style.transform)?.[1]);
  assert(scale > 1.0001, `expected wheel-up to zoom in, got scale ${scale}`);

  // Reset by jumping back, then drag right 50px → camera centre shifts left.
  const container2 = mountPoint();
  render(zoomApp({ freeZoom: true, padding: 0 }), container2);
  await flush();
  const stage2 = container2.querySelector(".m-zoom-stage");
  const world2 = container2.querySelector(".m-zoom-world");
  pointer("pointerdown", stage2, { clientX: 200, clientY: 150 });
  pointer("pointermove", stage2, { clientX: 250, clientY: 150 });
  pointer("pointerup", stage2, { clientX: 250, clientY: 150 });
  await flush();
  assert(/translate\(-150px, -150px\)$/.test(world2.style.transform), `expected the drag to pan the camera, got ${world2.style.transform}`);
});

test("ZoomStage: announces the active frame to screen readers", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  const FRAMES = [
    { id: "a", x: 0, y: 0, w: 400, h: 300, label: "Welcome", content: h("p", null, "a") },
    { id: "b", x: 500, y: 0, w: 200, h: 150, content: h("p", null, "b") },
  ];
  render(() => h(ZoomStage, { frames: FRAMES, controllerRef, style: CANVAS_SIZE }), container);
  await flush();

  const live = container.querySelector(".m-zoom-live");
  assertEqual(live.getAttribute("aria-live"), "polite");
  assertEqual(live.textContent, "Welcome", "expected the frame's label to be announced");

  controllerRef.current.next();
  await flush();
  assertEqual(live.textContent, "Frame 2 of 2", "expected a labelless frame to fall back to its position");
});

// Note: two-finger pinch shares the same zoomBy() path the wheel test above
// exercises; it isn't unit-tested here because dispatchEvent can't faithfully
// simulate a synthetic two-pointer sequence in Chromium (it works in Firefox).

test("ZoomStage: freeZoom fires onInteract once when the user grabs the camera", async () => {
  const container = mountPoint();
  let interacts = 0;
  render(zoomApp({ freeZoom: true, padding: 0, onInteract: () => { interacts += 1; } }), container);
  await flush();
  const stage = container.querySelector(".m-zoom-stage");
  stage.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: 200, clientY: 150, bubbles: true, cancelable: true }));
  stage.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: 200, clientY: 150, bubbles: true, cancelable: true }));
  await flush();
  assertEqual(interacts, 1, "expected onInteract to fire once per exploration, not per wheel tick");
});

test("ZoomStage: freeZoom clamps zoom to the maxZoom bound", async () => {
  const container = mountPoint();
  render(zoomApp({ freeZoom: true, padding: 0, maxZoom: 2 }), container);
  await flush();
  const stage = container.querySelector(".m-zoom-stage");
  const world = container.querySelector(".m-zoom-world");
  for (let i = 0; i < 20; i += 1) {
    stage.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: 200, clientY: 150, bubbles: true, cancelable: true }));
  }
  await flush();
  const scale = Number(/scale\(([\d.]+)\)/.exec(world.style.transform)?.[1]);
  // intro fits at scale 1 (padding 0), so maxZoom 2 caps the scale at 2.
  assert(scale > 1.9 && scale <= 2.0001, `expected scale clamped near maxZoom×fit=2, got ${scale}`);
});

test("ZoomStage: with freeZoom the +/- keys zoom the camera", async () => {
  const container = mountPoint();
  render(zoomApp({ freeZoom: true, padding: 0 }), container);
  await flush();
  const world = container.querySelector(".m-zoom-world");
  key(document, "+");
  await flush();
  const zoomed = Number(/scale\(([\d.]+)\)/.exec(world.style.transform)?.[1]);
  assert(zoomed > 1.0001, `expected + to zoom in, got ${zoomed}`);
  key(document, "-");
  key(document, "-");
  await flush();
  const out = Number(/scale\(([\d.]+)\)/.exec(world.style.transform)?.[1]);
  assert(out < zoomed - 0.05, `expected - to zoom back out, got ${out}`);
});

test("ZoomStage: autoplay advances on an interval", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  render(zoomApp({ autoplay: 40, controllerRef }), container);
  await flush();
  assertEqual(controllerRef.current.index, 0);
  await sleep(70);
  await flush();
  assert(controllerRef.current.index >= 1, `expected autoplay to advance, got index ${controllerRef.current.index}`);
});

test("ZoomStage: hashNav syncs the URL hash both ways", async () => {
  location.hash = "";
  const container = mountPoint();
  const controllerRef = { current: null };
  render(zoomApp({ hashNav: true, controllerRef }), container);
  await flush();

  controllerRef.current.goTo("detail", { animate: false });
  await flush();
  assertEqual(decodeURIComponent(location.hash), "#detail", "expected navigation to write the frame id to the hash");

  location.hash = "#overview";
  window.dispatchEvent(new Event("hashchange"));
  await flush();
  assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "overview", "expected a hash change to navigate the stage");
  location.hash = "";
});

async function waitFor(condition, what, ms = 3000) {
  const deadline = performance.now() + ms;
  while (!condition()) {
    if (performance.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}

// An about:srcdoc document inherits its host's base URL, so a bare "#id"
// resolved against document.baseURI names the host page and replaceState
// throws SecurityError. Embeds built this way (Claude artifacts among them)
// hit it on every slide change. The core catches and logs an effect's error,
// so the test watches console.error inside the frame.
test("ZoomStage: hashNav writes the hash inside an about:srcdoc iframe", async () => {
  const core = new URL("../dist/fluxaway.js", import.meta.url).href;
  const zoom = new URL("../dist/fluxaway-zoom.js", import.meta.url).href;
  const frames = ZOOM_FRAMES.map(({ id, x, y, w, h: height }) => ({ id, x, y, w, h: height }));
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "width:400px;height:300px;border:0";
  iframe.srcdoc = `<!doctype html><body style="margin:0"><div id="app"></div>
<script>
  window.__errors = [];
  const original = console.error;
  console.error = (...args) => { window.__errors.push(args.map(String).join(" ")); original(...args); };
  addEventListener("error", (event) => window.__errors.push(String(event.message)));
</script>
<script type="module">
  import { h, render } from ${JSON.stringify(core)};
  import { ZoomStage } from ${JSON.stringify(zoom)};
  window.__controller = { current: null };
  const frames = ${JSON.stringify(frames)}.map((f) => ({ ...f, content: h("p", null, f.id) }));
  render(() => h(ZoomStage, {
    frames, padding: 0, hashNav: true, style: "width:400px;height:300px",
    controllerRef: window.__controller,
  }), document.getElementById("app"));
</script></body>`;
  document.body.appendChild(iframe);
  try {
    await waitFor(() => iframe.contentWindow?.__controller?.current, "the ZoomStage inside the iframe");
    const child = iframe.contentWindow;
    await waitFor(() => child.location.hash === "#intro" || child.__errors.length, "the hash write on mount");
    assertEqual(child.__errors.join(" | "), "", "expected no error from the hash write on mount");
    assertEqual(child.location.href, "about:srcdoc#intro", "expected the fragment on the frame's own URL");

    child.__controller.current.goTo("detail", { animate: false });
    await waitFor(() => child.location.hash === "#detail" || child.__errors.length, "the hash write");
    assertEqual(child.__errors.join(" | "), "", "expected no error from the hash write");
    assertEqual(child.location.href, "about:srcdoc#detail", "expected the fragment on the frame's own URL");

    child.location.hash = "#overview";
    await waitFor(
      () => child.document.querySelector(".m-zoom-frame-active")?.textContent === "overview",
      "a hash change to navigate the stage",
    );
    assertEqual(child.__errors.join(" | "), "", "expected no error after the hash change");
  } finally {
    iframe.remove();
  }
});

// A bare "#id" also follows a <base href>: the URL moved to the base's path on
// the first slide change, so a reload opened another page.
test("ZoomStage: hashNav keeps the page path when the document has a <base href>", async () => {
  const original = location.href;
  const base = document.createElement("base");
  base.href = new URL("./zoom-base-elsewhere/", location.href).href;
  document.head.prepend(base);
  try {
    const container = mountPoint();
    const controllerRef = { current: null };
    render(zoomApp({ hashNav: true, controllerRef }), container);
    await flush();

    controllerRef.current.goTo("detail", { animate: false });
    await flush();
    assertEqual(location.href.split("#")[0], original.split("#")[0], "expected the path and query to stay put");
    assertEqual(decodeURIComponent(location.hash), "#detail", "expected the frame id in the hash");
  } finally {
    base.remove();
    history.replaceState(null, "", original);
  }
});

// Some embeddings refuse every URL rewrite. Deep-linking is optional there:
// navigation must still work and the console must stay quiet.
test("ZoomStage: hashNav degrades quietly when the URL cannot be rewritten", async () => {
  const replaceState = History.prototype.replaceState;
  const consoleError = console.error;
  const logged = [];
  try {
    location.hash = "";
    History.prototype.replaceState = () => {
      throw new DOMException("refused", "SecurityError");
    };
    console.error = (...args) => logged.push(args.map(String).join(" "));
    const container = mountPoint();
    const controllerRef = { current: null };
    render(zoomApp({ hashNav: true, controllerRef }), container);
    await flush();

    controllerRef.current.goTo("detail", { animate: false });
    await flush();
    assertEqual(container.querySelector(".m-zoom-frame-active").textContent, "detail", "expected navigation to still work");
    assertEqual(logged.join(" | "), "", "expected no error logged");
  } finally {
    History.prototype.replaceState = replaceState;
    console.error = consoleError;
    location.hash = "";
  }
});

test("ZoomStage: controllerRef zoomIn/zoomOut zoom the camera", async () => {
  const container = mountPoint();
  const controllerRef = { current: null };
  render(zoomApp({ freeZoom: true, padding: 0, controllerRef }), container);
  await flush();
  const world = container.querySelector(".m-zoom-world");

  controllerRef.current.zoomIn();
  await flush();
  const inScale = Number(/scale\(([\d.]+)\)/.exec(world.style.transform)?.[1]);
  assert(inScale > 1.0001, `expected zoomIn to raise the scale, got ${inScale}`);

  controllerRef.current.zoomOut();
  controllerRef.current.zoomOut();
  await flush();
  const outScale = Number(/scale\(([\d.]+)\)/.exec(world.style.transform)?.[1]);
  assert(outScale < inScale, `expected zoomOut to lower the scale, got ${outScale}`);
});
