// The screens. What they do lives in keeper.js.
import { el, p, field, form, action, sure, choice, show, guard, say, when, count, step } from "./ui.js";
import { Keeper } from "./keeper.js";
import { OneDrive, createSignIn } from "./onedrive.js";
import { openLocal, onlyTab } from "./local.js";
import { checkPassword, generatePassword, sameGroup } from "./secrets.js";
import { unb64 } from "./vault.js";
import { entries, extras, setSetting, openDraft, isSaved } from "./entries.js";
import { app, back, tabs, tools, goTo, refresh, reset, startList, toggleList } from "./screens/frame.js";
import { unfinished, isOpen, forget } from "./screens/draft.js";
import { editEntry, editHealth, dropFiles } from "./screens/edit.js";
import { mac } from "./mac.js";
import { tagsPage } from "./screens/tags.js";
import { myTests } from "./screens/mytests.js";
import { exportScreen } from "./screens/export.js";
import "./screens/overview.js";
import "./screens/timeline.js";
import "./screens/tests.js";
import "./screens/review.js";
import { size } from "./screens/entry.js";
import { startImport, canImport, importPage } from "./screens/import.js";
import { findText, startScanner } from "./screens/texts.js";
import { CONFIG } from "../config.js";

const root = document.documentElement, LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const ua = navigator.userAgent, device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad" : /Mac/.test(ua) ? "Mac" : "device";
const TOUCH = { iPhone: "Face ID", iPad: "Face ID or Touch ID", Mac: "Touch ID" }[device] || "a passkey";
let keeper, signin, local, canTouch = false, leaving = false;

// ------------------------------------------------------------------ shared pieces
const userName = () => el("input", { type: "text", autocomplete: "username", value: "Health Records", readonly: true, hidden: true, tabindex: "-1" });
const currentField = (label = "Password", more = {}) => field(label, { type: "password", autocomplete: "current-password", ...more });

function newPassword() {
  const a = field("New password", { type: "password", autocomplete: "new-password", hint: "At least 14 characters. Several unrelated words work well." });
  const b = field("New password again", { type: "password", autocomplete: "new-password" });
  const suggest = el("button", { type: "button", class: "plain", onclick: () => {
    for (const f of [a, b]) { f.input.value = generatePassword.last ||= generatePassword(); f.input.type = "text"; f.node.querySelector(".show").textContent = "Hide"; }
    generatePassword.last = null; say("Filled in. Save it before you continue.");
  } }, "Suggest one");
  return { node: [a.node, suggest, b.node], read() {
    const c = checkPassword(a.value);
    if (!c.ok) throw new Error(c.reason);
    if (a.value !== b.value) throw new Error("The two passwords don't match.");
    return a.value;
  } };
}

/** Shows a new recovery code, then makes sure it was written down. done() runs only after that. */
function recoveryCode({ text, done, doneLabel, cancel, setup = false }) {
  const groups = text.split("-");
  const showIt = () => show({ title: "Your recovery code", locked: setup, body: [
    p("If you forget your password, this code is the only way back to your records. Nobody can reset it for you."),
    el("div", { class: "paper" }, el("p", { class: "print-only" }, "Health Records recovery code"),
      el("ol", { class: "code", "aria-label": "Recovery code" }, groups.map((g) => el("li", {}, g))),
      el("p", { class: "print-only" }, `Made on ${new Date().toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })} for ${location.origin}/`)),
    p("Keep it on paper, away from this device. Don't save it in OneDrive."),
    el("button", { type: "button", class: "second", onclick: () => (mac ? mac.print() : print()) }, "Print"),
    el("button", { type: "button", class: "main", onclick: check }, "I have it on paper"),
    cancel && back("Cancel", cancel)] });
  const check = () => {
    const first = Math.floor(Math.random() * groups.length), second = (first + 1 + Math.floor(Math.random() * (groups.length - 1))) % groups.length;
    const asked = [first, second].sort((a, b) => a - b).map((n) => ({ n, f: field(`Group ${n + 1} of ${groups.length}`, { autocomplete: "off", class: "codebox", maxlength: "8" }) }));
    show({ title: "Check your copy", locked: setup, body: [p("Type these two groups from the paper."),
      form(doneLabel, async () => {
        for (const { n, f } of asked) if (!sameGroup(f.value, groups[n])) throw new Error(`Group ${n + 1} doesn't match. Compare it with the code.`);
        return done();
      }, asked.map((a) => a.f.node)), back("Show the code again", showIt)] });
  };
  showIt();
}

