// Incremental test coverage for hooks/components that had none: useFetch,
// useLocalStorage, Table, Dialog, Drawer, useTheme, usePalette, useDesign,
// useToast, Accordion, Stepper, Pagination, FileDropZone, Navbar
// (FluxaWay backlog Task 3).

import { h, render, useState } from "../dist/fluxaway.js";
import { useFetch, useLocalStorage, useTheme, usePalette, useDesign, useToast } from "../dist/fluxaway.js";
import { Table, Dialog, Drawer, Button, Accordion, Stepper, Pagination, FileDropZone, Navbar, Slider, RangeSlider, Menu, DataTable, DatePicker, ToastStack } from "../dist/fluxaway-components.js";
import { test, assert, assertEqual, mountPoint, flush } from "./runner.js";

// ── useFetch ────────────────────────────────────────────────────────────────

test("useFetch: starts loading, then resolves with data from a successful response", async () => {
  const originalFetch = window.fetch;
  let requestedUrl;
  let resolveFetch;
  const responsePromise = new Promise((resolve) => { resolveFetch = resolve; });
  window.fetch = async (url) => {
    requestedUrl = url;
    return responsePromise;
  };

  try {
    let captured;
    function Widget() {
      captured = useFetch("/api/thing");
      return h("div", null);
    }

    render(Widget, mountPoint());
    await flush();
    assertEqual(requestedUrl, "/api/thing");
    assertEqual(captured.loading, true, "loading is true while the request is still in flight");

    resolveFetch({ ok: true, status: 200, statusText: "OK", json: async () => ({ hello: "world" }) });
    await flush();

    assertEqual(captured.loading, false);
    assertEqual(captured.error, null);
    assertEqual(captured.data.hello, "world");
  } finally {
    window.fetch = originalFetch;
  }
});

test("useFetch: a non-ok response surfaces as a status-line error", async () => {
  const originalFetch = window.fetch;
  window.fetch = async () => ({ ok: false, status: 404, statusText: "Not Found" });

  try {
    let captured;
    function Widget() {
      captured = useFetch("/api/missing");
      return h("div", null);
    }

    render(Widget, mountPoint());
    await flush();

    assertEqual(captured.loading, false);
    assertEqual(captured.data, null);
    assertEqual(captured.error, "404 Not Found");
  } finally {
    window.fetch = originalFetch;
  }
});

test("useFetch: without a url, never calls fetch and resolves with no data/error", async () => {
  const originalFetch = window.fetch;
  let called = false;
  window.fetch = async () => {
    called = true;
    return { ok: true, json: async () => ({}) };
  };

  try {
    let captured;
    function Widget() {
      captured = useFetch(undefined);
      return h("div", null);
    }

    render(Widget, mountPoint());
    await flush();

    assertEqual(captured.loading, false);
    assertEqual(captured.data, null);
    assertEqual(captured.error, null);
    assert(!called, "fetch is never invoked when there's no url");
  } finally {
    window.fetch = originalFetch;
  }
});

test("useFetch: Headers instances and functions in options reach fetch untouched", async () => {
  const originalFetch = window.fetch;
  let capturedInit;
  window.fetch = async (url, init) => {
    capturedInit = init;
    return { ok: true, status: 200, statusText: "OK", json: async () => ({}) };
  };

  try {
    const headers = new Headers({ "X-Token": "abc123" });
    const circular = { name: "node" };
    circular.self = circular;

    function Widget() {
      useFetch("/api/thing", { method: "POST", headers, body: circular.name, meta: circular });
      return h("div", null);
    }

    render(Widget, mountPoint());
    await flush();

    assert(capturedInit.headers === headers, "the exact Headers instance is passed through");
    assertEqual(capturedInit.headers.get("X-Token"), "abc123");
    assertEqual(capturedInit.method, "POST");
    assert(capturedInit.meta.self === capturedInit.meta, "circular options render without crashing");
  } finally {
    window.fetch = originalFetch;
  }
});

test("useFetch: a user-supplied options.signal cancels the request without replacing the internal one", async () => {
  const originalFetch = window.fetch;
  let capturedInit;
  window.fetch = (url, init) => {
    capturedInit = init;
    return new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => {
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      });
    });
  };

  try {
    const userCtrl = new AbortController();
    let captured;
    function Widget() {
      captured = useFetch("/api/slow", { signal: userCtrl.signal });
      return h("div", null);
    }

    render(Widget, mountPoint());
    await flush();

    assert(capturedInit.signal instanceof AbortSignal, "fetch receives a real AbortSignal");
    assert(capturedInit.signal !== userCtrl.signal, "internal signal is not replaced by the user's");
    assertEqual(captured.loading, true);

    userCtrl.abort();
    await flush();

    assert(capturedInit.signal.aborted, "user abort propagates to the internal controller");
    assertEqual(captured.loading, true, "abort leaves state untouched (no error surfaced)");
    assertEqual(captured.error, null);
  } finally {
    window.fetch = originalFetch;
  }
});

test("useFetch: refetch uses the options from the latest render", async () => {
  const originalFetch = window.fetch;
  const seenTokens = [];
  window.fetch = async (url, init) => {
    seenTokens.push(init.headers["X-Token"]);
    return { ok: true, status: 200, statusText: "OK", json: async () => ({}) };
  };

  try {
    let captured;
    let setTokenFn;
    function Widget() {
      const [token, setToken] = useState("v1");
      setTokenFn = setToken;
      captured = useFetch("/api/thing", { headers: { "X-Token": token } });
      return h("div", null);
    }

    render(Widget, mountPoint());
    await flush();
    assertEqual(seenTokens[0], "v1");

    setTokenFn("v2");
    await flush();
    captured.refetch();
    await flush();

    assertEqual(seenTokens.length, 2, "changing options alone does not refetch; refetch() does");
    assertEqual(seenTokens[1], "v2", "refetch picks up the latest options");
  } finally {
    window.fetch = originalFetch;
  }
});

// ── useLocalStorage ─────────────────────────────────────────────────────────

