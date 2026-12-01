// Places where docs/AI_SPEC.md and the code disagreed, found while validating
// the docs site. Each test pins a claim the spec makes, so the two can't drift
// apart again unnoticed.

import { h, render, useForm, usePresence, useRef, useState, useTranslation } from "../dist/fluxaway.js";
import { Alert, Avatar, Badge, Button, FormField } from "../dist/fluxaway-components-core.js";
import { Navbar } from "../dist/fluxaway-components-nav.js";
import {
  Checkbox, DatePicker, NumberInput, Radio, RadioGroup, RangeSlider, Select, Slider, Textarea, TextField, TimePicker,
} from "../dist/fluxaway-components-forms.js";
import { Menu } from "../dist/fluxaway-components-overlay.js";
import { SwipeableListItem } from "../dist/fluxaway-components-nav.js";
import { METAL_THEMES } from "../dist/fluxaway-metallic.js";
import { test, assert, assertEqual, mountPoint, flush } from "./runner.js";

// Computed colors come back as `rgb(r, g, b)` or, out of color-mix(), as
// `color(srgb r g b)` with 0–1 channels.
function channels(value) {
  const numbers = value.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (!numbers || numbers.length !== 3) {
    throw new Error(`expected a color, got ${value}`);
  }
  return value.startsWith("color(") ? numbers.map((n) => n * 255) : numbers;
}

function contrast(foreground, background) {
  const luminance = (color) => {
    const linear = channels(color).map((channel) => {
      const normalized = channel / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };

  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const BADGE_VARIANTS = ["success", "warning", "danger"];

function badgeSamples(scopeProps) {
  return ["light", "dark"].map((theme) =>
    h(
      "div",
      { key: theme, dataset: { theme, scope: theme, ...scopeProps } },
      h(Badge, { dataset: { variant: "plain" } }, "3"),
      BADGE_VARIANTS.map((variant) =>
        h(Badge, { key: variant, className: `m-badge-${variant}`, dataset: { variant } }, "3"),
      ),
    ),
  );
}

// ── Badge ───────────────────────────────────────────────────────────────────

test("Badge: the m-badge-success/-warning/-danger classes exist and read at AA in both themes", async () => {
  const container = mountPoint();
  render(() => h("div", null, badgeSamples()), container);
  await flush();

  const failures = [];
  for (const scope of container.querySelectorAll("[data-scope]")) {
    const plain = getComputedStyle(scope.querySelector('[data-variant="plain"]'));
    for (const variant of BADGE_VARIANTS) {
      const style = getComputedStyle(scope.querySelector(`[data-variant="${variant}"]`));
      const label = `${scope.dataset.scope} ${variant}`;
      if (style.backgroundColor === plain.backgroundColor) failures.push(`${label}: no fill of its own`);
      if (style.color === plain.color) failures.push(`${label}: no text color of its own`);
      const ratio = contrast(style.color, style.backgroundColor);
      if (ratio < 4.5) failures.push(`${label} = ${ratio.toFixed(2)}:1`);
    }
  }
  assertEqual(failures.join("; "), "");
});

// The accent doubles as the plain badge's text color, and some finishes have a
// light one (aurum's gold read 3.88:1 on the light theme) — so every finish is
// walked, plain badge included.
test("Badge: every Metallic finish keeps the status visible and the text at AA", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        "div",
        null,
        METAL_THEMES.map((metalTheme) =>
          h("div", { key: metalTheme, dataset: { finish: metalTheme } }, badgeSamples({ design: "metallic", metalTheme })),
        ),
      ),
    container,
  );
  await flush();

  const failures = [];
  for (const scope of container.querySelectorAll("[data-scope]")) {
    const seen = new Set();
    for (const variant of ["plain", ...BADGE_VARIANTS]) {
      const style = getComputedStyle(scope.querySelector(`[data-variant="${variant}"]`));
      const label = `${scope.dataset.metalTheme} ${scope.dataset.scope} ${variant}`;
      if (seen.has(style.color)) failures.push(`${label}: text color repeats another badge`);
      seen.add(style.color);
      const ratio = contrast(style.color, style.backgroundColor);
      if (ratio < 4.5) failures.push(`${label} = ${ratio.toFixed(2)}:1`);
    }
  }
  assertEqual(failures.join("; "), "");
});