// ------------------------------------------------------------------ before unlocking
function connect(note) {
  show({ title: "Your medical records, locked in your own OneDrive", locked: true, body: [
    note && p(note),
    p("Everything is encrypted on this device before it is saved. Microsoft stores the files but can't read them, and neither can anyone without your password."),
    action("Sign in to Microsoft", () => signin.signIn(), "main"),
    el("p", { class: "hint" }, "The app can only reach its own folder in your OneDrive.")] });
}

function problem(title, message, again = boot) {
  show({ title, locked: true, body: [p(message), action("Try again", again, "main")] });
}

function setUp({ setAside = false } = {}) {
  const pass = newPassword();
  show({ title: "Choose a password", locked: true, body: [
    p("You'll use it to open your records on any device. Nobody can reset it for you, so choose one you'll remember or save it in your password manager."),
    form("Continue", async () => {
      const { recoveryText } = await keeper.prepare(pass.read());
      return () => recoveryCode({ setup: true, text: recoveryText, doneLabel: "Finish setting up", done: async () => { await keeper.finishSetup({ setAside }); await remember(); return offerTouch; } });
    }, userName(), pass.node)] });
}

function offerTouch() {
  const next = () => home();
  show({ title: canTouch ? `Open with ${TOUCH}?` : "Your vault is ready", body: [
    canTouch && p(`You can use ${TOUCH} on this ${device} instead of typing your password. The password always works too.`),
    !mac && p("Browser extensions that can read every site could also read your records while they're open. In your browser's extension settings, block them on ", el("b", {}, location.host), "."),
    canTouch && touchButton(next, "main"),
    el("button", { type: "button", class: canTouch ? "plain" : "main", onclick: next }, canTouch ? "Not now" : "Open my records")] });
}
/** now: the current-password field, when the password is needed. */
function touchButton(done, cls, now) {
  const a = action(`Use ${TOUCH}`, async () => {
    if (now && !now.value) throw new Error("Type your current password first.");
    if (await keeper.addPasskey(device === "device" ? "Other device" : device, now?.value).catch(wrongCurrent)) return done;
    a.querySelector("button").textContent = "Finish turning it on";
    throw new Error("One more step: press the button again to confirm.");
  }, cls);
  return a;
}
function touchScreen() {
  const now = currentField("Current password");
  show({ title: `Open with ${TOUCH}`, tabs: tabs(), tools: tools("settings"), body: [p(`Turn this on only if nobody else can unlock this ${device}.`), userName(), now.node, touchButton(settings, "main", now), back("Cancel", settings)] });
}
function removeTouch(k) {
  const now = currentField("Current password");
  show({ title: `Turn it off on ${k.name}?`, tabs: tabs(), tools: tools("settings"), body: [p("That device will ask for the password. An older copy of your key file could still open with it, so if the device was lost or stolen, use “My password was exposed” as well."),
    form("Turn off", async () => { await keeper.removePasskey(unb64(k.id), now.value).catch(wrongCurrent); return settings; }, userName(), now.node), back("Cancel", settings)] });
}

/** Face ID / Touch ID asks by itself, once each time the app is opened or come back to. due: it hasn't asked since then. */
const asking = { due: true, now: 0, until: 0, screen: null,
  /** The prompt itself takes the focus from the page: that isn't leaving. */
  away() { if (!this.now && Date.now() > this.until) this.due = true; },
  async during(work) { this.now++; this.due = false; try { return await work(); } finally { this.now--; this.until = Date.now() + 1000; } },
  /** Browsers only show the prompt on the page in use, and on an iPhone no event may say when that is. */
  async start(tries = 15) {
    const s = this.screen;
    if (!this.due || this.now || !s?.node.isConnected || keeper.unlocked || document.hidden) return;
    if (!document.hasFocus()) { if (tries) setTimeout(() => { if (s === this.screen) this.start(tries - 1); }, 200); return; }
    if (document.activeElement?.matches("input") || s.typed()) { this.due = false; return; }
    try { await step(s.work); } catch (e) { if (e.name !== "PasskeyError" && s.node.isConnected) s.node.querySelector(".error").textContent = e.message; }   // cancelled, or not allowed without a press: the button is there
  } };

