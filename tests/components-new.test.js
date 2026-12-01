// Tests for the components added in the "component gaps" batch: Radio/
// RadioGroup, Avatar/AvatarGroup, Breadcrumb, Skeleton, Divider, Stat,
// NumberInput, TimePicker, Popover, TreeView, CommandPalette.

import { h, render, unmount, useState } from "../dist/fluxaway.js";
import {
  Radio,
  RadioGroup,
  Avatar,
  AvatarGroup,
  Breadcrumb,
  Skeleton,
  Divider,
  Stat,
  NumberInput,
  TimePicker,
  Popover,
  TreeView,
  CommandPalette,
  Button,
} from "../dist/fluxaway-components.js";
import { test, assert, assertEqual, mountPoint, flush } from "./runner.js";

function keydown(target, key) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

// ── Radio / RadioGroup ──────────────────────────────────────────────────────

test("Radio: renders a native radio input wired to label/help/error", async () => {
  const container = mountPoint();
  render(() => h(Radio, { id: "r1", label: "Option A", help: "hint" }), container);
  await flush();

  const input = container.querySelector("input[type=radio]");
  assert(input, "renders an <input type=radio>");
  assertEqual(container.querySelector(".m-radio span").textContent, "Option A");
  assertEqual(input.getAttribute("aria-describedby"), "r1-help");
});

test("RadioGroup: checked follows value, clicking fires onChange, disabled options don't", async () => {
  const container = mountPoint();
  const events = [];

  function Wrapper() {
    const [value, setValue] = useState("b");
    return h(RadioGroup, {
      id: "size",
      label: "Size",
      value,
      onChange: (v) => { events.push(v); setValue(v); },
      options: [
        { value: "a", label: "Small" },
        { value: "b", label: "Medium" },
        { value: "c", label: "Large", disabled: true },
      ],
    });
  }

  render(Wrapper, container);
  await flush();

  const group = container.querySelector('[role="radiogroup"]');
  assert(group, "renders role=radiogroup");
  const inputs = Array.from(container.querySelectorAll("input[type=radio]"));
  assertEqual(inputs.length, 3);
  assertEqual(inputs.every((i) => i.name === "size"), true, "options share the group name");
  assertEqual(inputs[1].checked, true, "checked follows the controlled value");

  inputs[0].click();
  await flush();
  assertEqual(events.join(","), "a");
  assertEqual(inputs[0].checked, true);

  assert(inputs[2].disabled, "disabled option renders disabled");
});

// ── Avatar / AvatarGroup ────────────────────────────────────────────────────

test("Avatar: initials fallback from name, img when src is given", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        "div",
        null,
        h(Avatar, { name: "Ada Lovelace" }),
        h(Avatar, { name: "Solo" }),
        h(Avatar, { src: "x.png", name: "Pic" }),
      ),
    container,
  );
  await flush();

  const avatars = Array.from(container.querySelectorAll(".m-avatar"));
  assertEqual(avatars[0].textContent, "AL");
  assertEqual(avatars[1].textContent, "S");
  assert(avatars[2].querySelector("img"), "src renders an <img>");
});

test("AvatarGroup: shows at most `max` avatars plus a +N overflow counter", async () => {
  const container = mountPoint();
  const avatars = ["A", "B", "C", "D", "E"].map((n) => ({ name: n }));
  render(() => h(AvatarGroup, { avatars, max: 3 }), container);
  await flush();

  const rendered = Array.from(container.querySelectorAll(".m-avatar"));
  assertEqual(rendered.length, 4, "3 visible + 1 overflow");
  assertEqual(container.querySelector(".m-avatar-overflow").textContent, "+2");
});

// ── Breadcrumb ──────────────────────────────────────────────────────────────