// ── FormField / Checkbox / Radio ────────────────────────────────────────────

test("FormField: used directly without an id, it wires a lone input to the label, help and error", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        "div",
        null,
        h(FormField, { label: "Name", help: "Optional" }, h("input", { className: "m-field", type: "text" })),
        h(FormField, { label: "City", help: "Optional", error: "Required" }, h("input", { className: "m-field" })),
      ),
    container,
  );
  await flush();

  assertEqual(container.innerHTML.includes("undefined"), false, "no id is built from an undefined");

  const ids = [...container.querySelectorAll("[id]")].map((node) => node.id);
  assertEqual(new Set(ids).size, ids.length, "every generated id is unique");

  for (const field of container.querySelectorAll(".m-form-field")) {
    const input = field.querySelector("input");
    const described = input.getAttribute("aria-describedby").split(" ");
    assertEqual(field.querySelector("label").htmlFor, input.id, "the label points at the input");
    assert(input.id.length > 0, "the input received an id");
    assertEqual(described[0], field.querySelector(".m-help").id, "help text describes the input");
  }

  const [first, second] = container.querySelectorAll("input");
  assertEqual(first.getAttribute("aria-invalid"), null, "no error, no aria-invalid");
  assertEqual(second.getAttribute("aria-invalid"), "true");
  assert(
    second.getAttribute("aria-describedby").split(" ").includes(container.querySelector(".m-error").id),
    "error text describes the input",
  );
});

test("FormField: a lone control's own id wins, and an explicit id leaves the children alone", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        "div",
        null,
        h(FormField, { label: "Own", help: "h" }, h("select", { id: "own-id" }, h("option", null, "a"))),
        h(
          FormField,
          { id: "wrapped-id", label: "Wrapped", help: "h" },
          h("div", { className: "row" }, h("input", { id: "wrapped-id" })),
        ),
        h(FormField, { label: "Unwirable", help: "h" }, h("div", { className: "row" }, h("input", null))),
      ),
    container,
  );
  await flush();

  const [own, wrapped, unwirable] = container.querySelectorAll(".m-form-field");

  assertEqual(own.querySelector("label").htmlFor, "own-id");
  assertEqual(own.querySelector(".m-help").id, "own-id-help");
  assertEqual(own.querySelector("select").getAttribute("aria-describedby"), "own-id-help");

  assertEqual(wrapped.querySelector("label").htmlFor, "wrapped-id");
  assertEqual(wrapped.querySelector(".row").id, "", "an explicit id never lands on the child");

  assertEqual(unwirable.querySelector("label").getAttribute("for"), null, "no `for` pointing at nothing");
  assertEqual(unwirable.querySelector(".row").id, "", "a wrapper is not a labelable control");
  assert(/^fluxaway-\d+-help$/.test(unwirable.querySelector(".m-help").id), "help still gets a unique id");
});

test("Checkbox / Radio: help text without an id no longer emits undefined-help", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        "div",
        null,
        h(Checkbox, { label: "Terms", help: "Read them" }),
        h(Radio, { label: "Option", name: "opt", help: "Pick one" }),
      ),
    container,
  );
  await flush();

  assertEqual(container.innerHTML.includes("undefined"), false);
  for (const input of container.querySelectorAll("input")) {
    const help = document.getElementById(input.getAttribute("aria-describedby"));
    assert(help?.classList.contains("m-help"), `${input.type}: aria-describedby resolves to its help text`);
  }
});

// ── Menu ────────────────────────────────────────────────────────────────────