async function unlock(note) {
  const touch = canTouch && await keeper.hasPasskey();
  const vaultChanged = (e) => { if (["vault-older", "vault-replaced", "vault-missing"].includes(e.code)) { boot(); return true; } };
  const pass = currentField("Password", touch ? {} : { autofocus: true });
  const work = async () => { try { await asking.during(() => keeper.unlockPasskey()); } catch (e) { if (vaultChanged(e)) return; throw e; } return opened; }, button = touch && action(`Open with ${TOUCH}`, work, "main");
  show({ title: "Locked", locked: true, body: [
    note && p(note),
    keeper.changedBy === "reset" ? [p("Your password was reset on another device. Use the new one."), back("I didn't reset it", goBackScreen)]
      : keeper.canGoBack && [p("Use the password that goes with the key file you chose."), back("Go back to the other key file", goBackScreen)],
    button,
    form("Open", async () => {
      try { await keeper.unlockPassword(pass.value); }
      catch (e) { if (vaultChanged(e)) return; if (e.code !== "auth") throw e; pass.input.select(); throw new Error("That password didn't open your records. Check it and try again."); }
      return opened;
    }, userName(), pass.node),
    back("Use recovery code", withCode)] });
  if (touch) document.querySelector("form .main").classList.replace("main", "second");
  asking.screen = touch && !note && keeper.changedBy !== "reset" && !keeper.canGoBack ? { node: button, work, typed: () => !!pass.value } : null;
  asking.start();
}

/** The key file changed and the records haven't opened since. This device still has the earlier one. */
function goBackScreen() {
  const inside = keeper.unlocked, now = field("Password from before the change", { type: "password", autocomplete: "off" });
  show({ title: "Go back to the earlier key file?", locked: !inside, body: [
    p("Do this if you chose the wrong file by mistake, or if nobody reset the password."),
    p("The password from before the change will open your records again, on every device. If you reset it because someone else knew it, don't go back: use the new password."),
    form("Go back to it", async () => { await keeper.goBack(now.value).catch(wrongCurrent); if (!inside) return boot; }, now.node),
    back("Cancel", inside ? troubleScreen : () => unlock())] });
}

function withCode() {
  const code = field("Recovery code", { autocomplete: "off", class: "codebox", hint: "Capital letters and dashes don't matter.", autofocus: true });
  show({ title: "Open with your recovery code", locked: true, body: [form("Open", async () => {
    try { await keeper.unlockRecovery(code.value); }
    catch (e) { throw e.code === "auth" ? new Error("This code is complete, but it isn't the current one for these records. It may have been replaced by a newer one.") : e; }
    return opened;
  }, code.node), back("Use password", () => unlock())] });
}

function mustChoose() {
  const pass = newPassword();
  show({ title: "Choose a new password", body: [p("You opened your records with the recovery code. Set a new password to continue. The recovery code stays the same."),
    form("Save new password", async () => { await keeper.changePassword(null, pass.read()); return opened; }, userName(), pass.node)] });
}

const remember = async () => { if (signin.accountId) await local.set("account", signin.accountId); };

async function opened() {
  asking.due = false;
  if (document.hidden) keeper.session.hidden();
  else if (!document.hasFocus()) keeper.session.blurred();
  if (!keeper.unlocked) return;
  await remember();
  if (keeper.mustSetPassword) return mustChoose();
  if (keeper.trouble) return troubleScreen();
  keeper.finishingReset.then(refresh);
  await resume();
  findText().then(() => keeper.fillKept());
}

/** Back to an unfinished form if there is one, otherwise Overview. */
async function resume() {
  const kept = keeper.unlocked && !keeper.trouble && await keeper.loadDraft();
  if (!keeper.unlocked) return;
  if (kept) {
    const draft = openDraft(kept);
    if (!isSaved(keeper.records, draft)) { goTo("overview"); return (draft.form === "health" ? editHealth : editEntry)(draft, "What you were typing was kept."); }
    await keeper.dropDraft();   // it had been saved after all
  }
  home();
  tidy();
}
/** Once a week, quietly: files that nothing has mentioned for a long time. */
async function tidy() {
  const last = await local.get("tidied");
  if (last && Date.now() - last < 7 * 86400000) return;
  try { await keeper.removeUnused(); await local.set("tidied", Date.now()); } catch { /* next time */ }
}