test("useLocalStorage: falls back to initialValue when nothing is stored", async () => {
  const key = "fluxaway-test-ls-initial";
  localStorage.removeItem(key);

  let captured;
  function Widget() {
    const [value] = useLocalStorage(key, "default");
    captured = value;
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(captured, "default");
  localStorage.removeItem(key);
});

test("useLocalStorage: reads a previously-stored, JSON-parsed value", async () => {
  const key = "fluxaway-test-ls-seeded";
  localStorage.setItem(key, JSON.stringify({ count: 5 }));

  let captured;
  function Widget() {
    const [value] = useLocalStorage(key, null);
    captured = value;
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(captured.count, 5);
  localStorage.removeItem(key);
});

test("useLocalStorage: setValue persists to storage and supports a functional updater", async () => {
  const key = "fluxaway-test-ls-set";
  localStorage.removeItem(key);

  let captured;
  let setValueFn;
  function Widget() {
    const [value, setValue] = useLocalStorage(key, 0);
    captured = value;
    setValueFn = setValue;
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  setValueFn(1);
  await flush();
  assertEqual(captured, 1);
  assertEqual(JSON.parse(localStorage.getItem(key)), 1);

  setValueFn((v) => v + 1);
  await flush();
  assertEqual(captured, 2);
  assertEqual(JSON.parse(localStorage.getItem(key)), 2);

  localStorage.removeItem(key);
});

// ── Table ───────────────────────────────────────────────────────────────────

test("Table: renders headers and cells, using column.render when provided", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Table, {
      columns: [
        { key: "name", header: "Name" },
        { key: "age", header: "Age", render: (row) => `${row.age}y` },
      ],
      rows: [
        { id: 1, name: "Ana", age: 30 },
        { id: 2, name: "Bo", age: 25 },
      ],
    });
  }

  render(Widget, container);
  await flush();

  const headers = container.querySelectorAll("th");
  assertEqual(headers[0].textContent.trim(), "Name");
  assert(headers[1].textContent.trim().startsWith("Age"), "header text is preserved alongside the sort icon slot");

  const rows = container.querySelectorAll("tbody tr");
  assertEqual(rows.length, 2);
  assertEqual(rows[0].querySelectorAll("td")[0].textContent, "Ana");
  assertEqual(rows[0].querySelectorAll("td")[1].textContent, "30y", "column.render overrides the raw cell value");
  assertEqual(rows[1].querySelectorAll("td")[0].textContent, "Bo");
});

test("Table: shows the empty state when there are no rows", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Table, {
      columns: [{ key: "name", header: "Name" }],
      rows: [],
      emptyTitle: "Nothing here",
    });
  }

  render(Widget, container);
  await flush();

  assert(container.querySelector(".m-empty-state"), "renders EmptyState when rows is empty");
  assertEqual(container.querySelectorAll("tbody tr").length, 1, "one placeholder row holds the empty state");
});

test("Table: sortable toggles asc/desc on header click and calls onSort", async () => {
  const container = mountPoint();
  let lastSort;

  function Widget() {
    return h(Table, {
      sortable: true,
      onSort: (s) => { lastSort = s; },
      columns: [{ key: "name", header: "Name" }],
      rows: [
        { id: 1, name: "Bo" },
        { id: 2, name: "Ana" },
      ],
    });
  }

  render(Widget, container);
  await flush();

  const th = container.querySelector("th");
  th.click();
  await flush();

  let cells = container.querySelectorAll("tbody td");
  assertEqual(cells[0].textContent, "Ana", "ascending sort puts Ana first");
  assertEqual(cells[1].textContent, "Bo");
  assertEqual(lastSort.key, "name");
  assertEqual(lastSort.dir, "asc");

  th.click();
  await flush();

  cells = container.querySelectorAll("tbody td");
  assertEqual(cells[0].textContent, "Bo", "clicking the same header again reverses to descending");
  assertEqual(cells[1].textContent, "Ana");
  assertEqual(lastSort.dir, "desc");
});

// ── Dialog ──────────────────────────────────────────────────────────────────

test("Dialog: renders nothing when closed; title/body/actions and backdrop-close when open", async () => {
  const container = mountPoint();
  let closed = false;

  function Widget() {
    const [open, setOpen] = useState(true);
    return h(
      Dialog,
      {
        open,
        title: "Confirm",
        onClose: () => { closed = true; setOpen(false); },
        actions: h(Button, null, "OK"),
      },
      h("p", null, "Are you sure?"),
    );
  }

  render(Widget, container);
  await flush();

  assert(container.querySelector(".m-dialog"), "renders when open");
  assertEqual(container.querySelector(".m-dialog-header h2").textContent, "Confirm");
  assertEqual(container.querySelector(".m-dialog-body p").textContent, "Are you sure?");
  assert(container.querySelector(".m-dialog-actions"), "renders the actions footer");

  container
    .querySelector(".m-dialog-backdrop")
    .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  await flush();

  assert(closed, "clicking the backdrop calls onClose");
  assertEqual(container.querySelector(".m-dialog"), null, "unmounts once open becomes false");
});

// ── Drawer ──────────────────────────────────────────────────────────────────

test("Drawer: renders side/width/title, closes on backdrop click", async () => {
  const container = mountPoint();

  function Widget() {
    const [open, setOpen] = useState(true);
    return h(
      Drawer,
      { open, side: "right", width: 320, title: "Menu", onClose: () => setOpen(false) },
      h("p", null, "Nav items"),
    );
  }

  render(Widget, container);
  await flush();

  const drawer = container.querySelector(".m-drawer");
  assert(drawer.className.includes("m-drawer-right"), "applies the side modifier class");
  assertEqual(drawer.style.width, "320px");
  assertEqual(container.querySelector(".m-drawer-header h2").textContent, "Menu");

  container
    .querySelector(".m-drawer-backdrop")
    .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  await flush();

  assertEqual(container.querySelector(".m-drawer"), null, "unmounts once open becomes false");
});

// ── useTheme ──────────────────────────────────────────────────────────────