test("Breadcrumb: links for ancestors, aria-current=page on the last item", async () => {
  const container = mountPoint();
  render(
    () =>
      h(Breadcrumb, {
        items: [
          { label: "Home", href: "/" },
          { label: "Docs", href: "/docs" },
          { label: "Current" },
        ],
      }),
    container,
  );
  await flush();

  const links = Array.from(container.querySelectorAll("a.m-breadcrumb-link"));
  assertEqual(links.length, 2, "only ancestors are links");
  const current = container.querySelector('[aria-current="page"]');
  assertEqual(current.textContent, "Current");
  assertEqual(container.querySelectorAll(".m-breadcrumb-sep").length, 2);
});

// ── Skeleton / Divider / Stat ───────────────────────────────────────────────

test("Skeleton: multi-line text variant renders N aria-hidden lines", async () => {
  const container = mountPoint();
  render(() => h(Skeleton, { variant: "text", lines: 3 }), container);
  await flush();

  const lines = Array.from(container.querySelectorAll(".m-skeleton-lines .m-skeleton-text"));
  assertEqual(lines.length, 3);
  assertEqual(container.querySelector(".m-skeleton-lines").getAttribute("aria-hidden"), "true");
  assertEqual(lines[2].style.width, "60%", "last line is shorter");
});

test("Divider: hr by default, vertical span with role=separator", async () => {
  const container = mountPoint();
  render(() => h("div", null, h(Divider), h(Divider, { vertical: true })), container);
  await flush();

  assert(container.querySelector("hr.m-divider"), "horizontal divider is an <hr>");
  const vertical = container.querySelector(".m-divider-vertical");
  assertEqual(vertical.getAttribute("role"), "separator");
  assertEqual(vertical.getAttribute("aria-orientation"), "vertical");
});

test("Stat: delta colors by leading sign", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        "div",
        null,
        h(Stat, { value: "1.2k", label: "Users", delta: "+12%" }),
        h(Stat, { value: "37", label: "Churn", delta: "-3%" }),
      ),
    container,
  );
  await flush();

  const deltas = Array.from(container.querySelectorAll(".m-stat-delta"));
  assert(deltas[0].classList.contains("m-stat-delta-up"));
  assert(deltas[1].classList.contains("m-stat-delta-down"));
});

// ── NumberInput ─────────────────────────────────────────────────────────────

test("NumberInput: steppers nudge by step, clamp at min/max, typing emits numbers", async () => {
  const container = mountPoint();
  let currentValue;

  function Wrapper() {
    const [value, setValue] = useState(9);
    currentValue = value;
    return h(NumberInput, { id: "qty", label: "Qty", min: 0, max: 10, value, onChange: setValue });
  }

  render(Wrapper, container);
  await flush();

  // Re-query buttons after every state change — re-renders may replace nodes.
  const btn = (i) => container.querySelectorAll(".m-number-input-btn")[i];

  btn(1).click();
  await flush();
  assertEqual(currentValue, 10);

  assert(btn(1).disabled, "increment disables at max");

  typeInto(container.querySelector("input[type=number]"), "3");
  await flush();
  assertEqual(currentValue, 3);

  typeInto(container.querySelector("input[type=number]"), "");
  await flush();
  assertEqual(currentValue, null, "clearing the field emits null");

  btn(0).click();
  await flush();
  assertEqual(currentValue, 0, "stepping from empty starts at min");
});

test("NumberInput: fractional steps don't accumulate float drift", async () => {
  const container = mountPoint();
  let currentValue;

  function Wrapper() {
    const [value, setValue] = useState(0.2);
    currentValue = value;
    return h(NumberInput, { id: "frac", value, step: 0.1, onChange: setValue });
  }

  render(Wrapper, container);
  await flush();

  container.querySelectorAll(".m-number-input-btn")[1].click();
  await flush();
  assertEqual(currentValue, 0.3, "0.2 + 0.1 rounds to the step precision");
});

// ── TimePicker ──────────────────────────────────────────────────────────────