function menuWithSubmenu() {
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

test("Menu: Enter/Space on a parent item opens its submenu and moves focus in", async () => {
  const container = mountPoint();
  render(menuWithSubmenu, container);
  await flush();

  container.querySelector(".m-menu-trigger").click();
  await flush();

  // Enter and Space reach a <button> as a click with detail 0 — what .click()
  // dispatches. A synthetic keydown would not: untrusted keys don't activate.
  const parent = container.querySelectorAll(".m-menu-list > li > .m-menu-button")[1];
  parent.focus();
  parent.click();
  await flush();

  const first = container.querySelector(".m-menu-list-submenu > li > .m-menu-button");
  assertEqual(parent.getAttribute("aria-expanded"), "true");
  assertEqual(document.activeElement, first, "focus moved to the submenu's first item");

  // Hover had it open already: keyboard activation must not toggle it shut.
  parent.focus();
  parent.click();
  await flush();

  assertEqual(parent.getAttribute("aria-expanded"), "true", "a second Enter keeps the submenu open");
  assertEqual(
    document.activeElement,
    container.querySelector(".m-menu-list-submenu > li > .m-menu-button"),
    "and moves focus in again",
  );
});

test("Menu: a pointer click opens a parent's submenu, keeps one hover opened, and a second click closes it", async () => {
  const container = mountPoint();
  render(menuWithSubmenu, container);
  await flush();

  container.querySelector(".m-menu-trigger").click();
  await flush();

  const parent = container.querySelectorAll(".m-menu-list > li > .m-menu-button")[1];
  const pointerClick = () => parent.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));

  pointerClick();
  await flush();
  assertEqual(parent.getAttribute("aria-expanded"), "true", "a click opens it");

  pointerClick();
  await flush();
  assertEqual(parent.getAttribute("aria-expanded"), "false", "a second click closes it");

  // A mouse hovers before it clicks, and hover opens the submenu at once.
  parent.parentElement.dispatchEvent(new MouseEvent("mouseenter"));
  await flush();
  assertEqual(parent.getAttribute("aria-expanded"), "true", "precondition: hover opened it");
  pointerClick();
  await flush();
  assertEqual(parent.getAttribute("aria-expanded"), "true", "the click after the hover keeps it open");
  pointerClick();
  await flush();
  assertEqual(parent.getAttribute("aria-expanded"), "false", "the next click closes it");
});

// ── Split stylesheets ───────────────────────────────────────────────────────

// A rule typed into the wrong section of fluxaway-ui.css ships in the wrong
// category file — the splitter is lossless by design and can't tell.
test("split CSS: every .m-dialog rule ships in the overlay stylesheet", async () => {
  const names = ["base", "core", "forms", "overlay", "data", "nav", "theme"];
  const sheets = await Promise.all(
    names.map((name) => fetch(`../dist/fluxaway-ui-${name}.css`).then((response) => response.text())),
  );

  // `base` names .m-dialog once, in the shared reduced-motion list; no other
  // component category has any business styling a dialog.
  const strays = names.filter(
    (name, index) => name !== "overlay" && name !== "base" && sheets[index].includes(".m-dialog"),
  );
  assertEqual(strays.join(", "), "");
  assert(sheets[names.indexOf("overlay")].includes(".m-dialog-header-draggable"), "the drag cursor is in overlay");
});

// ── useForm / usePresence ───────────────────────────────────────────────────

test("useForm: field(name, { type: 'checkbox', onInput }) forwards onInput like the other types", async () => {
  const container = mountPoint();
  const calls = [];
  let form;

  function Widget() {
    form = useForm({ initialValues: { terms: false } });
    return h(Checkbox, {
      ...form.field("terms", { type: "checkbox", onInput: () => calls.push("input"), onChange: () => calls.push("change") }),
      label: "Terms",
    });
  }

  render(Widget, container);
  await flush();

  container.querySelector("input").click();
  await flush();

  assertEqual(calls.join(","), "input,change");
  assertEqual(form.values.terms, true);
});

test("usePresence: list items without key, id or getKey warn once instead of colliding silently", async () => {
  const container = mountPoint();
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (message) => warnings.push(String(message));

  try {
    function Widget() {
      const [tick, setTick] = useState(0);
      const keyless = usePresence([{ label: "a" }, { label: "b" }]);
      const keyed = usePresence([{ id: 1 }, { key: "k" }, "plain"]);
      return h("button", { onClick: () => setTick(tick + 1) }, `${keyless.length}/${keyed.length}`);
    }

    render(Widget, container);
    await flush();
    container.querySelector("button").click();
    await flush();
  } finally {
    console.warn = originalWarn;
  }

  const presence = warnings.filter((message) => message.includes("usePresence"));
  assertEqual(presence.length, 1, "two renders, two keyless items, one warning");
  assertEqual(container.querySelector("button").textContent, "1/3", "keyless items collapse; keyed ones don't");
});