test("useTheme: resolves from localStorage, applies data-theme, and setTheme updates both", async () => {
  const key = "fluxaway-theme";
  localStorage.setItem(key, "dark");

  let captured;
  function Widget() {
    captured = useTheme();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(captured.theme, "dark");
  assertEqual(document.documentElement.getAttribute("data-theme"), "dark");

  captured.setTheme("light");
  await flush();

  assertEqual(captured.theme, "light");
  assertEqual(document.documentElement.getAttribute("data-theme"), "light");
  assertEqual(localStorage.getItem(key), "light");

  document.documentElement.removeAttribute("data-theme");
  localStorage.removeItem(key);
});

test("useTheme: toggleTheme flips the value and stays in sync across instances", async () => {
  localStorage.setItem("fluxaway-theme", "light");

  let a, b;
  function Widget() {
    a = useTheme();
    b = useTheme();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(a.theme, "light");
  a.toggleTheme();
  await flush();

  assertEqual(a.theme, "dark", "toggling flips from light to dark");
  assertEqual(b.theme, "dark", "the other instance picks up the change via the fluxaway:themechange event");

  document.documentElement.removeAttribute("data-theme");
  localStorage.removeItem("fluxaway-theme");
});

// ── usePalette ────────────────────────────────────────────────────────────

test('usePalette: defaults to "default", setPalette persists and applies data-palette, unknown values ignored', async () => {
  localStorage.removeItem("fluxaway-palette");
  localStorage.removeItem("fluxaway-palette-custom-color");

  let captured;
  function Widget() {
    captured = usePalette();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(captured.palette, "default");
  assertEqual(captured.palettes.length, 7);

  captured.setPalette("violet");
  await flush();

  assertEqual(captured.palette, "violet");
  assertEqual(document.documentElement.getAttribute("data-palette"), "violet");
  assertEqual(localStorage.getItem("fluxaway-palette"), "violet");

  captured.setPalette("not-a-real-palette");
  await flush();
  assertEqual(captured.palette, "violet", "unknown palettes are ignored");

  document.documentElement.removeAttribute("data-palette");
  localStorage.removeItem("fluxaway-palette");
});

test('usePalette: setCustomColor switches to the "custom" palette and sets --m-primary; invalid hex is ignored', async () => {
  localStorage.removeItem("fluxaway-palette");
  localStorage.removeItem("fluxaway-palette-custom-color");

  let captured;
  function Widget() {
    captured = usePalette();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  captured.setCustomColor("#7c3aed");
  await flush();

  assertEqual(captured.palette, "custom");
  assertEqual(captured.customColor, "#7c3aed");
  assertEqual(document.documentElement.style.getPropertyValue("--m-primary").trim(), "#7c3aed");

  captured.setCustomColor("not-a-hex");
  await flush();
  assertEqual(captured.customColor, "#7c3aed", "invalid hex values are ignored");

  document.documentElement.removeAttribute("data-palette");
  document.documentElement.style.removeProperty("--m-primary");
  localStorage.removeItem("fluxaway-palette");
  localStorage.removeItem("fluxaway-palette-custom-color");
});

test("usePalette: a custom color gets a readable --m-on-primary, cleared again with the palette", async () => {
  localStorage.removeItem("fluxaway-palette");
  localStorage.removeItem("fluxaway-palette-custom-color");

  let captured;
  function Widget() {
    captured = usePalette();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  const onPrimary = () => document.documentElement.style.getPropertyValue("--m-on-primary").trim();

  // The custom color is the same in both themes, so the per-theme token cannot fit it.
  captured.setCustomColor("#4c1d95");
  await flush();
  assertEqual(onPrimary(), "#ffffff", "dark custom color takes white text");

  captured.setCustomColor("#fde047");
  await flush();
  assertEqual(onPrimary(), "#000000", "light custom color takes black text");

  captured.setCustomColor("#fd0");
  await flush();
  assertEqual(onPrimary(), "#000000", "3-digit hex is expanded before measuring");

  captured.setPalette("rose");
  await flush();
  assertEqual(onPrimary(), "", "built-in palettes fall back to the stylesheet token");

  document.documentElement.removeAttribute("data-palette");
  localStorage.removeItem("fluxaway-palette");
  localStorage.removeItem("fluxaway-palette-custom-color");
});

// ── useDesign ─────────────────────────────────────────────────────────────

test('useDesign: defaults to "fluxaway", setDesign persists and applies data-design, unknown values ignored', async () => {
  localStorage.removeItem("fluxaway-design");

  let captured;
  function Widget() {
    captured = useDesign();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(captured.design, "fluxaway");
  assertEqual(captured.designs.join(","), "fluxaway,bootstrap,metallic");

  captured.setDesign("bootstrap");
  await flush();

  assertEqual(captured.design, "bootstrap");
  assertEqual(document.documentElement.getAttribute("data-design"), "bootstrap");
  assertEqual(localStorage.getItem("fluxaway-design"), "bootstrap");

  captured.setDesign("not-a-real-design");
  await flush();
  assertEqual(captured.design, "bootstrap", "unknown designs are ignored");

  document.documentElement.removeAttribute("data-design");
  localStorage.removeItem("fluxaway-design");
});

test("useDesign: an unrecognized stored design falls back to the default", async () => {
  localStorage.setItem("fluxaway-design", "not-a-real-design");

  let captured;
  function Widget() {
    captured = useDesign();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(captured.design, "fluxaway", "a junk stored value does not leak into state");
  assertEqual(document.documentElement.getAttribute("data-design"), "fluxaway");
  assertEqual(localStorage.getItem("fluxaway-design"), "fluxaway", "storage is rewritten to the default");

  document.documentElement.removeAttribute("data-design");
  localStorage.removeItem("fluxaway-design");
});

// ── useToast ──────────────────────────────────────────────────────────────

test('useToast: push adds a toast per variant (error maps to "danger"), dismiss removes it', async () => {
  let captured;
  function Widget() {
    captured = useToast();
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  assertEqual(captured.toasts.length, 0);

  const id = captured.toast.success("Saved!", { title: "Done" });
  await flush();

  assertEqual(captured.toasts.length, 1);
  assertEqual(captured.toasts[0].id, id);
  assertEqual(captured.toasts[0].variant, "success");
  assertEqual(captured.toasts[0].message, "Saved!");
  assertEqual(captured.toasts[0].title, "Done");
  assertEqual(captured.toasts[0].duration, 3500, "defaults to a 3500ms duration");

  captured.toast.error("Broken", { duration: 1000 });
  await flush();
  assertEqual(captured.toasts.length, 2);
  assertEqual(captured.toasts[1].variant, "danger", 'error() maps to the "danger" variant');
  assertEqual(captured.toasts[1].duration, 1000);

  captured.dismiss(id);
  await flush();
  assertEqual(captured.toasts.length, 1);
  assertEqual(captured.toasts[0].variant, "danger");
});

test("ToastStack: a toast closes on time while its parent keeps re-rendering", async () => {
  let captured;
  let bump;
  function Widget() {
    captured = useToast();
    const [, setTick] = useState(0);
    bump = () => setTick((n) => n + 1);
    return h(ToastStack, { toasts: captured.toasts, onClose: (id) => captured.dismiss(id) });
  }

  render(Widget, mountPoint());
  await flush();
  captured.toast.info("Saved", { duration: 150 });
  await flush();
  assertEqual(captured.toasts.length, 1);

  // Every render hands each Toast a new onClose closure; a busy app re-renders
  // more often than the toast's duration.
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    bump();
    await flush();
  }
  assertEqual(captured.toasts.length, 0, "a new onClose must not restart the auto-dismiss timer");
});

// ── Accordion ─────────────────────────────────────────────────────────────

test("Accordion: single-open mode closes the previous item; disabled items don't toggle", async () => {
  const container = mountPoint();
  let lastToggle;

  function Widget() {
    return h(Accordion, {
      items: [
        { key: "a", title: "A", children: h("p", null, "A body") },
        { key: "b", title: "B", children: h("p", null, "B body") },
        { key: "c", title: "C", children: h("p", null, "C body"), disabled: true },
      ],
      onToggle: (key, next) => { lastToggle = { key, next }; },
    });
  }

  render(Widget, container);
  await flush();

  const headers = container.querySelectorAll(".m-accordion-header");
  assertEqual(headers.length, 3);
  assertEqual(headers[0].getAttribute("aria-expanded"), "false");

  headers[0].click();
  await flush();
  assertEqual(headers[0].getAttribute("aria-expanded"), "true");
  assertEqual(lastToggle.key, "a");
  assertEqual(lastToggle.next.length, 1);

  headers[1].click();
  await flush();
  assertEqual(headers[0].getAttribute("aria-expanded"), "false", "opening b closes a in single-open mode");
  assertEqual(headers[1].getAttribute("aria-expanded"), "true");

  assert(headers[2].disabled, "disabled item's button is disabled");
  headers[2].click();
  await flush();
  assertEqual(headers[2].getAttribute("aria-expanded"), "false", "disabled items never toggle");
});

test("Accordion: multiple=true allows several panels open independently", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Accordion, {
      multiple: true,
      items: [
        { key: "a", title: "A", children: "A body" },
        { key: "b", title: "B", children: "B body" },
      ],
    });
  }

  render(Widget, container);
  await flush();

  const headers = container.querySelectorAll(".m-accordion-header");
  headers[0].click();
  await flush();
  headers[1].click();
  await flush();

  assertEqual(headers[0].getAttribute("aria-expanded"), "true");
  assertEqual(headers[1].getAttribute("aria-expanded"), "true", "both stay open in multiple mode");
});

// ── Stepper ───────────────────────────────────────────────────────────────

test("Stepper: marks completed steps with a check, the current step, and omits the trailing connector line", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Stepper, {
      activeStep: 1,
      steps: [
        { label: "Account" },
        { label: "Profile", description: "Add your details" },
        { label: "Done" },
      ],
    });
  }

  render(Widget, container);
  await flush();

  const steps = container.querySelectorAll(".m-step");
  assertEqual(steps.length, 3);
  assert(steps[0].className.includes("m-step-done"), "step before activeStep is done");
  assert(steps[1].className.includes("m-step-current"), "activeStep is current");
  assert(!steps[2].className.includes("m-step-done") && !steps[2].className.includes("m-step-current"));

  assertEqual(steps[0].querySelector(".m-step-check").textContent, "✓");
  assertEqual(steps[1].querySelector(".m-step-number").textContent, "2");
  assertEqual(steps[1].querySelector(".m-step-desc").textContent, "Add your details");

  assertEqual(
    container.querySelectorAll(".m-step-line").length,
    2,
    "one connector line between each pair of steps, none trailing the last",
  );
});

// ── Pagination ────────────────────────────────────────────────────────────

test("Pagination: renders ellipsis ranges, marks the current page, and reports clicks via onChange", async () => {
  const container = mountPoint();
  let lastPage;

  function Widget() {
    return h(Pagination, { page: 5, total: 10, onChange: (p) => { lastPage = p; } });
  }

  render(Widget, container);
  await flush();

  const ellipses = container.querySelectorAll(".m-pagination-ellipsis");
  assertEqual(ellipses.length, 2, "both left and right ellipsis show up when page 5 of 10 has room on both sides");

  const current = container.querySelector(".m-pagination-item-active");
  assertEqual(current.textContent, "5");
  assertEqual(current.getAttribute("aria-current"), "page");

  const prev = container.querySelector('[aria-label="Previous page"]');
  const next = container.querySelector('[aria-label="Next page"]');
  assert(!prev.disabled && !next.disabled, "neither edge button is disabled mid-range");

  next.click();
  await flush();
  assertEqual(lastPage, 6);

  prev.click();
  await flush();
  assertEqual(lastPage, 4);

  current.click();
  await flush();
  assertEqual(lastPage, 5);
});

test("Pagination: disables Previous on page 1 and Next on the last page", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Pagination, { page: 1, total: 3 });
  }

  render(Widget, container);
  await flush();

  assert(container.querySelector('[aria-label="Previous page"]').disabled);
  assert(!container.querySelector('[aria-label="Next page"]').disabled);
});