test("TimePicker: opens a listbox of stepped times, selecting fires onChange and closes", async () => {
  const container = mountPoint();
  const events = [];

  function Wrapper() {
    const [value, setValue] = useState("09:30");
    return h(TimePicker, {
      id: "time",
      label: "Time",
      value,
      min: "09:00",
      max: "10:00",
      step: 30,
      onChange: (v) => { events.push(v); setValue(v); },
    });
  }

  render(Wrapper, container);
  await flush();

  const trigger = container.querySelector(".m-timepicker-trigger");
  assertEqual(trigger.textContent, "09:30");

  trigger.click();
  await flush();

  const options = Array.from(container.querySelectorAll(".m-timepicker-option"));
  assertEqual(options.map((o) => o.textContent).join(","), "09:00,09:30,10:00");
  assertEqual(document.activeElement, options[1], "opening focuses the selected option");

  options[2].click();
  await flush();
  assertEqual(events.join(","), "10:00");
  assertEqual(container.querySelector(".m-timepicker-list"), null, "selecting closes the list");
  assertEqual(trigger.textContent, "10:00");
});

test("TimePicker: Escape closes and refocuses the trigger", async () => {
  const container = mountPoint();
  render(() => h(TimePicker, { id: "t2", label: "T", value: "12:00" }), container);
  await flush();

  const trigger = container.querySelector(".m-timepicker-trigger");
  trigger.click();
  await flush();
  assert(container.querySelector(".m-timepicker-list"), "list is open");

  keydown(document, "Escape");
  await flush();
  assertEqual(container.querySelector(".m-timepicker-list"), null);
  assertEqual(document.activeElement, trigger, "focus returns to the trigger");
});

// ── Popover ─────────────────────────────────────────────────────────────────

test("Popover: trigger toggles the panel, Escape closes and restores focus", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        Popover,
        { id: "pop", trigger: h(Button, null, "Info"), title: "Details" },
        h("button", null, "Inside"),
      ),
    container,
  );
  await flush();

  const trigger = container.querySelector(".m-popover-trigger button");
  trigger.click();
  await flush();

  const panel = container.querySelector(".m-popover-panel");
  assert(panel, "click opens the panel");
  assertEqual(panel.getAttribute("role"), "dialog");
  assertEqual(document.activeElement.textContent, "Inside", "focus moves into the panel");

  keydown(document, "Escape");
  await flush();
  assertEqual(container.querySelector(".m-popover-panel"), null, "Escape closes");
  assertEqual(document.activeElement, trigger, "focus returns to the trigger");
});

// ── TreeView ────────────────────────────────────────────────────────────────

const TREE_ITEMS = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "app", label: "app.js" },
      { id: "data", label: "data.js" },
    ],
  },
  { id: "readme", label: "README.md" },
];

test("TreeView: ArrowRight expands, ArrowDown walks visible nodes, Enter selects", async () => {
  const container = mountPoint();
  const selections = [];
  const expansions = [];

  function Wrapper() {
    const [selected, setSelected] = useState();
    return h(TreeView, {
      items: TREE_ITEMS,
      selected,
      onSelect: (id) => { selections.push(id); setSelected(id); },
      onExpandedChange: (ids) => expansions.push(ids.join(",")),
    });
  }

  render(Wrapper, container);
  await flush();

  const root = container.querySelector('[data-id="src"]');
  assertEqual(root.getAttribute("aria-expanded"), "false");

  root.focus();
  keydown(root, "ArrowRight");
  await flush();
  assertEqual(expansions.join("|"), "src");
  assertEqual(
    container.querySelector('[data-id="src"]').getAttribute("aria-expanded"),
    "true",
    "ArrowRight expands a collapsed branch",
  );

  keydown(container.querySelector('[data-id="src"]'), "ArrowDown");
  await flush();
  assertEqual(document.activeElement.dataset.id, "app", "ArrowDown moves to the first child");

  keydown(document.activeElement, "Enter");
  await flush();
  assertEqual(selections.join(","), "app");
  assert(
    container.querySelector('[data-id="app"]').classList.contains("m-tree-item-selected"),
    "selected node gets the selected class",
  );
});