// ── NumberInput ─────────────────────────────────────────────────────────────

test("NumberInput: a typed value passes through while editing and is clamped to min/max on blur", async () => {
  const container = mountPoint();
  let currentValue;
  let blurs = 0;

  function Wrapper() {
    const [value, setValue] = useState(5);
    currentValue = value;
    return h(NumberInput, { label: "Qty", min: 0, max: 10, value, onChange: setValue, onBlur: () => { blurs += 1; } });
  }

  render(Wrapper, container);
  await flush();

  const input = () => container.querySelector("input[type=number]");
  const type = (value) => {
    input().value = value;
    input().dispatchEvent(new Event("input", { bubbles: true }));
  };
  const blur = () => input().dispatchEvent(new FocusEvent("blur"));

  type("250");
  await flush();
  assertEqual(currentValue, 250, "typing is never interrupted");

  blur();
  await flush();
  assertEqual(currentValue, 10, "blur clamps to max");

  type("-4");
  await flush();
  blur();
  await flush();
  assertEqual(currentValue, 0, "blur clamps to min");

  type("7");
  await flush();
  blur();
  await flush();
  assertEqual(currentValue, 7, "an in-range value is left alone");
  assertEqual(blurs, 3, "the caller's onBlur still runs");
});

// ── SwipeableListItem ───────────────────────────────────────────────────────

function pointer(type, target, clientX, extra = {}) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX,
      clientY: 10,
      ...extra,
    }),
  );
}

test("SwipeableListItem: a mouse drag reveals the actions, and the drag's click never reaches the row", async () => {
  const container = mountPoint();
  let rowClicks = 0;

  render(
    () =>
      h(
        SwipeableListItem,
        { actions: [{ label: "Delete" }, { label: "Archive" }], actionWidth: 72 },
        h("button", { type: "button", className: "row", onClick: () => { rowClicks += 1; } }, "Row"),
      ),
    container,
  );
  await flush();

  const track = container.querySelector(".m-swipeable-track");
  const row = container.querySelector(".row");

  pointer("pointerdown", row, 300);
  pointer("pointermove", row, 290);
  pointer("pointermove", row, 180);
  await flush();
  assert(track.classList.contains("m-swipeable-swiping"), "the drag is live");

  pointer("pointerup", row, 180);
  row.click();
  await flush();

  assertEqual(track.style.transform, "translateX(-144px)", "past 40% it snaps fully open");
  assertEqual(rowClicks, 0, "the click that ends the drag is swallowed");

  await new Promise((resolve) => setTimeout(resolve, 0));
  row.click();
  assertEqual(rowClicks, 1, "later clicks go through");
});

test("SwipeableListItem: a press that stays inside the slop is a plain click", async () => {
  const container = mountPoint();
  let rowClicks = 0;

  render(
    () =>
      h(
        SwipeableListItem,
        { actions: [{ label: "Delete" }] },
        h("button", { type: "button", className: "row", onClick: () => { rowClicks += 1; } }, "Row"),
      ),
    container,
  );
  await flush();

  const track = container.querySelector(".m-swipeable-track");
  const row = container.querySelector(".row");

  pointer("pointerdown", row, 300);
  pointer("pointermove", row, 297);
  pointer("pointerup", row, 297);
  row.click();
  await flush();

  assertEqual(rowClicks, 1);
  assertEqual(track.style.transform, "translateX(0px)");
  assert(!track.classList.contains("m-swipeable-swiping"));
});