// ------------------------------------------------------------------ records
const home = () => goTo("overview");

async function sync() {
  if (!keeper.unlocked) return;
  try { await keeper.sync(); } catch { if (keeper.trouble && !isOpen()) return troubleScreen(); }
  refresh();
  if (keeper.unlocked && !keeper.trouble) findText().then(() => keeper.fillKept());
}
async function goSignIn() { await keeper.saveDraft(); await signin.signIn(); }

function notices() {
  const out = [], add = (text, ...more) => out.push(el("div", { class: "notice" }, p(text), more));
  if (keeper.problem === "signin") add(`Microsoft needs you to sign in again. ${keeper.unsent ? "Your changes are kept on this device until then." : "Until then you're seeing this device's copy."}`, action("Sign in to Microsoft", goSignIn, "second"));
  else if (keeper.unsent) add("Your latest changes are only on this device. They'll be sent when OneDrive can be reached.", action("Send now", sync, "second"));
  else if (keeper.source === "device") add("OneDrive can't be reached. You're seeing this device's copy.", action("Try again", sync, "second"));
  if (keeper.vault.previous.length) add(keeper.resetProblem ? "Some files still use the old key. The app will try again next time you open it." : "Still locking your files with the new key. You can carry on.");
  if (keeper.store.backupProblem) add("This week's backup didn't work. The app will try again with your next change.");
  if (keeper.archived) add(`This ${device} still has records locked with an earlier password. Open them to add them here.`, el("button", { type: "button", class: "second", onclick: archiveScreen }, "Open them"));
  return out;
}

// ------------------------------------------------------------------ something is wrong with the records
function troubleScreen() {
  forget();
  const t = keeper.trouble, fix = (label, work, cls = "main") => action(label, async () => { await work(); return resume; }, cls), body = [];
  let title;
  if (t.code === "rollback") {
    title = "OneDrive has an older copy";
    const row = (name, d) => el("div", {}, el("dt", {}, name), el("dd", {}, d ? `${count(d.items, "record")}, last changed ${when(d.changed)}` : "No copy"));
    body.push(p("This happens when an earlier version of a file is restored. Nothing has been changed yet."),
      el("dl", {}, row(`This ${device}`, t.device), row("OneDrive", t.onedrive)),
      keeper.canGoBack && action("Go back to the earlier key file", () => goBackScreen, "main"),
      keeper.canRestoreHere && [fix("Keep the newer records", () => keeper.resolveRollback("keep-newer")), el("p", { class: "hint" }, "Anything added only to the older copy is kept too.")],
      fix("Use the older copy", () => keeper.resolveRollback("accept-older"), "second"), el("p", { class: "hint" }, keeper.canRestoreHere ? "The newer records are saved as a backup first." : "Records kept on this device from before can be added afterwards."));
  } else if (t.code.startsWith("vault-")) {
    title = "The key file in OneDrive has changed"; body.push(p(`${t.message} Lock the app to see what you can do. Nothing has been changed.`), action("Lock", () => keeper.lock(), "main"));
  } else if (t.code === "newer-format") {
    title = "This app needs updating"; body.push(mac ? p("Your records were saved by a newer version of the app. This Mac app has to be built again before it can open them. Nothing has been changed.") : p("Your records were saved by a newer version of the app. Reload to update it."), !mac && action("Reload", async () => { await (await navigator.serviceWorker?.getRegistration())?.update().catch(() => {}); setTimeout(() => location.reload(), 3000); }, "main"));
  } else if (t.code === "key") {
    title = "The password was reset"; body.push(p("Your records now use a new password, set on another device. Lock the app, then open it with that password."), action("Lock", () => keeper.lock(), "main"));
  } else {
    title = { missing: "The records file is missing", "older-key": "The records file uses a different key" }[t.code] || "The records file is damaged";
    body.push(p(t.code === "missing" ? "It isn't in the app's OneDrive folder any more. Nothing has been changed yet. If you deleted it by mistake, you can also restore it from OneDrive's recycle bin." : t.code === "older-key" ? "It's probably an older copy, from before your password was reset. Nothing has been changed yet. If you've just reset the password on another device, open the app there first." : "The file in OneDrive can't be read. Nothing has been changed yet. OneDrive may have an earlier version you can restore."));
    if (keeper.canGoBack) body.push(action("Go back to the earlier key file", () => goBackScreen, "main"));
    if (keeper.canRestoreHere) body.push(fix(`Put back this ${device}'s copy (${count(entries(keeper.records).length, "record")})`, () => keeper.restoreMissing()));
    const list = el("div", {}, p("Looking for backups…"));
    keeper.listBackups().then((all) => list.replaceChildren(...(all.length ? [el("h2", {}, "Weekly backups"), ...all.reverse().map((b) => fix(`Restore ${when(b.made)}`, () => keeper.restoreBackup(b.name), "second"))] : [p("There are no backups."), keeper.canRestoreHere || keeper.canGoBack ? null : sure("Start with empty records", "Do this only if no other device has your records. The file that can't be read is kept in OneDrive, in the folder “aside”.", async () => { await keeper.startEmpty(); return resume; })].filter(Boolean))),
      (e) => list.replaceChildren(p(`Backups couldn't be listed. ${e.message}`)));
    body.push(list, action("Check again", async () => { await keeper.sync(); return resume; }, "second"));
  }
  body.push(back("Lock", () => keeper.lock()));
  show({ title, body });
}