test("TreeView: caret click toggles expansion without selecting", async () => {
  const container = mountPoint();
  const selections = [];

  render(
    () => h(TreeView, { items: TREE_ITEMS, onSelect: (id) => selections.push(id) }),
    container,
  );
  await flush();

  container.querySelector('[data-id="src"] .m-tree-caret').click();
  await flush();

  assertEqual(container.querySelectorAll(".m-tree-group li").length, 2, "children are visible");
  assertEqual(selections.length, 0, "caret click does not select");
});

// ── CommandPalette ──────────────────────────────────────────────────────────

test("CommandPalette: focuses input, filters, Enter runs the active command and closes", async () => {
  const container = mountPoint();
  const ran = [];
  let setOpenFn;

  function Wrapper() {
    const [open, setOpen] = useState(false);
    setOpenFn = setOpen;
    return h(CommandPalette, {
      open,
      onClose: () => setOpen(false),
      commands: [
        { id: "new", label: "New file", section: "Files", onSelect: () => ran.push("new") },
        { id: "open", label: "Open file", section: "Files", onSelect: () => ran.push("open") },
        { id: "theme", label: "Toggle theme", section: "View", onSelect: () => ran.push("theme") },
      ],
    });
  }

  render(Wrapper, container);
  await flush();

  setOpenFn(true);
  await flush();

  const input = container.querySelector(".m-command-input");
  assertEqual(document.activeElement, input, "opening focuses the search input");
  assertEqual(container.querySelectorAll(".m-command-option").length, 3);
  assertEqual(container.querySelectorAll(".m-command-section").length, 2, "section headers render");

  typeInto(input, "file");
  await flush();
  assertEqual(container.querySelectorAll(".m-command-option").length, 2, "query filters commands");

  keydown(input, "ArrowDown");
  await flush();
  keydown(input, "Enter");
  await flush();

  assertEqual(ran.join(","), "open", "Enter runs the active command");
  assertEqual(container.querySelector(".m-command"), null, "running a command closes the palette");
});

test("CommandPalette: Escape closes without running anything", async () => {
  const container = mountPoint();
  const ran = [];
  let setOpenFn;

  function Wrapper() {
    const [open, setOpen] = useState(true);
    setOpenFn = setOpen;
    return h(CommandPalette, {
      open,
      onClose: () => setOpen(false),
      commands: [{ id: "x", label: "X", onSelect: () => ran.push("x") }],
    });
  }

  render(Wrapper, container);
  await flush();

  keydown(document, "Escape");
  await flush();
  assertEqual(container.querySelector(".m-command"), null);
  assertEqual(ran.length, 0);
});

// ── FullCodeEditor: toolbar language select ──────────────────────────────────
// (imported from its own dist file; runs without CodeMirror on the page —
// the toolbar renders regardless.)

test("FullCodeEditor: language select covers the default list and keeps unknown modes visible", async () => {
  const { FullCodeEditor, DEFAULT_LANGUAGES } = await import("../dist/fluxaway-editor.js");

  function App() {
    return h(FullCodeEditor, { value: "", language: "sql", showSnippets: false });
  }
  const container = mountPoint();
  render(App, container);
  await flush();

  const select = container.querySelector(".nce-lang-select");
  assert(select, "expected the language select to render");
  assertEqual(select.value, "sql", "expected the sql mode to be selected");
  const values = [...select.options].map((o) => o.value);
  for (const lang of DEFAULT_LANGUAGES) {
    assert(values.includes(lang.value), `expected default list to include ${lang.value}`);
  }
  assert(values.includes("text/plain"), "expected a plain-text option");
  unmount(container);

  // Unknown mode: appended as a raw option instead of rendering blank.
  function Weird() {
    return h(FullCodeEditor, { value: "", language: "brainfuck", showSnippets: false });
  }
  const container2 = mountPoint();
  render(Weird, container2);
  await flush();
  const select2 = container2.querySelector(".nce-lang-select");
  assertEqual(select2.value, "brainfuck", "expected the unknown mode to stay selected");
});

// ── FullCodeEditor with CodeMirror loaded ────────────────────────────────────
// These need the real editor, so they load the vendored CodeMirror once. They
// run after the test above, which must see a page without it.