// ── FileDropZone ──────────────────────────────────────────────────────────

test("FileDropZone: drag state toggles the active class, and dropping files calls onFiles", async () => {
  const container = mountPoint();
  let received;

  function Widget() {
    return h(FileDropZone, { onFiles: (files) => { received = files; } });
  }

  render(Widget, container);
  await flush();

  const zone = container.querySelector(".m-file-dropzone");

  zone.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
  await flush();
  assert(zone.className.includes("m-dropzone-active"), "dragover marks the zone active");

  zone.dispatchEvent(new Event("dragleave", { bubbles: true }));
  await flush();
  assert(!zone.className.includes("m-dropzone-active"), "dragleave clears the active state");

  const file = new File(["hello"], "hello.txt", { type: "text/plain" });
  const dropEvent = new Event("drop", { bubbles: true, cancelable: true });
  dropEvent.dataTransfer = { files: [file] };
  zone.dispatchEvent(dropEvent);
  await flush();

  assertEqual(received.length, 1);
  assertEqual(received[0].name, "hello.txt");
});

test("FileDropZone: a disabled zone ignores drag state and never calls onFiles", async () => {
  const container = mountPoint();
  let called = false;

  function Widget() {
    return h(FileDropZone, { disabled: true, onFiles: () => { called = true; } });
  }

  render(Widget, container);
  await flush();

  const zone = container.querySelector(".m-file-dropzone");
  assert(zone.className.includes("m-file-dropzone-disabled"));

  zone.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
  await flush();
  assert(!zone.className.includes("m-dropzone-active"), "disabled zone never shows the active drag state");

  const dropEvent = new Event("drop", { bubbles: true, cancelable: true });
  dropEvent.dataTransfer = { files: [new File(["x"], "x.txt")] };
  zone.dispatchEvent(dropEvent);
  await flush();
  assert(!called, "disabled zone drops nothing");
});