/** Records this device kept from before a reset, or from another vault. */
function archiveScreen() {
  const now = field("Earlier password", { type: "password", autocomplete: "off", hint: `The one you used on this ${device} before ${when(keeper.archived.at)}.` });
  show({ title: "Records from before", tabs: tabs(), tools: tools("settings"), body: [p("They were kept because they may not be in OneDrive. Opening them adds them to your records."),
    form("Add them to my records", async () => { await keeper.openArchive(now.value).catch(wrongCurrent); return resume; }, now.node), back("Later", home),
    sure("Delete them", "Records that exist only here will be gone.", async () => { await keeper.dropArchive(); return home; })] });
}

// ------------------------------------------------------------------ settings
async function settings() {
  if (!keeper.unlocked) return;
  const { shown } = guard, here = await local.get("passkey");
  if (shown !== guard.shown) return;   // another page was opened meanwhile
  const row = (label, go) => el("li", {}, el("button", { type: "button", onclick: go }, label));
  show({ title: "Settings", tabs: tabs(), tools: tools("settings"), body: [
    el("button", { type: "button", class: "main", onclick: () => keeper.lock() }, "Lock now"),
    el("ul", { class: "rows" }, row("Tags", tagsPage), row("Your tests and names", myTests), canImport() && row("Import notes", importPage), row("Change password", changePasswordScreen), row("Make a new recovery code", newCodeScreen), row("My password was exposed", exposedScreen), row("Export everything", () => exportScreen(settings, userName))),
    el("h2", {}, "Lab ranges"),
    choice("Sex", [["M", "Male"], ["F", "Female"], ["", "Not given"]], extras(keeper.records).sex, async (v) => { try { await keeper.save((r) => setSetting(r, "sex", v)); say("Saved."); } catch (e) { say(e.message); } }).node,
    el("p", { class: "hint" }, "Some reports give one range for men (uomo) and one for women (donna). The app uses this one."),
    el("h2", {}, "Opening without the password"),
    keeper.vault.passkeys.length ? el("ul", { class: "devices" }, keeper.vault.passkeys.map((k) => el("li", {},
      el("span", {}, k.name, k.id === here?.id ? " (this device)" : "", el("span", { class: "hint" }, `Added ${when(k.created)}`)),
      el("button", { type: "button", class: "plain", onclick: () => removeTouch(k) }, "Turn off")))) : p("Every device asks for the password."),
    canTouch && !here && el("button", { type: "button", class: "second", onclick: touchScreen }, `Use ${TOUCH}`),
    el("h2", {}, "This device"),
    mac && p(`Health Records for Mac, version ${mac.version}.`),
    keeper.kept && keptLine(),
    p(signin.username ? `Signed in to OneDrive as ${signin.username}.` : "Signed in to OneDrive."),
    sure("Remove my data from this device", `This removes the copy kept on this ${device} and signs you out. ${keeper.unsent ? "Changes that haven't reached OneDrive will be lost." : "Your records stay in OneDrive."}${keeper.archived ? " The records locked with an earlier password will be lost." : ""}`,
      async () => {
        leaving = true;
        try { await keeper.forgetDevice(); await signin.signOut(); } catch { leaving = false; await boot(); }
      })] });
}