let codeMirrorLoad = null;
function loadCodeMirror() {
  if (window.CodeMirror) return Promise.resolve();
  const stylesheet = (path) =>
    new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = new URL(path, import.meta.url).href;
      link.onload = resolve;
      link.onerror = () => reject(new Error(`could not load ${path}`));
      document.head.appendChild(link);
    });
  codeMirrorLoad ??= Promise.all([
    stylesheet("../assets/codemirror/codemirror.min.css"),
    stylesheet("../dist/fluxaway-editor.css"),
    new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("../assets/codemirror/codemirror.min.js", import.meta.url).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error("could not load CodeMirror"));
      document.head.appendChild(script);
    }),
  ]);
  return codeMirrorLoad;
}

const EDITOR_LINES = Array.from({ length: 200 }, (_, i) => `line ${i}`).join("\n");

test("FullCodeEditor: a value changed from outside keeps cursor and scroll, and is not echoed to onChange", async () => {
  await loadCodeMirror();
  const { FullCodeEditor } = await import("../dist/fluxaway-editor.js");
  let setCode;
  const reported = [];

  function App() {
    const [code, set] = useState(EDITOR_LINES);
    setCode = set;
    return h(FullCodeEditor, {
      value: code,
      onChange: (next) => { reported.push(next); set(next); },
      language: "text/plain",
      showToolbar: false,
      showSnippets: false,
      height: 200,
    });
  }
  const container = mountPoint();
  render(App, container);
  await flush();

  const cm = container.querySelector(".CodeMirror").CodeMirror;
  cm.setCursor({ line: 150, ch: 3 });
  cm.scrollTo(0, 2400);
  const top = cm.getScrollInfo().top;
  assert(top > 1000, `precondition: the editor scrolled down (top ${top})`);

  // One line far above the cursor changes, the way a visual editor bound to
  // the same text would change it.
  setCode(cm.getValue().replace("line 0", "LINE 0"));
  await flush();
  assertEqual(cm.getLine(0), "LINE 0", "the new value reached the buffer");
  assertEqual(cm.getCursor().line, 150, "cursor line kept");
  assertEqual(cm.getCursor().ch, 3, "cursor column kept");
  assert(Math.abs(cm.getScrollInfo().top - top) < 5, `scroll kept (${top} → ${cm.getScrollInfo().top})`);
  assertEqual(reported.length, 0, "the value the editor was given is not reported back");

  // A line inserted above the cursor moves the cursor with its text.
  setCode("first\n" + cm.getValue());
  await flush();
  assertEqual(cm.getLine(151), "line 150", "precondition: the text moved down one line");
  assertEqual(cm.getCursor().line, 151, "the cursor follows its line");

  // Editing in the editor is still reported, and its undo stays separate from
  // the external changes.
  const external = cm.getValue();
  cm.replaceRange("x", { line: 151, ch: 0 });
  assertEqual(reported.length, 1, "an edit made in the editor is reported");
  cm.undo();
  assertEqual(cm.getValue(), external, "undo takes back the edit, not the external change");

  // A "\r\n" value equal to the buffer is no change at all.
  reported.length = 0;
  const before = cm.getCursor().line;
  setCode(external.replace(/\n/g, "\r\n"));
  await flush();
  assertEqual(cm.getCursor().line, before, "CRLF of the same text leaves the cursor alone");
  assertEqual(reported.length, 0, "CRLF of the same text is not reported");
});

test("FullCodeEditor: onChange is the latest one passed, not the first render's", async () => {
  await loadCodeMirror();
  const { FullCodeEditor } = await import("../dist/fluxaway-editor.js");
  let setLabel;
  const calls = [];

  function App() {
    const [label, set] = useState("first");
    setLabel = set;
    return h(FullCodeEditor, {
      value: "",
      onChange: () => calls.push(label),
      language: "text/plain",
      showToolbar: false,
      showSnippets: false,
    });
  }
  const container = mountPoint();
  render(App, container);
  await flush();

  setLabel("second");
  await flush();
  container.querySelector(".CodeMirror").CodeMirror.replaceRange("a", { line: 0, ch: 0 });
  assertEqual(calls.join(","), "second", "the handler from the latest render ran");
});