// ── Navbar ────────────────────────────────────────────────────────────────

test("Navbar: the toggle button opens/closes the menu with correct aria-expanded/aria-label", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Navbar, { brand: "FluxaWay", items: [{ key: "home", label: "Home", href: "#/" }] });
  }

  render(Widget, container);
  await flush();

  const toggle = container.querySelector(".m-navbar-toggle");
  assertEqual(toggle.getAttribute("aria-expanded"), "false");
  assertEqual(toggle.getAttribute("aria-label"), "Open menu");

  toggle.click();
  await flush();

  assertEqual(toggle.getAttribute("aria-expanded"), "true");
  assertEqual(toggle.getAttribute("aria-label"), "Close menu");
  assert(container.querySelector(".m-navbar").className.includes("m-navbar-open"));

  toggle.click();
  await flush();
  assertEqual(toggle.getAttribute("aria-expanded"), "false");
});

test("Navbar: clicking a nav link closes the menu and invokes the item's own onClick", async () => {
  const container = mountPoint();
  let clicked = false;

  function Widget() {
    return h(Navbar, {
      items: [{ key: "home", label: "Home", href: "#/", onClick: () => { clicked = true; } }],
    });
  }

  render(Widget, container);
  await flush();

  container.querySelector(".m-navbar-toggle").click();
  await flush();
  assert(container.querySelector(".m-navbar").className.includes("m-navbar-open"));

  container.querySelector(".m-navbar-link").click();
  await flush();

  assert(clicked, "the link's own onClick fires");
  assert(
    !container.querySelector(".m-navbar").className.includes("m-navbar-open"),
    "clicking a link closes the mobile menu",
  );
});

test("Navbar: Escape and an outside click both close the open menu", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Navbar, { items: [{ key: "home", label: "Home" }] });
  }

  render(Widget, container);
  await flush();

  const toggle = container.querySelector(".m-navbar-toggle");

  toggle.click();
  await flush();
  assert(container.querySelector(".m-navbar").className.includes("m-navbar-open"));

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await flush();
  assert(
    !container.querySelector(".m-navbar").className.includes("m-navbar-open"),
    "Escape closes the menu",
  );

  toggle.click();
  await flush();
  assert(container.querySelector(".m-navbar").className.includes("m-navbar-open"));

  document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  await flush();
  assert(
    !container.querySelector(".m-navbar").className.includes("m-navbar-open"),
    "clicking outside the nav closes the menu",
  );
});

// Measuring made the bar's layout depend on a state class, and a state class is
// easy to write in a way that outweighs the app. It must not: every .m-navbar-*
// rule has to keep weighing the single class it names, or app CSS that used to
// win silently loses — which is exactly how the docs site's own mobile header
// blew open at 768-900px. The state lives in :where(), which adds nothing.
test("Navbar: app CSS with two classes still overrides the bar's own rules at every width", async () => {
  if (!window.matchMedia("(min-width: 768px)").matches) return;

  const style = document.createElement("style");
  style.textContent = `
    .app-nav .m-navbar-toggle { display: inline-flex; }
    .app-nav .m-navbar-menu-wrap { display: grid; grid-template-rows: 0fr; order: 3; flex: 0 0 100%; }
    .app-nav .m-navbar-menu { flex-direction: column; }
    .app-nav .m-navbar-actions { display: block; }
  `;
  document.head.append(style);

  try {
    const container = mountPoint();
    container.style.width = "1100px";
    render(
      () =>
        h(Navbar, {
          className: "app-nav",
          brand: "Docs",
          items: [{ label: "Overview", href: "#a" }, { label: "Reports", href: "#b" }],
          actions: h(Button, null, "Search"),
        }),
      container,
    );
    await flush();

    const nav = container.querySelector(".m-navbar");
    const styleOf = (selector) => getComputedStyle(nav.querySelector(selector));
    // The app's own layout has to be the one that fits, or the bar collapses and
    // these rules never apply — which is what hid this from the first version
    // of this test.
    assert(!nav.classList.contains("m-navbar-collapsed"), "the bar collapsed: this does not test the rules");
    // A flex item blockifies inline-flex to flex; what matters is that it is shown.
    assert(styleOf(".m-navbar-toggle").display !== "none", "the app's toggle rule lost to the framework's display:none");
    assertEqual(styleOf(".m-navbar-menu-wrap").display, "grid", "the app's wrap rule");
    assertEqual(styleOf(".m-navbar-menu-wrap").order, "3", "the app's order rule");
    assertEqual(styleOf(".m-navbar-menu").flexDirection, "column", "the app's menu direction");
    assertEqual(styleOf(".m-navbar-actions").display, "block", "the app's actions rule");
  } finally {
    style.remove();
  }
});

// ── Slider ────────────────────────────────────────────────────────────────

test("Slider: renders a native range input wired to min/max/step/value and shows the value when asked", async () => {
  const container = mountPoint();
  let received;

  function Widget() {
    const [value, setValue] = useState(40);
    return h(Slider, {
      label: "Volume",
      min: 0,
      max: 100,
      step: 5,
      value,
      showValue: true,
      onInput: (e) => { received = Number(e.target.value); setValue(Number(e.target.value)); },
    });
  }

  render(Widget, container);
  await flush();

  const input = container.querySelector(".m-slider-input");
  assertEqual(input.type, "range");
  assertEqual(input.min, "0");
  assertEqual(input.max, "100");
  assertEqual(input.step, "5");
  assertEqual(input.value, "40");
  assertEqual(container.querySelector(".m-slider-value").textContent, "40");

  input.value = "65";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await flush();

  assertEqual(received, 65);
  assertEqual(container.querySelector(".m-slider-value").textContent, "65");
  assertEqual(input.getAttribute("aria-valuetext"), null, "no formatValue: the native value is what is announced");
});