test("SwipeableListItem: focus on an action reveals them, focus leaving the group hides them", async () => {
  const container = mountPoint();
  let archived = 0;

  render(
    () =>
      h(
        "div",
        null,
        h(
          SwipeableListItem,
          { actions: [{ label: "Delete" }, { label: "Archive", onClick: () => { archived += 1; } }], actionWidth: 72 },
          h("div", { className: "row" }, "Row"),
        ),
        h("button", { type: "button", id: "swipe-outside" }, "Outside"),
      ),
    container,
  );
  await flush();

  const track = container.querySelector(".m-swipeable-track");
  const action = (index) => container.querySelectorAll(".m-swipeable-action")[index];

  action(0).focus();
  await flush();
  assertEqual(track.style.transform, "translateX(-144px)", "tabbing in reveals the actions");

  action(1).focus();
  await flush();
  assertEqual(track.style.transform, "translateX(-144px)", "moving between actions keeps them revealed");

  // .click() is a detail-0 click, the shape Enter and Space produce.
  action(1).click();
  await flush();
  assertEqual(archived, 1);
  assertEqual(track.style.transform, "translateX(-144px)", "focus is still there, so they stay visible");

  container.querySelector("#swipe-outside").focus();
  await flush();
  assertEqual(track.style.transform, "translateX(0px)", "focus moving on hides them");
});

test("SwipeableListItem: with an icon, the action's label becomes its accessible name", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        SwipeableListItem,
        { actions: [{ label: "Delete", icon: "x" }, { label: "Archive" }] },
        h("div", null, "Row"),
      ),
    container,
  );
  await flush();

  const [iconOnly, textOnly] = container.querySelectorAll(".m-swipeable-action");
  assertEqual(iconOnly.getAttribute("aria-label"), "Delete");
  assertEqual(textOnly.getAttribute("aria-label"), null, "visible text needs no aria-label");
  assertEqual(textOnly.textContent, "Archive");
});

// ── Claims AI_SPEC gained after the third context-free rebuild of the tutorial ──
// Each was something the AI had to probe for, or worked around for want of a line.

test("spec §9: `ref` is forwarded to the root like any other unknown prop — and to the control on a field", async () => {
  const refs = {};
  const container = mountPoint();

  function Widget() {
    refs.alert = useRef(null);
    refs.input = useRef(null);
    return h(
      "div",
      null,
      h(Alert, { ref: refs.alert, variant: "success" }, "Sent"),
      h(TextField, { ref: refs.input, id: "parity-ref", label: "Name" }),
    );
  }

  render(Widget, container);
  await flush();

  assert(refs.alert.current?.classList.contains("m-alert"), "the Alert's ref is its root element");
  assertEqual(refs.input.current?.tagName, "INPUT", "a field's ref is the control");
});

test("spec §8: an aria attribute is written from its camelCase prop or its own name, on any element", async () => {
  const container = mountPoint();
  render(
    () => h("div", { id: "parity-aria", "aria-owns": "parity-list", ariaLabelledby: "parity-title", ariaRoledescription: "slide" }),
    container,
  );
  await flush();

  const node = container.querySelector("#parity-aria");
  assertEqual(node.getAttribute("aria-owns"), "parity-list", "the hyphenated key");
  assertEqual(node.getAttribute("aria-labelledby"), "parity-title", "a camelCase prop");
  assertEqual(node.getAttribute("aria-roledescription"), "slide", "a camelCase prop no table ever listed");
});

test("spec §8: removing a camelCase aria prop removes its attribute", async () => {
  let setPressed;
  function Toggle() {
    const [pressed, set] = useState(true);
    setPressed = set;
    return h("button", { id: "parity-pressed", ariaPressed: pressed ? "true" : undefined, ariaKeyshortcuts: pressed ? "P" : undefined }, "Bold");
  }
  const container = mountPoint();
  render(Toggle, container);
  await flush();

  const node = container.querySelector("#parity-pressed");
  assertEqual(node.getAttribute("aria-pressed"), "true", "precondition: set");
  assertEqual(node.getAttribute("aria-keyshortcuts"), "P", "precondition: set");
  setPressed(false);
  await flush();
  assertEqual(node.getAttribute("aria-pressed"), null, "aria-pressed removed");
  assertEqual(node.getAttribute("aria-keyshortcuts"), null, "aria-keyshortcuts removed");
});