test("FullCodeEditor: a new docKey loads value as a new document", async () => {
  await loadCodeMirror();
  const { FullCodeEditor } = await import("../dist/fluxaway-editor.js");
  let open;
  const reported = [];

  function App() {
    const [file, setFile] = useState({ name: "a.txt", text: EDITOR_LINES });
    open = setFile;
    return h(FullCodeEditor, {
      value: file.text,
      docKey: file.name,
      onChange: (next) => reported.push(next),
      language: "text/plain",
      showToolbar: false,
      showSnippets: false,
      height: 200,
    });
  }
  const container = mountPoint();
  render(App, container);
  await flush();

  const cm = container.querySelector(".CodeMirror").CodeMirror;
  cm.replaceRange("edited ", { line: 120, ch: 0 });
  cm.setCursor({ line: 120, ch: 2 });
  cm.scrollTo(0, 1800);
  assert(cm.historySize().undo > 0, "precondition: the first file has undo history");
  reported.length = 0;

  open({ name: "b.txt", text: "other file\nsecond line" });
  await flush();
  assertEqual(cm.getValue(), "other file\nsecond line", "the new document is loaded");
  assertEqual(cm.getCursor().line, 0, "the cursor starts at the top");
  assert(cm.getScrollInfo().top < 5, "the scroll starts at the top");
  assertEqual(cm.historySize().undo, 0, "undo cannot reach back into the other file");
  assertEqual(reported.length, 0, "loading a document is not an edit");
});

test("FullCodeEditor: onReady hands over the CodeMirror instance, and null on unmount", async () => {
  await loadCodeMirror();
  const { FullCodeEditor } = await import("../dist/fluxaway-editor.js");
  const ready = [];

  const container = mountPoint();
  render(
    () => h(FullCodeEditor, { value: "a\nb\nc", language: "text/plain", showToolbar: false, showSnippets: false, onReady: (cm) => ready.push(cm) }),
    container,
  );
  await flush();

  assertEqual(ready.length, 1, "called once when the instance exists");
  const cm = ready[0];
  assertEqual(cm, container.querySelector(".CodeMirror").CodeMirror, "the editor's own instance");
  cm.addLineClass(1, "background", "error-line");
  assert(container.querySelector(".CodeMirror .error-line"), "the instance drives the editor (an error line)");

  unmount(container);
  assertEqual(ready.length, 2, "called again on unmount");
  assertEqual(ready[1], null, "with null");
});

test("FullCodeEditor: height follows the prop, and \"100%\" fills a parent that resizes", async () => {
  await loadCodeMirror();
  const { FullCodeEditor } = await import("../dist/fluxaway-editor.js");
  let setHeight;
  let setPanel;

  function App() {
    const [height, set] = useState(200);
    const [panel, setP] = useState(400);
    setHeight = set;
    setPanel = setP;
    return h("div", null,
      h("div", { id: "fixed-editor" }, h(FullCodeEditor, { value: "x", language: "text/plain", showSnippets: false, height })),
      h("div", { id: "panel", style: { height: `${panel}px` } },
        h(FullCodeEditor, { value: "y", language: "text/plain", showSnippets: false, height: "100%" })),
    );
  }
  const container = mountPoint();
  render(App, container);
  await flush();

  const fixed = container.querySelector("#fixed-editor .CodeMirror");
  assertEqual(fixed.offsetHeight, 200, "the initial height");
  setHeight(300);
  await flush();
  assertEqual(fixed.offsetHeight, 300, "a new height applies without remounting");

  const panel = container.querySelector("#panel");
  const wrap = panel.querySelector(".nce-wrap");
  const area = panel.querySelector(".nce-editor-area");
  const filled = panel.querySelector(".CodeMirror");
  assertEqual(wrap.offsetHeight, 400, "the editor takes the panel's height");
  assert(panel.querySelector(".nce-toolbar").offsetHeight > 0, "precondition: a toolbar shares the height");
  assertEqual(filled.offsetHeight, area.clientHeight, "CodeMirror fills what the toolbar leaves");

  setPanel(520);
  await flush();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  assertEqual(wrap.offsetHeight, 520, "follows the panel");
  assertEqual(filled.offsetHeight, area.clientHeight, "CodeMirror still fills it");
});