/** Documents kept on this iPhone, and the switch. It counts up while they are being downloaded. */
function keptLine() {
  const k = keeper.kept, text = el("span", { class: "hint", role: "status" }), box = el("input", { type: "checkbox", onchange: async () => { await k.turn(box.checked); keeper.fillKept(); } });
  const node = el("div", { class: "kept" }, text, el("label", {}, box, " Keep documents here, so they open without a signal"));
  const draw = async () => {
    if (!keeper.unlocked) return;
    const s = await k.status(); box.checked = s.on;
    text.textContent = !s.on ? "Documents are fetched from OneDrive each time." : `${count(s.count, "document")} kept on this ${device}, ${size(s.bytes)}.${s.count >= s.of ? "" : s.full ? ` There's no room for the ${s.of - s.count} oldest; they're fetched from OneDrive.` : ` ${s.of - s.count} still to download.`}`;
  };
  k.onChange = () => (node.isConnected ? draw() : undefined); draw();
  return node;
}

function changePasswordScreen() {
  const now = currentField("Current password"), pass = newPassword();
  show({ title: "Change password", tabs: tabs(), tools: tools("settings"), body: [p("If someone else may know your current password, use “My password was exposed” instead. It also changes the key that locks your files."),
    form("Save new password", async () => { await keeper.changePassword(now.value, pass.read()).catch(wrongCurrent); say("New password saved."); return settings; }, userName(), now.node, pass.node), back("Cancel", settings)] });
}
function wrongCurrent(e) { throw e.code === "auth" ? new Error("That password isn't right.") : e; }

function newCodeScreen() {
  const now = currentField("Current password");
  show({ title: "Make a new recovery code", tabs: tabs(), tools: tools("settings"), body: [p("Use this if you've lost the paper but nobody else could have it. The app stops accepting the old code, but the old code still opens earlier copies of your key file that OneDrive keeps for a while. If someone may have seen it, use “My password was exposed” instead."),
    form("Continue", async () => {
      const { recoveryText } = await keeper.prepareRecovery(now.value).catch(wrongCurrent);
      return () => recoveryCode({ text: recoveryText, doneLabel: "Replace the old code", cancel: settings, done: async () => { await keeper.commitRecovery(); say("New recovery code saved."); return settings; } });
    }, userName(), now.node), back("Cancel", settings)] });
}

function exposedScreen() {
  const now = currentField("Current password"), pass = newPassword();
  show({ title: "My password was exposed", tabs: tabs(), tools: tools("settings"), body: [
    p("This locks every file again with a new key. You'll get a new password and recovery code, and set up Face ID or Touch ID again on each device."),
    p("It can't protect copies someone has already taken: those still open with the old password."),
    form("Continue", async () => {
      const { recoveryText } = await keeper.prepareReset(now.value, pass.read()).catch(wrongCurrent);
      return () => recoveryCode({ text: recoveryText, doneLabel: "Lock everything again", cancel: settings, done: async () => {
        await keeper.commitReset((n, of) => say(`${n} of ${of} files done`));
        say("");
        const aside = await keeper.setAside().catch(() => 0);
        return () => resetDone(aside > 0);
      } });
    }, userName(), now.node, pass.node), back("Cancel", settings)] });
}
function resetDone(aside) {
  show({ title: "Your new password is on", tabs: tabs(), tools: tools("settings"), body: [
    p(keeper.resetProblem ? "Some files still use the old key. The app will try again next time you open it." : "Your records and documents are locked with the new key."),
    el("h2", {}, "One thing to do in OneDrive"),
    p("OneDrive keeps earlier versions of vault.json for a while, and those still open with the old password. To remove them:"),
    el("ol", {}, el("li", {}, "Open OneDrive in a browser and go to the Apps folder, then this app's folder."),
      el("li", {}, "Open Version history for vault.json and delete the older versions."), aside && el("li", {}, "Delete the folder named aside, unless something is missing from your records. The app put copies there when a file didn't fit, and a copy may still open with an old password."), el("li", {}, "Empty OneDrive's recycle bin.")),
    p("If the person could also open your Microsoft account, change that password first."),
    canTouch && touchButton(home, "second"), el("button", { type: "button", class: "main", onclick: home }, "Done")] });
}