test("spec §6: useTranslation puts values in literally, once, and falls back to the key", async () => {
  let t;
  const container = mountPoint();

  function Widget() {
    ({ t } = useTranslation({ thanks: "Thanks, {name}! Code {code}." }));
    return h("p", null, t("thanks", { name: "$& $1 {code}", code: 7 }));
  }

  render(Widget, container);
  await flush();

  assertEqual(container.textContent, "Thanks, $& $1 {code}! Code 7.", "a value is never expanded again");
  assertEqual(t("missing.key"), "missing.key", "a missing key");
  assertEqual(t("thanks", { name: "Ana" }), "Thanks, Ana! Code {code}.", "a placeholder with no var");
});

test("spec §9: Avatar initials are the first and the last word's first letters", async () => {
  const container = mountPoint();
  render(
    () => h("div", null, ["Ada", "Ada Lovelace", "ada king lovelace"].map((name) => h(Avatar, { key: name, name }))),
    container,
  );
  await flush();

  const shown = [...container.querySelectorAll(".m-avatar")].map((avatar) => avatar.textContent);
  assertEqual(shown.join(), "A,AL,AL");
});

// §9 tells an app how to line a full-bleed Navbar's brand up with its centred
// content column. The formula has to clear the shell's own side padding as well
// as its centring margin — box-sizing: border-box puts that padding inside the
// max-width — and getting it wrong is invisible on a phone, where both terms
// collapse to the same 16px. The recipe here is the one the spec prints.
test("spec §9: the documented recipe lines the Navbar's brand up with the content column", async () => {
  const SHELL_MAX = 1120;
  const style = document.createElement("style");
  style.textContent = `
    .sp-shell { max-width: ${SHELL_MAX}px; margin-inline: auto; padding-inline: var(--m-space-4); }
    .sp-nav { padding-inline: max(var(--m-space-4), calc((100% - ${SHELL_MAX}px) / 2 + var(--m-space-4))); }
  `;
  document.head.append(style);

  try {
    const container = mountPoint();
    render(
      () =>
        h(
          "div",
          null,
          h(Navbar, { className: "sp-nav", brand: h("span", { id: "sp-brand" }, "Shop"), items: [{ label: "One", href: "#one" }] }),
          h("main", { className: "sp-shell" }, h("h2", { id: "sp-title" }, "Section")),
        ),
      container,
    );
    await flush();

    const left = (id) => container.querySelector(id).getBoundingClientRect().left;
    for (const width of [1400, 1280, 1152, 1120, 1000, 800, 390]) {
      container.style.width = `${width}px`;
      await flush();
      assertEqual(Math.round(left("#sp-brand") - left("#sp-title")), 0, `the brand's offset at ${width}px`);
    }
  } finally {
    style.remove();
  }
});

test("spec §8: a plain HTML attribute is written as HTML spells it, and reaches a field's control", async () => {
  const container = mountPoint();
  render(
    () =>
      h(TextField, {
        id: "parity-attrs",
        label: "E-mail",
        inputmode: "email",
        autocomplete: "email",
        spellcheck: "false",
        "data-testid": "email",
      }),
    container,
  );
  await flush();

  const input = container.querySelector("#parity-attrs");
  assertEqual(input.getAttribute("inputmode"), "email", "inputmode");
  assertEqual(input.getAttribute("autocomplete"), "email", "autocomplete");
  assertEqual(input.getAttribute("data-testid"), "email", "a data-* attribute");
});

// spellcheck, draggable and translate are enumerated attributes with a boolean
// IDL property. The string "false" assigned to that property is truthy, and
// removing the attribute restores the default — which is on — so both generic
// paths turned spellcheck ON when asked to turn it off.
test("spec §8: spellcheck, draggable and translate accept a boolean or HTML's own string", async () => {
  const container = mountPoint();
  render(
    () =>
      h(
        "div",
        null,
        h("input", { id: "p-sc-bool", spellcheck: false }),
        h("input", { id: "p-sc-str", spellcheck: "false" }),
        h("input", { id: "p-sc-on", spellcheck: true }),
        h("div", { id: "p-drag", draggable: true }),
        h("div", { id: "p-tr", translate: false }),
      ),
    container,
  );
  await flush();

  const node = (id) => container.querySelector(id);
  assertEqual(node("#p-sc-bool").spellcheck, false, "spellcheck: false");
  assertEqual(node("#p-sc-str").spellcheck, false, 'spellcheck: "false"');
  assertEqual(node("#p-sc-on").spellcheck, true, "spellcheck: true");
  assertEqual(node("#p-drag").draggable, true, "draggable: true");
  assertEqual(node("#p-tr").getAttribute("translate"), "no", "translate: false writes HTML's own value");
});

