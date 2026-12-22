// Export everything: a readable copy, made on this device and handed to the user.
import { el, p, form, field, onLeave, guard, count } from "../ui.js";
import { exportAll } from "../export.js";
import { localDay } from "../entries.js";
import { app, back, page } from "./frame.js";

export function exportScreen(settings, userName) {
  const now = field("Current password", { type: "password", autocomplete: "current-password" }), bar = el("progress", { max: 1, value: 0, hidden: true, "aria-label": "Exporting" });
  page("Export everything", [
    p("This makes a copy of all your records, with every PDF and photo, that you can open without this app."),
    el("p", { class: "warn" }, "The copy isn't encrypted: anyone who gets it can read it. Don't save it in a synced folder such as OneDrive or iCloud Drive, and delete it when you no longer need it."),
    form("Export", async () => {
      const { turn, shown } = guard;
      await app.keeper.confirmPassword(now.value).catch((e) => { throw e.code === "auth" ? new Error("That password isn't right.") : e; });
      now.input.value = ""; bar.hidden = false;
      let out;
      try { out = await exportAll(app.keeper, { limit: app.device === "iPhone" || app.device === "iPad" ? 100e6 : 400e6, alive: () => turn === guard.turn && shown === guard.shown, onProgress: (x) => { bar.value = x; app.keeper.session.activity(); } }); }
      catch (e) { if (e.name === "StopError") return; throw e; } finally { bar.hidden = true; }
      return () => ready(out, settings);
    }, userName(), now.node, bar), back("Cancel", settings)], "settings");
}

function ready(out, settings) {
  const urls = [], day = localDay(new Date()), many = out.parts.length > 1;
  const button = (blob, i) => {
    const name = `export-${day}${many ? `-${i + 1}` : ""}.zip`, label = many ? `Save part ${i + 1} of ${out.parts.length}` : "Save the ZIP file", error = el("p", { class: "error", role: "alert" });
    return el("div", {}, el("button", { type: "button", class: "main", onclick: async () => {
      error.textContent = "";
      const file = new File([blob], name, { type: "application/zip" });
      if (app.device !== "Mac" && navigator.canShare?.({ files: [file] })) {   // an iPhone web app can't download, but it can hand a file to "Save to Files"
        try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== "AbortError") error.textContent = "It couldn't be saved. Try again."; }
        return;
      }
      const a = el("a", { href: URL.createObjectURL(blob), download: name }); urls.push(a.href); a.click();
    } }, label), error);
  };
  page("Your copy is ready", [
    out.failed.length > 0 && el("div", { class: "notice" }, p("This copy is not complete. These originals couldn't be opened:"), out.failed.map((f) => p(f.why))),
    p(`It holds ${count(out.files, "file")}, a table of all results, and a page to read (index.html).${many ? " Unpack all the parts into one folder." : ""}`),
    out.parts.map(button), p("It disappears from here when you leave this page or the app locks."), back("Done", settings)], "settings");
  onLeave(() => { for (const u of urls) URL.revokeObjectURL(u); });
}