// ------------------------------------------------------------------ starting
function otherAccount() {
  show({ title: "This is a different Microsoft account", locked: true, body: [p(`This ${device} has a copy of the records from another account. You're now signed in${signin.username ? ` as ${signin.username}` : ""}.`),
    action("Sign in with the other account", () => signin.signIn(), "main"),
    sure("Use this account instead", `The copy on this ${device} will be removed. Changes that haven't reached the other account's OneDrive will be lost.`, async () => { await keeper.forgetDevice(); await remember(); await boot(); })] });
}

/** OneDrive's vault.json has gone, is older, or belongs to another vault. Nothing changes until one of these is chosen. */
function vaultChoice(at) {
  const putBack = async () => { await keeper.putVaultBack(); await boot(); };
  if (at === "vault-missing") return show({ title: "The key file is missing from OneDrive", locked: true, body: [p(`vault.json, which unlocks your records, is missing or damaged. This ${device} still has a copy.`), action("Put it back", putBack, "main")] });
  const older = at === "vault-older";
  show({ title: older ? "OneDrive has an older key file" : "OneDrive has a different vault", locked: true, body: [
    p(older ? `vault.json in OneDrive is older than the copy on this ${device}. This happens when an earlier version is restored. It would bring back your earlier password.` : `This ${device} was used with another vault. Someone may have set the app up again, or deleted its files.`),
    action(older ? "Put the newer one back" : `Use this ${device}'s vault`, putBack, "main"), el("p", { class: "hint" }, older ? "Your current password keeps working." : "The other vault's files are moved aside, not deleted."),
    sure(older ? "Use the older one" : "Use the vault in OneDrive", older ? "You'll need the password from that time. What this device has is kept." : `You'll need that vault's password. Records on this ${device} are kept, and you can add them after opening it.`, async () => { await keeper.useOneDriveVault(); await boot(); })] });
}

async function boot() {
  const vaultHere = await local.get("vault");
  let known;
  try { known = await signin.init(await local.get("account")); if (signin.failed && !known) return connect("Signing in didn't finish. Try again."); }
  catch { if (!vaultHere) return problem("Couldn't reach Microsoft sign-in", "Check your connection and try again."); known = true; }
  if (signin.accountChanged && vaultHere) return otherAccount();
  if (!known && !vaultHere) return connect();
  try {
    const at = await keeper.start();
    if (at === "locked") return unlock();
    if (at === "new") return setUp();
    if (at !== "leftover") return vaultChoice(at);
    show({ title: "The key file is missing", locked: true, body: [p("OneDrive has encrypted records, but not vault.json, the file that unlocks them. Look for it in OneDrive's recycle bin and restore it, or open the app on a device you've used before."),
      action("Check again", boot, "main"), sure("Start again with an empty vault", "The old records are moved aside, not deleted, but they can't be opened without vault.json.", () => setUp({ setAside: true }))] });
  } catch (e) {
    if (e.code === "signin") return connect("Microsoft needs you to sign in again.");
    problem("Your records can't be opened yet", e.message);
  }
}