test("Slider / RangeSlider: formatValue feeds the readout and aria-valuetext", async () => {
  const container = mountPoint();
  // A log frequency scale on a 0–1000 position, the case that needs it most.
  const hz = (position) => Math.round(40 * Math.pow(16000 / 40, position / 1000));
  const formatFrequency = (position) => {
    const value = hz(position);
    return value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${value} Hz`;
  };
  let setPosition;

  function Widget() {
    const [position, set] = useState(500);
    setPosition = set;
    return h("div", null,
      h(Slider, { id: "fmt-cutoff", label: "Cutoff", min: 0, max: 1000, value: position, showValue: true, formatValue: formatFrequency }),
      h(RangeSlider, { id: "fmt-band", label: "Band", min: 0, max: 100, value: [20, 80], showValue: true, formatValue: (v) => `${v} %` }),
    );
  }
  render(Widget, container);
  await flush();

  const input = container.querySelector("#fmt-cutoff");
  const readout = container.querySelector("#fmt-cutoff").closest(".m-slider").querySelector(".m-slider-value");
  assertEqual(input.value, "500", "the input keeps the raw position");
  assertEqual(readout.textContent, "800 Hz", "readout");
  assertEqual(input.getAttribute("aria-valuetext"), "800 Hz", "announced as the readout");

  setPosition(1000);
  await flush();
  assertEqual(readout.textContent, "16.0 kHz", "readout follows the value");
  assertEqual(input.getAttribute("aria-valuetext"), "16.0 kHz", "aria-valuetext follows the value");

  const [lower, upper] = container.querySelectorAll(".m-slider-range .m-slider-input");
  assertEqual(lower.getAttribute("aria-valuetext"), "20 %", "lower thumb");
  assertEqual(upper.getAttribute("aria-valuetext"), "80 %", "upper thumb");
  assertEqual(container.querySelector(".m-slider-range .m-slider-value").textContent, "20 % – 80 %", "range readout");
});

// ── RangeSlider ───────────────────────────────────────────────────────────

test("RangeSlider: renders two thumbs and clamps each against the other", async () => {
  const container = mountPoint();
  let received;

  function Widget() {
    const [value, setValue] = useState([20, 80]);
    return h(RangeSlider, {
      label: "Price range",
      min: 0,
      max: 100,
      value,
      showValue: true,
      onChange: (next) => { received = next; setValue(next); },
    });
  }

  render(Widget, container);
  await flush();

  const inputs = container.querySelectorAll(".m-slider-input");
  assertEqual(inputs.length, 2);
  assertEqual(inputs[0].value, "20");
  assertEqual(inputs[1].value, "80");
  assertEqual(inputs[0].ariaLabel, "Minimum");
  assertEqual(inputs[1].ariaLabel, "Maximum");
  assertEqual(container.querySelector(".m-slider-value").textContent, "20 – 80");

  inputs[0].value = "50";
  inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
  await flush();
  assertEqual(received[0], 50);
  assertEqual(received[1], 80);

  inputs[1].value = "30";
  inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
  await flush();
  assertEqual(received[0], 50, "the lower thumb clamps the upper thumb's new value");
  assertEqual(received[1], 50, "upper can't go below the current lower value");
});

// ── Menu ──────────────────────────────────────────────────────────────────

test("Menu: opens on trigger click, focuses the first item, and marks items with children as aria-haspopup", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Menu, {
      trigger: h(Button, null, "File"),
      items: [
        { key: "new", label: "New" },
        { key: "recent", label: "Open Recent", children: [{ key: "a", label: "project-a.js" }] },
      ],
    });
  }

  render(Widget, container);
  await flush();

  const trigger = container.querySelector(".m-menu-trigger");
  assertEqual(trigger.getAttribute("aria-expanded"), "false");

  trigger.click();
  await flush();

  assertEqual(trigger.getAttribute("aria-expanded"), "true");
  const buttons = container.querySelectorAll(".m-menu-list > li > .m-menu-button");
  assertEqual(buttons.length, 2);
  assertEqual(document.activeElement, buttons[0], "opening focuses the first item");
  assertEqual(buttons[1].getAttribute("aria-haspopup"), "true");
  assertEqual(buttons[1].getAttribute("aria-expanded"), "false");
});

test("Menu: hovering a parent item opens its submenu; selecting a nested leaf calls onClick and closes the whole menu", async () => {
  const container = mountPoint();
  let selected;

  function Widget() {
    return h(Menu, {
      trigger: h(Button, null, "File"),
      items: [
        { key: "new", label: "New", onClick: () => { selected = "new"; } },
        {
          key: "recent",
          label: "Open Recent",
          children: [
            { key: "a", label: "project-a.js", onClick: () => { selected = "a"; } },
            { key: "b", label: "project-b.js", onClick: () => { selected = "b"; } },
          ],
        },
      ],
    });
  }

  render(Widget, container);
  await flush();

  container.querySelector(".m-menu-trigger").click();
  await flush();

  const parentItem = container.querySelectorAll(".m-menu-item")[1];
  parentItem.dispatchEvent(new MouseEvent("mouseenter"));
  await flush();

  const parentButton = parentItem.querySelector(".m-menu-button");
  assertEqual(parentButton.getAttribute("aria-expanded"), "true");

  const submenuButtons = container.querySelectorAll(".m-menu-list-submenu > li > .m-menu-button");
  assertEqual(submenuButtons.length, 2);
  assertEqual(submenuButtons[0].textContent.trim(), "project-a.js");

  submenuButtons[1].click();
  await flush();

  assertEqual(selected, "b");
  assertEqual(container.querySelector(".m-menu-list"), null, "selecting a leaf closes the entire menu");
});

test("Menu: diagonal pointer travel toward an open flyout does not activate a sibling submenu", async () => {
  const container = mountPoint();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function Widget() {
    return h(Menu, {
      trigger: h(Button, null, "File"),
      items: [
        {
          key: "recent",
          label: "Open Recent",
          children: [
            { key: "a", label: "project-a.js" },
            { key: "b", label: "project-b.js" },
            { key: "c", label: "project-c.js" },
          ],
        },
        {
          key: "settings",
          label: "Settings",
          children: [{ key: "prefs", label: "Preferences" }],
        },
      ],
    });
  }

  render(Widget, container);
  await flush();
  container.querySelector(".m-menu-trigger").click();
  await flush();

  const rootList = container.querySelector(".m-menu-list");
  const parentItems = rootList.querySelectorAll(":scope > .m-menu-item");
  const recentItem = parentItems[0];
  const settingsItem = parentItems[1];
  recentItem.dispatchEvent(new MouseEvent("mouseenter"));
  await flush();

  const flyout = container.querySelector(".m-menu-list-submenu");
  const flyoutRect = flyout.getBoundingClientRect();
  const flyoutMiddle = flyoutRect.top + flyoutRect.height / 2;
  const entry = {
    clientX: flyoutRect.left - 120,
    clientY: flyoutMiddle - 35,
  };
  for (let step = 0; step < 3; step += 1) {
    const approach = {
      clientX: flyoutRect.left - 180 + step * 20,
      clientY: flyoutMiddle - 65 + step * 15,
    };
    rootList.dispatchEvent(new MouseEvent("mousemove", { ...approach, bubbles: true }));
  }
  settingsItem.dispatchEvent(new MouseEvent("mouseenter", { ...entry }));
  await flush();
  assertEqual(
    container.querySelector(".m-menu-list > .m-menu-item .m-menu-button").getAttribute("aria-expanded"),
    "true",
    "entering a sibling along the flyout corridor keeps the current submenu open",
  );

  // Keep advancing toward the flyout for longer than the old one-shot 120ms
  // delay. A fixed timeout activates Settings here; trajectory-aware intent
  // keeps Open Recent mounted until the pointer reaches it.
  for (let step = 1; step <= 4; step += 1) {
    const point = {
      clientX: entry.clientX + step * 20,
      clientY: entry.clientY + step * 10,
    };
    rootList.dispatchEvent(new MouseEvent("mousemove", { ...point, bubbles: true }));
    await sleep(70);
  }

  assertEqual(recentItem.querySelector(".m-menu-button").getAttribute("aria-expanded"), "true");
  assert(container.querySelector(".m-menu-list-submenu .m-menu-button")?.textContent.includes("project-a.js"));
});

test("Menu: ArrowRight opens a submenu and focuses its first item; ArrowLeft closes it and returns focus to the parent", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Menu, {
      trigger: h(Button, null, "File"),
      items: [
        { key: "new", label: "New" },
        {
          key: "recent",
          label: "Open Recent",
          children: [{ key: "a", label: "project-a.js" }, { key: "b", label: "project-b.js" }],
        },
      ],
    });
  }

  render(Widget, container);
  await flush();

  container.querySelector(".m-menu-trigger").click();
  await flush();

  const rootButtons = container.querySelectorAll(".m-menu-list > li > .m-menu-button");
  rootButtons[1].focus();
  rootButtons[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await flush();

  assertEqual(rootButtons[1].getAttribute("aria-expanded"), "true");
  const submenuButtons = container.querySelectorAll(".m-menu-list-submenu > li > .m-menu-button");
  assertEqual(document.activeElement, submenuButtons[0], "ArrowRight focuses the submenu's first item");

  submenuButtons[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  await flush();

  assertEqual(rootButtons[1].getAttribute("aria-expanded"), "false", "ArrowLeft closes the submenu");
  assertEqual(document.activeElement, rootButtons[1], "focus returns to the parent item");
});

test("Menu: Escape closes the whole menu and returns focus to the trigger", async () => {
  const container = mountPoint();

  function Widget() {
    return h(Menu, { trigger: h(Button, null, "File"), items: [{ key: "new", label: "New" }] });
  }

  render(Widget, container);
  await flush();

  const trigger = container.querySelector(".m-menu-trigger");
  trigger.click();
  await flush();
  assert(container.querySelector(".m-menu-list"), "menu is open");

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await flush();

  assertEqual(container.querySelector(".m-menu-list"), null, "Escape closes the menu");
  assertEqual(document.activeElement, container.querySelector("button"), "focus returns into the trigger");
});

// ── DataTable ─────────────────────────────────────────────────────────────

function makeDataTableRows(n) {
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Row ${String(i + 1).padStart(2, "0")}` }));
}

