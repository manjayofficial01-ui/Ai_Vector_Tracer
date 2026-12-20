/* AI Vector Tracer — Anna host adapter (gated). */
import { AnnaAppRuntime } from "/static/anna-apps/_sdk/latest/index.js";

const IN_HOST = new URLSearchParams(location.search).has("wid");
window.AVTR_ANNA = IN_HOST;

function note(text) {
  const el = document.getElementById("annaStatus");
  if (el) el.textContent = text;
}

async function main() {
  if (!IN_HOST) return;
  document.documentElement.dataset.anna = "1";
  const status = document.createElement("span");
  status.id = "annaStatus";
  status.className = "anna-status";
  status.textContent = "Anna · connecting…";
  const footer = document.querySelector(".canvas-footer");
  if (footer) footer.appendChild(status);

  let rt;
  try {
    rt = await AnnaAppRuntime.connect();
  } catch (e) {
    note("Anna · standalone preview");
    return;
  }
  window.AVTR_ANNA_RT = rt;

  try { await rt.window.set_title({ title: "AI Vector Tracer" }); } catch (e) {}

  async function hydrate() {
    try {
      const saved = await rt.storage.get({ key: "settings/v1", scope: "app" });
      if (!saved || !saved.value) { note("Anna · saved to your account"); return; }
      const s = saved.value;
      const set = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = String(v); };
      set("presetSelect", s.preset); set("colorsSlider", s.colors); set("colorsNumber", s.colors);
      set("thresholdSlider", s.threshold); set("toleranceSlider", s.bgTolerance);
      if (s.mode === "mono" || s.mode === "color") {
        const r = document.querySelector('input[name="mode"][value="' + s.mode + '"]');
        if (r) r.checked = true;
      }
      if (["low","medium","high","max"].includes(s.detail)) {
        const r = document.querySelector('input[name="detail"][value="' + s.detail + '"]');
        if (r) r.checked = true;
      }
      if (["sharp","balanced","smooth"].includes(s.smooth)) {
        const r = document.querySelector('input[name="smooth"][value="' + s.smooth + '"]');
        if (r) r.checked = true;
      }
      const rb = document.getElementById("removeBg");
      if (rb) rb.checked = !!s.removeBg;
      document.querySelectorAll(".settings input, .settings select").forEach((el) => {
        el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
      });
      note("Anna · restored from your account");
    } catch (e) {
      note("Anna · this session only (not saved)");
    }
  }
  hydrate();

  let timer = 0;
  function persist() {
    clearTimeout(timer);
    note("Anna · saving…");
    timer = setTimeout(async () => {
      try {
        const s = {
          preset: document.getElementById("presetSelect")?.value,
          colors: Number(document.getElementById("colorsSlider")?.value),
          threshold: Number(document.getElementById("thresholdSlider")?.value),
          bgTolerance: Number(document.getElementById("toleranceSlider")?.value),
          mode: document.querySelector('input[name="mode"]:checked')?.value,
          detail: document.querySelector('input[name="detail"]:checked')?.value,
          smooth: document.querySelector('input[name="smooth"]:checked')?.value,
          removeBg: document.getElementById("removeBg")?.checked
        };
        await rt.storage.set({ key: "settings/v1", value: s, scope: "app" });
        note("Anna · saved to your account");
      } catch (e) {
        note("Anna · this session only (not saved)");
      }
    }, 500);
  }
  document.querySelector(".settings")?.addEventListener("input", persist);
  document.querySelector(".settings")?.addEventListener("change", persist);

  try {
    rt.onThemeChange(({ theme }) => { document.documentElement.dataset.theme = theme; });
    rt.onLocaleChange(() => {}); // UI is English only; locale events must not re-render the workspace.
  } catch (e) {}
}

main();