test("FullCodeEditor: labels reach the dynamic texts (check syntax, clear confirm, dismiss)", async () => {
  await loadCodeMirror();
  const { FullCodeEditor } = await import("../dist/fluxaway-editor.js");
  let finish;
  const labels = { checking: "Verificando…", noErrors: "Nenhum erro.", dismiss: "Fechar aviso", clearConfirm: "Limpar o editor?" };

  const container = mountPoint();
  render(
    () => h(FullCodeEditor, {
      value: "print(1)", language: "text/plain", showSnippets: false, labels,
      onCheckSyntax: () => new Promise((resolve) => { finish = resolve; }),
    }),
    container,
  );
  await flush();

  container.querySelector(".nce-btn[title='Check syntax']").click();
  await flush();
  assert(container.textContent.includes("Verificando…"), "the pending text");
  finish({ ok: true });
  await flush();
  await flush();
  assert(container.textContent.includes("Nenhum erro."), "the result text");
  assertEqual(container.querySelector(".nce-diag-close").getAttribute("aria-label"), "Fechar aviso", "the dismiss button is named");

  const realConfirm = window.confirm;
  let asked = null;
  window.confirm = (message) => { asked = message; return false; };
  try {
    container.querySelector(".nce-btn[title='Clear']").click();
  } finally {
    window.confirm = realConfirm;
  }
  assertEqual(asked, "Limpar o editor?", "the clear confirmation");
});

test("FullCodeEditor: theme is dark by default, light on request, and \"auto\" follows the page", async () => {
  await loadCodeMirror();
  const { FullCodeEditor } = await import("../dist/fluxaway-editor.js");
  const root = document.documentElement;
  const original = root.getAttribute("data-theme");

  const container = mountPoint();
  render(
    () => h("div", null,
      h("div", { id: "th-dark" }, h(FullCodeEditor, { value: "a", language: "text/plain", showSnippets: false })),
      h("div", { id: "th-light" }, h(FullCodeEditor, { value: "a", language: "text/plain", showSnippets: false, theme: "light" })),
      h("div", { id: "th-auto" }, h(FullCodeEditor, { value: "a", language: "text/plain", showSnippets: false, theme: "auto" })),
    ),
    container,
  );
  await flush();

  const state = (id) => {
    const wrap = container.querySelector(`#${id} .nce-wrap`);
    const cm = wrap.querySelector(".CodeMirror");
    return { light: wrap.classList.contains("nce-light"), cmTheme: cm.CodeMirror.getOption("theme"), bg: getComputedStyle(cm).backgroundColor };
  };
  try {
    const dark = state("th-dark");
    assertEqual(dark.light, false, "default: dark chrome");
    assertEqual(dark.cmTheme, "material-darker", "default: the CodeMirror theme it always had");
    assertEqual(dark.bg, "rgb(15, 23, 42)", "default: the dark surface it always had");

    const light = state("th-light");
    assertEqual(light.light, true, "light chrome");
    assertEqual(light.cmTheme, "default", "CodeMirror's light theme");
    assertEqual(light.bg, "rgb(255, 255, 255)", "a light surface");

    root.setAttribute("data-theme", "light");
    await flush();
    await flush();
    assertEqual(state("th-auto").light, true, "auto follows data-theme=light");
    assertEqual(state("th-auto").cmTheme, "default");

    root.setAttribute("data-theme", "dark");
    await flush();
    await flush();
    assertEqual(state("th-auto").light, false, "auto follows data-theme=dark");
    assertEqual(state("th-auto").cmTheme, "material-darker");
  } finally {
    if (original === null) root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", original);
  }
});