test("spec §6: reset() clears the error, and a later visit to a required empty field brings it back", async () => {
  let form;
  const container = mountPoint();

  function Widget() {
    form = useForm({
      initialValues: { name: "" },
      validate: (values) => ({ name: values.name.trim() ? "" : "Required" }),
      onSubmit: () => {},
    });
    return h(
      "form",
      { noValidate: true, onSubmit: form.handleSubmit() },
      h(TextField, { ...form.field("name"), id: "parity-reset", label: "Name", required: true }),
    );
  }

  render(Widget, container);
  await flush();

  const field = container.querySelector("#parity-reset");
  field.focus();
  field.blur();
  await flush();
  assertEqual(form.errors.name, "Required", "the blur validated the empty required field");

  form.reset();
  await flush();
  assertEqual(Object.keys(form.touched).length, 0, "reset clears touched");
  assert(!form.errors.name, "reset clears the error");
  assertEqual(container.querySelector("#parity-reset-error"), null, "and the error line with it");

  // A reset form is empty, not valid: a later visit behaves like a fresh form.
  field.focus();
  field.blur();
  await flush();
  assertEqual(form.errors.name, "Required", "the first blur after a reset validates again");
});

test("spec §9: a field's error is a .m-error line with id {id}-error, named by the control's aria-describedby", async () => {
  const fields = [
    ["TextField", (error) => h(TextField, { id: "pe-text", label: "Name", error })],
    ["Textarea", (error) => h(Textarea, { id: "pe-area", label: "Notes", error })],
    ["Select", (error) => h(Select, { id: "pe-select", label: "Size", options: [{ value: "s", label: "S" }], error })],
    ["Checkbox", (error) => h(Checkbox, { id: "pe-check", label: "Terms", error })],
    ["Radio", (error) => h(Radio, { id: "pe-radio", label: "Yes", error })],
    ["RadioGroup", (error) => h(RadioGroup, { id: "pe-group", label: "Pick", options: [{ value: "a", label: "A" }], error })],
    ["Slider", (error) => h(Slider, { id: "pe-slider", label: "Volume", value: 5, error })],
    ["RangeSlider", (error) => h(RangeSlider, { id: "pe-range", label: "Price", error })],
    ["NumberInput", (error) => h(NumberInput, { id: "pe-number", label: "Qty", value: 1, error })],
    ["DatePicker", (error) => h(DatePicker, { id: "pe-date", label: "Date", error })],
    ["TimePicker", (error) => h(TimePicker, { id: "pe-time", label: "Time", error })],
    // No id and one control: FormField wires it (a generated id).
    ["FormField", (error) => h(FormField, { label: "Wired", error }, h("input", { className: "m-field" }))],
  ];

  for (const [name, make] of fields) {
    const container = mountPoint();
    let error = "Bad";
    let setError;
    function Widget() {
      const [e, set] = useState(error);
      setError = set;
      return make(e);
    }
    render(Widget, container);
    await flush();

    const line = container.querySelector(".m-error");
    assert(line, `${name}: no .m-error line`);
    assertEqual(line.textContent, "Bad", `${name}: the line carries the message`);
    const control = container.querySelector('[aria-invalid="true"]');
    assert(control, `${name}: no control with aria-invalid="true"`);
    assert(line.id.endsWith("-error"), `${name}: the line's id is ${line.id}`);
    assert((control.getAttribute("aria-describedby") || "").split(" ").includes(line.id),
      `${name}: aria-describedby does not name the error line`);
    assertEqual(line.getAttribute("role"), null, `${name}: the line is not a live region`);

    setError("");
    await flush();
    assertEqual(container.querySelector(".m-error"), null, `${name}: the line stays after the error clears`);
    assertEqual(container.querySelector("[aria-invalid]"), null, `${name}: aria-invalid stays after the error clears`);
  }
});