test("DataTable: paginates rows and reports page changes via onPageChange", async () => {
  const container = mountPoint();
  let lastPage;

  function Widget() {
    const [page, setPage] = useState(1);
    return h(DataTable, {
      columns: [{ key: "name", header: "Name" }],
      rows: makeDataTableRows(25),
      pageSize: 10,
      page,
      onPageChange: (p) => { lastPage = p; setPage(p); },
    });
  }

  render(Widget, container);
  await flush();

  let cells = container.querySelectorAll("tbody td");
  assertEqual(cells.length, 10, "first page shows 10 rows");
  assertEqual(cells[0].textContent, "Row 01");
  assertEqual(cells[9].textContent, "Row 10");

  assert(container.querySelector(".m-data-table-pagination"), "renders a pagination footer when rows exceed pageSize");
  assertEqual(container.querySelectorAll(".m-pagination-item-active")[0].textContent, "1");

  container.querySelector('[aria-label="Next page"]').click();
  await flush();

  assertEqual(lastPage, 2);
  cells = container.querySelectorAll("tbody td");
  assertEqual(cells[0].textContent, "Row 11");
  assertEqual(cells[9].textContent, "Row 20");
});

test("DataTable: sortable header click sorts rows and resets to page 1; calls onSort", async () => {
  const container = mountPoint();
  let lastSort;
  const rows = makeDataTableRows(15).reverse(); // Row 15 ... Row 01, unsorted

  function Widget() {
    return h(DataTable, {
      columns: [{ key: "name", header: "Name" }],
      rows,
      pageSize: 10,
      onSort: (s) => { lastSort = s; },
    });
  }

  render(Widget, container);
  await flush();

  assertEqual(container.querySelectorAll("tbody td")[0].textContent, "Row 15", "unsorted: rows render in the given order");

  container.querySelector('[aria-label="Next page"]').click();
  await flush();
  assertEqual(container.querySelectorAll("tbody td")[0].textContent, "Row 05", "page 2 before sorting");

  container.querySelector("th").click();
  await flush();

  assertEqual(lastSort.key, "name");
  assertEqual(lastSort.dir, "asc");

  const cells = container.querySelectorAll("tbody td");
  assertEqual(cells.length, 10, "sorting resets back to page 1");
  assertEqual(cells[0].textContent, "Row 01", "ascending sort, first page");
  assertEqual(container.querySelector("th").getAttribute("aria-sort"), "ascending");

  container.querySelector("th").click();
  await flush();
  assertEqual(lastSort.dir, "desc");
  assertEqual(container.querySelectorAll("tbody td")[0].textContent, "Row 15", "descending sort, first page");
});