async function run() {
  if (self !== top) return show({ title: "Open this app directly", locked: true, body: p("For your safety, it doesn't run inside another page.") });
  const cover = (on) => root.classList.toggle("covered", on);
  const events = { session: { onCover: cover }, onLocked: () => {
    guard.turn++; mac?.closeDocument();
    forget(); reset(); say("");
    show({ title: "Locked", locked: true, body: null });   // at once: nothing below may wait with records on the page
    if (!leaving) boot().catch(cantStart);
  } };
  await mac?.start();
  const keep = ["iPhone", "iPad"].includes(device) ? {} : null;   // a computer is rarely without a connection
  if (LOCAL && new URLSearchParams(location.search).has("demo")) {
    ({ keeper, signin, local } = await (await import("../tests/demo.mjs")).demo({ ...events, keep }, new URLSearchParams(location.search).get("demo")));
    canTouch = true;
  } else {
    if (!mac) navigator.serviceWorker?.register("sw.js").catch(() => {});   // without it, the app only needs a connection to open
    if (!await onlyTab()) return show({ title: "Already open in another tab", locked: true, body: [p("The app runs in one tab at a time, so that two copies can't overwrite each other's changes. Use the other tab, or close it and try again."), action("Try again", run, "main")] });
    local = await openLocal();
    signin = mac ? mac.signIn : createSignIn({ clientId: CONFIG.clientId, redirectUri: new URL("./", location.href).href.split(/[?#]/)[0] });
    keeper = new Keeper({ drive: new OneDrive({ getToken: signin.getToken }), local, ...(mac && { passkeys: mac.passkeys }), keep, ...events });
    canTouch = mac ? mac.canTouch : !!await globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false);
  }
  guard.allows = (locked) => locked !== keeper.unlocked;   // lock screens only while locked, the rest only while unlocked
  keeper.draft = unfinished;
  guard.stale = refresh;
  // Holding Return must not press one button after another.
  addEventListener("keydown", (e) => { if (e.repeat && e.key === "Enter" && e.target.tagName !== "TEXTAREA") { e.preventDefault(); e.stopPropagation(); } }, true);
  Object.assign(app, { keeper, device, notices, trouble: troubleScreen, settings });
  if (mac) {
    startScanner(mac); startImport(mac);
    setInterval(() => { if (keeper.unlocked && !keeper.trouble) sync(); }, 120000);   // what the iPhone has added meanwhile
  }
  await startList(local);
  mac?.on("side", toggleList);
  matchMedia("(min-width: 56.25rem)").addEventListener("change", () => refresh({ force: true }));
  const returned = () => { if (!keeper.unlocked) asking.start(); else if (document.hasFocus()) asking.due = false; };
  const away = () => { if (mac?.looking) return; asking.away(); cover(true); keeper.session.hidden(); if (keeper.unlocked) keeper.saveDraft().catch(() => {}); };
  const again = async () => { await keeper.session.visible(document.hasFocus()); if (keeper.unlocked) sync(); returned(); };
  document.addEventListener("visibilitychange", () => (document.hidden ? away() : again()));
  addEventListener("pagehide", away);
  addEventListener("pageshow", (e) => { if (e.persisted) again(); });
  // A window left for another one often stays partly in sight, and then visibilitychange never comes.
  const inUse = async (e) => { if (document.hidden) return; await keeper.session.visible(); if (e.type === "focus" || keeper.unlocked) returned(); };
  addEventListener("blur", () => { if (mac?.looking) return; asking.away(); keeper.session.blurred(); });
  mac?.on("away", () => keeper.session.blurred());   // the whole app was left while Quick Look was open
  mac?.on("closed", () => { if (!document.hasFocus()) keeper.session.blurred(); });   // perhaps to go on in Preview
  mac?.on("active", async () => { await keeper.session.visible(); await keeper.session.activity(); });
  addEventListener("focus", inUse);
  for (const e of ["pointerdown", "keydown"]) addEventListener(e, inUse, { passive: true, capture: true });   // in case "focus" doesn't come
  addEventListener("online", sync);
  // Not "scroll": the page also scrolls itself, when something new has come in.
  for (const e of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(e, () => keeper.session.activity(), { passive: true, capture: true });
  // Files dropped anywhere on the window. Always taken: the browser would open them in place of the app.
  const free = () => keeper.unlocked && !keeper.trouble;
  addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = free() ? "copy" : "none"; } });
  addEventListener("drop", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); if (free()) dropFiles([...e.dataTransfer.files]); } });
  for (const [name, go] of Object.entries({ new: () => goTo("add"), find: () => tools()[0].go(), settings })) mac?.on(name, () => free() && !isOpen() && go());
  mac?.on("lock", () => keeper.lock());
  mac?.on("sleep", () => keeper.leave());   // also before quitting
  await boot();
}
const cantStart = (e) => problem("The app couldn't start", `${e.message} Private browsing can cause this, because the app needs to keep an encrypted copy on this device.`, () => location.reload());
run().catch(cantStart);