test("DataTable: no pagination footer when rows fit in one page", async () => {
  const container = mountPoint();

  function Widget() {
    return h(DataTable, { columns: [{ key: "name", header: "Name" }], rows: makeDataTableRows(5), pageSize: 10 });
  }

  render(Widget, container);
  await flush();

  assertEqual(container.querySelector(".m-data-table-pagination"), null);
  assertEqual(container.querySelectorAll("tbody tr").length, 5);
});

test("DataTable: shows the empty state when there are no rows", async () => {
  const container = mountPoint();

  function Widget() {
    return h(DataTable, { columns: [{ key: "name", header: "Name" }], rows: [], emptyTitle: "Nothing" });
  }

  render(Widget, container);
  await flush();

  assert(container.querySelector(".m-empty-state"), "renders EmptyState when rows is empty");
  assertEqual(container.querySelector(".m-empty-state h2").textContent, "Nothing");
});

// ── DatePicker ────────────────────────────────────────────────────────────

test("DatePicker: shows the selected date on the trigger and opens the calendar with that day focused", async () => {
  const container = mountPoint();

  function Widget() {
    return h(DatePicker, { label: "Date", value: "2026-07-15", placeholder: "Select a date" });
  }

  render(Widget, container);
  await flush();

  const trigger = container.querySelector(".m-datepicker-trigger");
  assertEqual(trigger.textContent, "2026-07-15");
  assertEqual(trigger.getAttribute("aria-expanded"), "false");

  trigger.click();
  await flush();

  assertEqual(trigger.getAttribute("aria-expanded"), "true");
  assertEqual(container.querySelector(".m-datepicker-month").textContent, "July 2026");

  const selectedDay = container.querySelector(".m-datepicker-day-selected");
  assertEqual(selectedDay.textContent, "15");
  assertEqual(selectedDay.getAttribute("tabindex"), "0", "the selected day is the roving-tabindex target");
  assertEqual(document.activeElement, selectedDay, "opening focuses the selected day");
});

test("DatePicker: clicking a day calls onChange with the ISO date and closes the calendar", async () => {
  const container = mountPoint();
  let received;

  function Widget() {
    const [value, setValue] = useState(null);
    return h(DatePicker, { label: "Date", value, onChange: (v) => { received = v; setValue(v); } });
  }

  render(Widget, container);
  await flush();

  container.querySelector(".m-datepicker-trigger").click();
  await flush();

  const days = container.querySelectorAll(".m-datepicker-day:not(.m-datepicker-day-outside)");
  const fifteenth = Array.from(days).find((d) => d.textContent === "15");
  fifteenth.click();
  await flush();

  assert(received.endsWith("-15"), "onChange receives the clicked day's ISO date");
  assertEqual(container.querySelector(".m-datepicker-calendar"), null, "selecting a day closes the calendar");
  assertEqual(container.querySelector(".m-datepicker-trigger").textContent, received);
});

test("DatePicker: prev/next month buttons pan the calendar", async () => {
  const container = mountPoint();

  function Widget() {
    return h(DatePicker, { label: "Date", value: "2026-07-15" });
  }

  render(Widget, container);
  await flush();

  container.querySelector(".m-datepicker-trigger").click();
  await flush();
  assertEqual(container.querySelector(".m-datepicker-month").textContent, "July 2026");

  container.querySelector('[aria-label="Next month"]').click();
  await flush();
  assertEqual(container.querySelector(".m-datepicker-month").textContent, "August 2026");

  container.querySelector('[aria-label="Previous month"]').click();
  await flush();
  container.querySelector('[aria-label="Previous month"]').click();
  await flush();
  assertEqual(container.querySelector(".m-datepicker-month").textContent, "June 2026");
});

test("DatePicker: min/max disable out-of-range days", async () => {
  const container = mountPoint();

  function Widget() {
    return h(DatePicker, { label: "Date", value: "2026-07-15", min: "2026-07-10", max: "2026-07-20" });
  }

  render(Widget, container);
  await flush();

  container.querySelector(".m-datepicker-trigger").click();
  await flush();

  const days = Array.from(container.querySelectorAll(".m-datepicker-day"));
  const inRange = (label) => days.find((d) => !d.className.includes("outside") && d.textContent === label);

  assert(inRange("5").disabled, "days before min are disabled");
  assert(!inRange("15").disabled, "days within range are enabled");
  assert(inRange("25").disabled, "days after max are disabled");
});

test("DatePicker: Escape closes the calendar and returns focus to the trigger", async () => {
  const container = mountPoint();

  function Widget() {
    return h(DatePicker, { label: "Date", value: "2026-07-15" });
  }

  render(Widget, container);
  await flush();

  const trigger = container.querySelector(".m-datepicker-trigger");
  trigger.click();
  await flush();
  assert(container.querySelector(".m-datepicker-calendar"));

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await flush();

  assertEqual(container.querySelector(".m-datepicker-calendar"), null);
  assertEqual(document.activeElement, trigger);
});

test("DatePicker: ArrowRight moves the roving focus by one day, and Enter selects it", async () => {
  const container = mountPoint();
  let received;

  function Widget() {
    const [value, setValue] = useState("2026-07-15");
    return h(DatePicker, { label: "Date", value, onChange: (v) => { received = v; setValue(v); } });
  }

  render(Widget, container);
  await flush();

  container.querySelector(".m-datepicker-trigger").click();
  await flush();

  const focused = container.querySelector('[tabindex="0"]');
  assertEqual(focused.textContent, "15");

  focused.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await flush();

  const nextFocused = container.querySelector('[tabindex="0"]');
  assertEqual(nextFocused.textContent, "16");

  nextFocused.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await flush();

  assertEqual(received, "2026-07-16");
});

test("useLocalStorage: burst of functional updates in one render window all apply", async () => {
  const key = "fluxaway-test-ls-burst";
  localStorage.removeItem(key);

  let captured;
  let setValueFn;
  function Widget() {
    const [value, setValue] = useLocalStorage(key, 0);
    captured = value;
    setValueFn = setValue;
    return h("div", null);
  }

  render(Widget, mountPoint());
  await flush();

  // Several updates before any re-render (like drag-resize mousemove events):
  // each must see the previous one's result, not the stale render value.
  setValueFn((v) => v + 10);
  setValueFn((v) => v + 10);
  setValueFn((v) => v + 10);
  await flush();

  assertEqual(captured, 30, `expected 30, got ${captured}`);
  assertEqual(JSON.parse(localStorage.getItem(key)), 30);

  localStorage.removeItem(key);
});
