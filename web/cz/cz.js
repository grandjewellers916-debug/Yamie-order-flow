var __defProp = Object.defineProperty;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
window.CZ = function() {
  const CZ_SG = { diamond: 3.52, def: 5.8, min: 5.6, max: 6, step: 0.01 };
  const CZ_TYPES = [["diamond", "Natural Diamond"], ["labgrown", "Lab-Grown Diamond"]];
  const CZ_NOTE = "Estimated for equivalent stone volume. Final weight may vary depending on cut, dimensions and material density.";
  function czNum(t, dp) {
    const s = String(t == null ? "" : t).trim();
    if (s === "") return { blank: true };
    if (/^-/.test(s)) return { err: "Weight cannot be negative" };
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return { err: "Enter a valid number" };
    if ((s.split(".")[1] || "").length > dp) return { err: `Use up to ${dp} decimal places` };
    return { v: parseFloat(s) };
  }
  function czCount(t) {
    const s = String(t == null ? "" : t).trim();
    if (s === "") return { err: "Enter the number of stones" };
    if (/^\d+\.\d*$/.test(s) || /^\.\d+$/.test(s)) return { err: "Number of stones must be a whole number" };
    if (!/^\d+$/.test(s) || +s < 1) return { err: "Number of stones must be 1 or more" };
    if (+s > 1e5) return { err: "Number of stones is too large" };
    return { v: +s };
  }
  function czSg(t) {
    const n = czNum(t, 2);
    if (n.err || n.blank) return { err: "CZ specific gravity must be 5.60 to 6.00" };
    return n.v < CZ_SG.min || n.v > CZ_SG.max ? { err: "CZ specific gravity must be 5.60 to 6.00" } : n;
  }
  function czCalc(wt, unit, sg, n) {
    const w = +wt, s = +sg, c = +n;
    if (!(w > 0) || !Number.isFinite(w) || !(s >= CZ_SG.min && s <= CZ_SG.max) || !(c >= 1) || !Number.isInteger(c)) return null;
    const czCt = unit === "ct" ? w : w * 5, ct = czCt * (CZ_SG.diamond / s), cents = ct * 100;
    return { czCt, czG: czCt / 5, ct, g: ct / 5, cents, n: c, avgCt: ct / c, avgCents: cents / c, min: czCt * (CZ_SG.diamond / CZ_SG.max), max: czCt * (CZ_SG.diamond / CZ_SG.min) };
  }
  function czFmt(v, dp) {
    v = +v || 0;
    let d = dp;
    while (v > 0 && d < 12 && v < Math.pow(10, 1 - d)) d++;
    return v.toFixed(d);
  }
  const czShown = (ct) => czFmt(ct, 3);
  function czCard(card) {
    const list = (a) => (Array.isArray(a) ? a : []).slice(0, 60).map((r) => ({ upto: +(r && r.upto) > 0 ? +r.upto : "", rate: Math.max(0, +(r && r.rate) || 0) })).filter((r) => r.rate > 0).sort((a2, b) => (a2.upto === "" ? 1e9 : a2.upto) - (b.upto === "" ? 1e9 : b.upto));
    return { natural: list(card && card.natural), lab: list(card && card.lab) };
  }
  function czRate(card, type, avgCt) {
    if (!(avgCt > 0)) return null;
    const L = czCard(card)[type === "labgrown" ? "lab" : "natural"], i = L.findIndex((r) => r.upto === "" || avgCt <= r.upto + 1e-9);
    if (i < 0) return null;
    const from = i ? L[i - 1].upto : 0;
    return { rate: L[i].rate, label: L[i].upto === "" ? from ? `above ${from} ct` : "all sizes" : `${from ? from + "–" : "up to "}${L[i].upto} ct` };
  }
  const czKey = (c) => [(+(c.unit === "ct" ? c.wt : c.wt * 5)).toPrecision(12), (+c.sg).toFixed(2), c.type, +c.n, c.rate === "" || c.rate == null ? "" : +c.rate, c.grp || ""].join("|");
  function czRecord(c) {
    const w = czNum(c.wt, 12), n = czCount(c.n), s = czSg(c.sg);
    if (w.blank || w.err || !(w.v > 0)) throw new Error(w.err || "Enter the CZ weight");
    if (n.err) throw new Error(n.err);
    if (s.err) throw new Error(s.err);
    if (!["diamond", "labgrown"].includes(c.type)) throw new Error("Choose natural or lab-grown diamond");
    const unit = c.unit === "ct" ? "ct" : "g", x = czCalc(w.v, unit, s.v, n.v), rate = +c.rate > 0 ? +c.rate : "";
    return {
      id: String(c.id || "").slice(0, 24),
      grp: String(c.grp || "").trim().slice(0, 40),
      wt: w.v,
      unit,
      czG: x.czG,
      sg: s.v,
      type: c.type,
      n: n.v,
      mixed: !!c.mixed,
      ct: x.ct,
      g: x.g,
      cents: x.cents,
      avgCt: x.avgCt,
      min: x.min,
      max: x.max,
      shown: czShown(x.ct),
      rate,
      val: rate === "" ? 0 : Math.round(x.ct * rate * 100) / 100
    };
  }
  function czStone(c, old) {
    const r = czRecord(c), was = old && old.cz ? old.cz.orig || null : old || null, same = old || {};
    const s = {
      type: r.type,
      gem: "",
      shape: same.shape || "Round",
      size: same.size || "",
      ct: r.shown,
      pcs: r.n,
      wtg: czFmt(r.g, 4),
      quality: old && old.cz ? same.quality || "" : "",
      colour: old && old.cz ? same.colour || "" : "",
      setting: same.setting || "",
      unit: "ct",
      rate: r.rate,
      charge: "",
      grp: r.grp,
      cz: r
    };
    if (was) {
      const o = JSON.parse(JSON.stringify(was));
      delete o.cz;
      r.orig = o;
    }
    return s;
  }
  const CZU = /* @__PURE__ */ function() {
    const X = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const inr = (v) => "₹" + (Math.round(v * 100) / 100).toLocaleString("en-IN", Number.isInteger(Math.round(v * 100) / 100) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const NAMES = ["Centre Stone", "Side Stones", "Halo Stones", "Pavé Stones"];
    const typeName = (t) => (CZ_TYPES.find((x) => x[0] === t) || ["", ""])[1];
    const trim = (v, dp) => {
      let s = v.toFixed(dp);
      if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
      return s === "0" && v > 0 ? String(+v.toPrecision(3)) : s;
    };
    const GEM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 16 3-16M7.5 4 9 9l3-5 3 5 1.5-5"/></svg>';
    let O = null, G = [], cur = 0, el = null, start = "", adv = false, ask = false, uid = 0, back = null;
    const $c = (k) => el.querySelector('[data-c="' + k + '"]');
    const newId = () => "cz" + Date.now().toString(36) + (uid++).toString(36) + Math.random().toString(36).slice(2, 5);
    function mk(g) {
      g = g || {};
      const wt = g.wt === void 0 || g.wt === null || g.wt === "" ? "" : g.wt;
      const r = {
        id: g.id || newId(),
        grp: g.grp || "",
        unit: g.unit === "ct" ? "ct" : "g",
        txt: wt === "" ? "" : trim(+wt, 9),
        src: wt === "" ? null : { v: +wt, unit: g.unit === "ct" ? "ct" : "g" },
        n: String(g.n || 1),
        sg: (+g.sg || CZ_SG.def).toFixed(2),
        type: g.type === "diamond" ? "diamond" : "labgrown",
        man: {},
        mixed: !!g.mixed,
        old: g.old || null,
        was: g.was || ""
      };
      if (wt !== "" && isNaN(+wt)) {
        r.txt = String(wt);
        r.src = null;
      }
      if (g.rate !== "" && g.rate != null && +g.rate > 0) {
        const a = r.src && czCalc(r.src.v, r.src.unit, r.sg, r.n), c = a && !r.mixed && czRate(O.card, r.type, a.avgCt);
        if (!c || c.rate !== +g.rate) r.man[r.type] = String(g.rate);
      }
      return r;
    }
    function calc(g) {
      if (g.txt.trim() === "") return { blank: true };
      const w = g.src ? { v: g.src.v } : czNum(g.txt, 6);
      if (w.err) return { err: w.err, f: "wt" };
      if (!(w.v > 0)) return { err: "CZ weight must be more than zero", f: "wt" };
      const unit = g.src ? g.src.unit : g.unit, n = czCount(g.n), s = czSg(g.sg);
      if (n.err) return { err: n.err, f: "n" };
      if (s.err) return { err: s.err, f: "sg" };
      const r = czCalc(w.v, unit, s.v, n.v);
      if (!r) return { err: "Check the values", f: "wt" };
      if (O.maxG > 0 && r.czG > O.maxG + 1e-9) return { err: `This is more than ${O.maxNote || "the gross weight"} (${trim(O.maxG, 3)} g). Enter the stones only, without the metal.`, f: "wt" };
      const slab = g.mixed ? null : czRate(O.card, g.type, r.avgCt), t = g.man[g.type];
      let rate = slab ? slab.rate : "", rerr = "";
      if (t !== void 0) {
        if (String(t).trim() === "") rate = "";
        else {
          const q = czNum(String(t).replace(/,/g, ""), 2);
          if (q.err) rerr = "Rate: enter a valid amount";
          else rate = q.v > 0 ? q.v : "";
        }
      }
      if (rerr) return { err: rerr, f: "rate", r };
      return { r, wt: w.v, unit, slab, rate, val: rate === "" ? 0 : r.ct * rate, rec: { id: g.id, grp: g.grp, wt: w.v, unit, sg: s.v, type: g.type, n: n.v, rate, mixed: g.mixed } };
    }
    function state() {
      const C = G.map(calc), good = C.filter((c) => c.rec), bad = C.findIndex((c) => c.err);
      const same = good.length > 0 && C.every((c, i) => c.blank || c.rec && G[i].was && czKey(c.rec) === G[i].was);
      return { C, good, bad, same, ct: good.reduce((t, c) => t + c.r.ct, 0), g: good.reduce((t, c) => t + c.r.g, 0), n: good.reduce((t, c) => t + c.r.n, 0), val: good.reduce((t, c) => t + c.val, 0), noRate: good.filter((c) => c.rate === "").length };
    }
    function draw() {
      const g = G[cur], many = G.length > 1;
      el.querySelector(".czB").innerHTML = `
      ${many ? `<div class="czGs">${G.map((x, i) => `<button type="button" class="czG${i === cur ? " on" : ""}" data-g="${i}"><b>${X(x.grp || "Group " + (i + 1))}</b><small data-gs="${i}"></small></button>`).join("")}<button type="button" class="czG add" data-a="addg">+ Stone group</button></div>` : ""}
      <div class="czCols"><div class="czIn">
        ${many ? `<div class="czF"><label for="czGn">Group name</label><div class="czRow"><input id="czGn" data-c="grp" maxlength="40" list="czNames" value="${X(g.grp)}" placeholder="Group ${cur + 1}"><button type="button" class="czLink" data-a="delg">Remove</button></div><datalist id="czNames">${NAMES.map((n) => `<option value="${n}">`).join("")}</datalist></div>` : ""}
        <div class="czF">${many ? "" : '<button type="button" class="czLink top" data-a="addg">+ Stone group</button>'}<label for="czWt">Total CZ weight</label><div class="czRow"><input id="czWt" class="big" data-c="wt" inputmode="decimal" autocomplete="off" placeholder="0.000" value="${X(g.txt)}" aria-describedby="czEwt">
          <div class="czSeg" role="group" aria-label="Unit">${[["g", "Grams"], ["ct", "Carats"]].map(([k, l]) => `<button type="button" data-u="${k}" aria-pressed="${g.unit === k}">${l}</button>`).join("")}</div></div>
          <p class="czE" id="czEwt" data-e="wt"></p>${O.metalNote ? `<p class="czH">${X(O.metalNote)}</p>` : ""}
          ${O.diffG > 0 && G.length === 1 && !g.txt ? `<button type="button" class="czLink" data-a="diff">Use gross − net weight: ${trim(O.diffG, 3)} g</button>` : ""}</div>
        <div class="czF"><label for="czN">Number of stones</label><div class="czStep"><button type="button" data-a="n-" aria-label="One stone less">−</button><input id="czN" data-c="n" inputmode="numeric" autocomplete="off" value="${X(g.n)}"><button type="button" data-a="n+" aria-label="One stone more">+</button></div><p class="czE" data-e="n"></p>
          <label class="czChk" data-c="mixw"><input type="checkbox" data-c="mixed" ${g.mixed ? "checked" : ""}> Stones in this group are different sizes</label></div>
        <div class="czF"><label>Convert to</label><div class="czSeg wide" role="group" aria-label="Convert to">${CZ_TYPES.map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="${g.type === k}">${k === "labgrown" ? "Lab-Grown (LGD)" : l}</button>`).join("")}</div></div>
        <details class="czAdv" ${adv ? "open" : ""}><summary>Advanced settings</summary><div class="czF"><label for="czSg">CZ specific gravity (5.60 – 6.00)</label><div class="czStep"><button type="button" data-a="s-" aria-label="Lower">−</button><input id="czSg" data-c="sg" inputmode="decimal" autocomplete="off" value="${X(g.sg)}"><button type="button" data-a="s+" aria-label="Higher">+</button></div><p class="czE" data-e="sg"></p><p class="czH">Diamond specific gravity: 3.52 (fixed)</p></div></details>
      </div><div class="czOut">
        <div class="czRes" aria-live="polite"><span class="czTag">ESTIMATED</span><i class="czGem">${GEM}</i><small data-r="title"></small><div class="czBig"><b data-r="ct"></b><span>ct</span></div>
          <dl><div><dt>Cents</dt><dd data-r="cents"></dd></div><div><dt>Grams</dt><dd data-r="g"></dd></div><div><dt>Stones</dt><dd data-r="n"></dd></div><div><dt>Avg / stone</dt><dd data-r="avg"></dd></div><div><dt>Avg cents</dt><dd data-r="avgc"></dd></div><div><dt>Range</dt><dd data-r="range"></dd></div></dl></div>
        <div class="czPr"><div><span>Diamond weight</span><b data-r="pw"></b></div><div><label for="czRate">Rate per carat</label><span class="czRt">₹<input id="czRate" data-c="rate" inputmode="decimal" autocomplete="off" placeholder="Not set" ${O.canRate === false ? "disabled" : ""}></span></div><p class="czH" data-r="slab"></p><p class="czE" data-e="rate"></p><div class="tot"><span>Estimated diamond value</span><b data-r="val"></b></div></div>
        <div class="czSum" data-r="sum" hidden></div>
        <p class="czInfo">${X(CZ_NOTE)}</p>
      </div></div>`;
      live(true);
    }
    function live(first) {
      const st2 = state(), c = st2.C[cur], g = G[cur], r = c.r, q = (k) => el.querySelector('[data-r="' + k + '"]'), set = (k, v) => {
        q(k).textContent = v;
      };
      el.querySelectorAll("[data-e]").forEach((e) => {
        e.textContent = c.err && c.f === e.dataset.e ? c.err : "";
      });
      ["wt", "n", "sg", "rate"].forEach((k) => {
        const i = $c(k);
        if (i) i.setAttribute("aria-invalid", String(!!(c.err && c.f === k)));
      });
      set("title", typeName(g.type) + " weight");
      set("ct", r ? czFmt(r.ct, 3) : "—");
      set("cents", r ? czFmt(r.cents, 2) : "—");
      set("g", r ? czFmt(r.g, 4) + " g" : "—");
      set("n", r ? r.n.toLocaleString("en-IN") : "—");
      set("avg", r ? czFmt(r.avgCt, 4) + " ct" : "—");
      set("avgc", r ? czFmt(r.avgCents, 2) : "—");
      set("range", r ? `${czFmt(r.min, 3)} – ${czFmt(r.max, 3)} ct` : "—");
      q("ct").style.fontSize = r && czFmt(r.ct, 3).length > 9 ? "30px" : "";
      $c("mixw").hidden = !(+g.n > 1);
      const ri = $c("rate");
      if (first || document.activeElement !== ri) ri.value = g.man[g.type] !== void 0 ? g.man[g.type] : c.rate ? String(c.rate) : "";
      set("pw", r ? czFmt(r.ct, 3) + " ct" : "—");
      set("val", c.rec && c.rate !== "" ? inr(c.val) : "—");
      const slabT = !r ? "" : g.mixed ? "Different sizes: the rate card needs one size per group. Add a group for each size, or type the rate." : c.slab ? g.man[g.type] !== void 0 && c.rate !== c.slab.rate ? `Typed rate · rate card is ${inr(c.slab.rate)} (${c.slab.label} per stone)` : `Rate card: ${c.slab.label} per stone` : O.noCard || `No ${typeName(g.type).toLowerCase()} rate for this size. Type one.`;
      set("slab", slabT);
      st2.C.forEach((x, i) => {
        const s2 = el.querySelector('[data-gs="' + i + '"]');
        if (s2) s2.textContent = x.err ? "Check" : x.blank ? "No weight" : czFmt(x.r.ct, 3) + " ct";
      });
      const s = q("sum");
      s.hidden = G.length < 2;
      if (G.length > 1) s.innerHTML = `<b>All groups</b><div><span>Diamond weight</span><b>${czFmt(st2.ct, 3)} ct · ${st2.n.toLocaleString("en-IN")} stones</b></div>${CZ_TYPES.map(([k, l]) => {
        const a = st2.C.filter((x, i) => x.rec && G[i].type === k);
        return a.length && a.length < st2.good.length ? `<div><span>${l}</span><span>${czFmt(a.reduce((t, x) => t + x.r.ct, 0), 3)} ct</span></div>` : "";
      }).join("")}<div><span>Diamond value</span><b>${st2.good.length > st2.noRate ? inr(st2.val) : "—"}</b></div>${st2.noRate && st2.good.length > st2.noRate ? `<p class="czH">${st2.noRate} group(s) without a rate are not in the value.</p>` : ""}`;
      foot(st2);
    }
    const core = (k) => String(k).split("|").slice(0, 5).join("|");
    const replaced = (st2) => st2.C.map((c, i) => c.rec && G[i].old && core(czKey(c.rec)) !== core(G[i].was) ? i : -1).filter((i) => i >= 0);
    function foot(st2) {
      st2 = st2 || state();
      const ok = st2.good.length > 0 && st2.bad < 0 && !st2.same && !O.locked, f = el.querySelector(".czFt");
      const rep = replaced(st2);
      const why = O.locked ? O.locked : st2.same ? "This conversion is already applied." : st2.bad >= 0 && st2.bad !== cur ? `Check ${G[st2.bad].grp || "group " + (st2.bad + 1)}: ${st2.C[st2.bad].err}` : "";
      if (ask && ok) {
        f.innerHTML = `<div class="czAsk"><b>Replace the existing stone details?</b>${rep.map((i) => `<p>${X(G[i].old)} → ${czFmt(st2.C[i].r.ct, 3)} ct ${X(typeName(G[i].type))} (est.)</p>`).join("")}<p class="czH">The CZ stone is taken out of the price; its weight is kept for reference.</p></div><div class="czBt"><button type="button" class="czBtn" data-a="noask">Back</button><button type="button" class="czBtn pri" data-a="apply">Replace</button></div>`;
        return;
      }
      ask = false;
      f.innerHTML = `${why ? `<p class="czW">${X(why)}</p>` : ""}<div class="czBt">${O.onApply ? `<button type="button" class="czBtn pri" data-a="ask" ${ok ? "" : "disabled"}>${X(O.applyLabel || "Apply to Order")}</button>` : ""}<button type="button" class="czBtn" data-a="copy" ${st2.good.length ? "" : "disabled"}>Copy Result</button><button type="button" class="czBtn" data-a="reset">Reset</button><button type="button" class="czBtn" data-a="close">Cancel</button></div>`;
    }
    function text() {
      const st2 = state(), L = ["CZ to diamond weight (estimated)"];
      st2.C.forEach((c, i) => {
        if (!c.rec) return;
        const r = c.r, g = G[i];
        if (G.length > 1) L.push("", g.grp || "Group " + (i + 1));
        L.push(`CZ: ${trim(r.czG, 6)} g (${czFmt(r.czCt, 3)} ct) · ${r.n} stone${r.n > 1 ? "s" : ""} · SG ${(+g.sg).toFixed(2)}`, `${typeName(g.type)}: ${czFmt(r.ct, 3)} ct · ${czFmt(r.cents, 2)} cents · ${czFmt(r.g, 4)} g`, `Per stone: ${czFmt(r.avgCt, 4)} ct · ${czFmt(r.avgCents, 2)} cents`, `Range: ${czFmt(r.min, 3)} – ${czFmt(r.max, 3)} ct`);
        if (c.rate !== "") L.push(`Rate: ${inr(c.rate)}/ct · Value: ${inr(c.val)}`);
      });
      if (st2.good.length > 1) L.push("", `Total: ${czFmt(st2.ct, 3)} ct · ${st2.n} stones` + (st2.val && !st2.noRate ? ` · ${inr(st2.val)}` : ""));
      L.push("", CZ_NOTE);
      return L.join("\n");
    }
    function say(t) {
      if (O.toast) O.toast(t);
    }
    async function copy() {
      const t = text();
      let ok = false;
      try {
        if (O.copy && O.copy(t)) ok = true;
        else if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(t);
          ok = true;
        }
      } catch (e) {
      }
      if (!ok) {
        const a = document.createElement("textarea");
        a.value = t;
        a.style.cssText = "position:fixed;opacity:0";
        el.appendChild(a);
        a.select();
        try {
          ok = document.execCommand("copy");
        } catch (e) {
        }
        a.remove();
      }
      say(ok ? "Result copied" : "Copy is blocked here");
    }
    function apply() {
      const st2 = state();
      if (!st2.good.length || st2.bad >= 0 || st2.same || O.locked || el.dataset.done) return;
      el.dataset.done = "1";
      const out = st2.C.map((c) => c.rec).filter(Boolean), fn = O.onApply;
      close(true);
      fn(out);
    }
    function close(applied) {
      if (!el) return false;
      const f = O.onClose;
      el.remove();
      el = null;
      document.removeEventListener("keydown", key, true);
      if (back && back.focus) try {
        back.focus({ preventScroll: true });
      } catch (e) {
      }
      if (f) f(!!applied);
      return true;
    }
    function key(e) {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        return;
      }
      if (e.key !== "Tab") return;
      const a = [...el.querySelectorAll("button:not(:disabled),input:not(:disabled),summary")].filter((x) => x.offsetParent), i = a.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        a[a.length - 1].focus();
      } else if (!e.shiftKey && i === a.length - 1) {
        e.preventDefault();
        a[0].focus();
      }
    }
    function click(e) {
      if (e.target === el) return close();
      const b = e.target.closest("button");
      if (!b) return;
      const g = G[cur], d = b.dataset;
      if (d.g !== void 0) {
        cur = +d.g;
        ask = false;
        return draw();
      }
      if (d.u) {
        if (d.u !== g.unit) {
          const w = g.src || (czNum(g.txt, 6).v !== void 0 ? { v: czNum(g.txt, 6).v, unit: g.unit } : null);
          g.unit = d.u;
          if (w) {
            g.src = w;
            g.txt = trim(w.unit === g.unit ? w.v : g.unit === "ct" ? w.v * 5 : w.v / 5, 6);
          }
          draw();
        }
        return;
      }
      if (d.t) {
        g.type = d.t;
        ask = false;
        el.querySelectorAll("[data-t]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.t === d.t)));
        return live(true);
      }
      const step = (k, by) => {
        if (k === "n") {
          const n = czCount(g.n);
          g.n = String(Math.max(1, (n.v || Math.floor(+g.n) || 1) + by));
        } else {
          const v = +g.sg || CZ_SG.def;
          g.sg = Math.min(CZ_SG.max, Math.max(CZ_SG.min, Math.round((v + by * CZ_SG.step) * 100) / 100)).toFixed(2);
        }
        $c(k).value = g[k];
        ask = false;
        live();
      };
      switch (d.a) {
        case "n-":
          return step("n", -1);
        case "n+":
          return step("n", 1);
        case "s-":
          return step("sg", -1);
        case "s+":
          return step("sg", 1);
        case "diff":
          g.unit = "g";
          g.txt = trim(O.diffG, 6);
          g.src = { v: +g.txt, unit: "g" };
          return draw();
        case "addg": {
          if (G.length === 1 && !G[0].grp) G[0].grp = NAMES[0];
          const used = G.map((x) => x.grp);
          G.push(mk({ grp: NAMES.find((n) => !used.includes(n)) || "Group " + (G.length + 1), type: g.type, sg: g.sg }));
          cur = G.length - 1;
          ask = false;
          draw();
          return $c("wt").focus();
        }
        case "delg":
          if (g.old) {
            say("This stone is in the order. Remove it in Stone Details.");
            return;
          }
          G.splice(cur, 1);
          cur = Math.max(0, cur - 1);
          return draw();
        case "copy":
          return copy();
        case "close":
          return close();
        case "reset":
          G = JSON.parse(start);
          cur = Math.min(cur, G.length - 1);
          ask = false;
          adv = false;
          return draw();
        case "noask":
          ask = false;
          return foot();
        case "ask": {
          const st2 = state();
          if (replaced(st2).length) {
            ask = true;
            return foot(st2);
          }
          return apply();
        }
        case "apply":
          return apply();
      }
    }
    function input(e) {
      const k = e.target.dataset.c, g = G[cur];
      if (!k) return;
      ask = false;
      if (k === "wt") {
        g.txt = e.target.value.trim();
        g.src = null;
      } else if (k === "mixed") g.mixed = e.target.checked;
      else if (k === "rate") {
        if (e.target.value.trim() === "" && !g.mixed) delete g.man[g.type];
        else g.man[g.type] = e.target.value;
      } else g[k] = e.target.value;
      if (k === "grp") {
        const b = el.querySelector('[data-g="' + cur + '"] b');
        if (b) b.textContent = g.grp || "Group " + (cur + 1);
      }
      live();
    }
    function open(opt) {
      if (el) close();
      O = opt || {};
      ask = false;
      adv = false;
      back = document.activeElement;
      G = (O.groups && O.groups.length ? O.groups : [{}]).map(mk);
      cur = Math.min(Math.max(0, O.focus || 0), G.length - 1);
      start = JSON.stringify(G);
      el = document.createElement("div");
      el.className = "czBg";
      el.innerHTML = `<div class="czBox" role="dialog" aria-modal="true" aria-label="CZ to diamond weight"><div class="czHd"><i>${GEM}</i><div><h2>CZ to Diamond Weight</h2>${O.sub ? `<small>${X(O.sub)}</small>` : ""}</div><button type="button" class="czX" data-a="close" aria-label="Close">✕</button></div><div class="czB"></div><div class="czFt"></div></div>`;
      el.addEventListener("click", click);
      el.addEventListener("input", input);
      el.addEventListener("toggle", (e) => {
        if (e.target.classList.contains("czAdv")) adv = e.target.open;
      }, true);
      document.addEventListener("keydown", key, true);
      document.body.appendChild(el);
      draw();
      if (!G[cur].txt && !("ontouchstart" in window)) $c("wt").focus();
      else el.querySelector(".czX").focus({ preventScroll: true });
    }
    function rates(box, card) {
      const c = czCard(card), D = { natural: c.natural.map((r) => __spreadValues({}, r)), lab: c.lab.map((r) => __spreadValues({}, r)) };
      const pr = () => {
        box.innerHTML = [["natural", "Natural Diamond"], ["lab", "Lab-Grown Diamond"]].map(([k, l]) => `<div class="czRc"><h4>${l}</h4>${D[k].length ? '<div class="czRr hd"><span>One stone up to (ct)</span><span>₹ per carat</span><span></span></div>' : '<p class="czH">No rates yet.</p>'}${D[k].map((r, i) => `<div class="czRr"><input inputmode="decimal" data-k="${k}" data-i="${i}" data-f="upto" value="${X(r.upto)}" placeholder="any bigger" aria-label="${l}: up to carat"><input inputmode="decimal" data-k="${k}" data-i="${i}" data-f="rate" value="${X(r.rate)}" aria-label="${l}: rupees per carat"><button type="button" data-d="${k}:${i}" aria-label="Remove">✕</button></div>`).join("")}<button type="button" class="czLink" data-n="${k}">+ Add size</button></div>`).join("") + '<p class="czH">The converter picks the row by the average weight of one stone in the group. Leave “up to” blank for all bigger stones.</p>';
      };
      box.oninput = (e) => {
        const d = e.target.dataset;
        if (d.f) D[d.k][+d.i][d.f] = e.target.value;
      };
      box.onclick = (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.n) D[b.dataset.n].push({ upto: "", rate: "" });
        else if (b.dataset.d) {
          const [k, i] = b.dataset.d.split(":");
          D[k].splice(+i, 1);
        } else return;
        pr();
      };
      pr();
      return { get() {
        for (const [k, l] of [["natural", "Natural"], ["lab", "Lab-grown"]]) {
          const seen = {};
          for (const r of D[k]) {
            const u = String(r.upto).trim(), a = czNum(u, 4), b = czNum(String(r.rate).replace(/,/g, ""), 2);
            if (a.err || a.v === 0) throw new Error(l + ": check “up to” carat");
            if (b.err || !(b.v > 0)) throw new Error(l + ": enter the rate per carat");
            if (seen[u === "" ? "x" : +u]) throw new Error(l + ": two rows for the same size");
            seen[u === "" ? "x" : +u] = 1;
            r.rate = String(r.rate).replace(/,/g, "");
          }
        }
        return czCard(D);
      } };
    }
    return { open, close: () => close(false), isOpen: () => !!el, rates, inr, typeName, names: NAMES };
  }();
  const st = document.createElement("style");
  st.textContent = "/* CZ → Diamond converter (shared by Orders and Price Check) */\n.czBg{--czw:#702438;--czd:#491525;--czr:#C99583;--czs:#F2E4DB;--czi:#FAF7F3;--czt:#2a1b20;--czm:#7a666c;--czl:#e6d8d2;position:fixed;inset:0;z-index:9500;background:rgba(42,20,30,.5);display:flex;align-items:center;justify-content:center;padding:16px;color:var(--czt);text-align:left;color-scheme:light}\n.czBg *{box-sizing:border-box}.czBg [hidden]{display:none!important}\n.czBox{background:var(--czi);width:min(100%,820px);max-height:min(94vh,820px);border-radius:20px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 70px rgba(40,10,20,.35);font-size:14px;line-height:1.4}\n.czHd{display:flex;align-items:center;gap:10px;padding:14px 18px 10px;flex:none}.czHd>i{width:30px;height:30px;color:var(--czw);flex:none}.czHd svg{width:100%;height:100%;display:block}.czHd>div{flex:1;min-width:0}\n.czHd h2{margin:0;font-size:18px;font-weight:700;letter-spacing:-.2px;color:var(--czt)}.czHd small{color:var(--czm);font-size:12.5px}\n.czX{border:0;background:var(--czs);color:var(--czw);width:44px;height:44px;border-radius:12px;font-size:16px;flex:none}\n.czB{overflow:auto;padding:0 18px 12px;flex:1;min-height:0}\n.czGs{display:flex;gap:8px;overflow-x:auto;padding:2px 0 12px;scrollbar-width:none}.czGs::-webkit-scrollbar{display:none}\n.czG{border:1px solid var(--czl);background:#fff;border-radius:12px;padding:6px 12px;min-height:46px;text-align:left;white-space:nowrap;color:var(--czt);flex:none}.czG b{display:block;font-size:13px}.czG small{color:var(--czm);font-size:12px}\n.czG.on{border-color:var(--czw);box-shadow:inset 0 0 0 1px var(--czw)}.czG.add{border-style:dashed;color:var(--czw);font-weight:700;font-size:13px}\n.czCols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;align-items:start}\n.czF{margin-bottom:12px}.czF>label{display:block;font-size:12.5px;font-weight:700;color:#5d4a50;margin-bottom:5px}\n.czBg input:not([type=checkbox]){border:1px solid var(--czl);border-radius:12px;background:#fff;color:var(--czt);min-height:46px;padding:8px 12px;font:inherit;font-size:16px;width:100%;min-width:0;outline-color:var(--czw)}\n.czBg input[aria-invalid=true]{border-color:#b3261e}.czBg input.big{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}\n.czBg button{font-family:inherit;cursor:pointer}.czBg button:focus-visible,.czBg summary:focus-visible{outline:2px solid var(--czw);outline-offset:2px}\n.czG,.czG.add{font-size:13px}.czRow{clear:both;display:flex;gap:8px;align-items:center}\n.czSeg{display:flex;background:var(--czs);border-radius:12px;padding:3px;flex:none}.czSeg.wide button{flex:1}\n.czSeg button{border:0;background:none;border-radius:10px;min-height:42px;padding:6px 13px;font-weight:650;font-size:13.5px;color:#6b5459;white-space:nowrap}.czSeg button[aria-pressed=true]{background:#fff;color:var(--czw);box-shadow:0 1px 4px rgba(73,21,37,.18)}\n.czStep{display:flex;gap:8px}.czStep button{width:52px;min-height:46px;border:1px solid var(--czl);background:#fff;border-radius:12px;font-size:22px;line-height:1;color:var(--czw);flex:none}.czStep input{text-align:center;font-weight:700}\n.czE{color:#b3261e;font-size:12.5px;margin:4px 0 0}.czE:empty{display:none}.czH{color:var(--czm);font-size:12.5px;margin:4px 0 0}.czH:empty{display:none}\n.czLink{border:0;background:none;color:var(--czw);font-weight:700;font-size:13px;padding:8px 4px;min-height:40px;white-space:nowrap}\n.czLink.top{float:right;margin-top:-12px;padding:8px 2px}.czF>label.czChk{display:flex;gap:8px;align-items:center;font-size:13px;color:#5d4a50;min-height:40px;margin-top:4px;font-weight:400}.czChk input{width:20px;height:20px;accent-color:var(--czw);flex:none;margin:0}\n.czAdv{border-top:1px solid var(--czl)}.czAdv summary{cursor:pointer;padding:11px 0;font-weight:700;font-size:13px;color:var(--czw)}\n.czRes{position:relative;background:linear-gradient(135deg,#491525,#702438 58%,#8d3f56);color:#fff;border-radius:18px;padding:16px;overflow:hidden}\n.czGem{position:absolute;right:14px;top:14px;width:42px;height:42px;color:var(--czr);opacity:.85}.czGem svg{width:100%;height:100%;display:block}\n.czTag{display:inline-block;border:1px solid var(--czr);color:#f3d9cd;border-radius:99px;padding:2px 9px;font-size:11px;font-weight:700;letter-spacing:.8px}\n.czRes>small{display:block;margin-top:8px;color:#f0dcd5;font-size:13px}.czBig{display:flex;align-items:baseline;gap:7px;margin:0 0 10px;font-variant-numeric:tabular-nums}.czBig b{font-size:44px;line-height:1.1;font-weight:750;letter-spacing:-1px;color:#fff}.czBig span{font-size:18px;color:#f0dcd5}\n.czRes dl{display:grid;grid-template-columns:1fr 1fr 1.35fr;gap:9px 12px;margin:0;padding-top:11px;border-top:1px solid rgba(201,149,131,.45)}.czRes dt{font-size:11.5px;color:#ecc9bb;margin:0}.czRes dd{margin:0;font-size:14px;font-weight:650;color:#fff;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}\n.czPr,.czSum{background:#fff;border:1px solid var(--czl);border-radius:14px;padding:9px 13px;margin-top:10px}.czPr>div,.czSum>div{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:4px 0;font-variant-numeric:tabular-nums}.czPr>div>span:first-child,.czPr label,.czSum>div>span:first-child{color:var(--czm);font-size:13px}\n.czRt{display:flex;align-items:center;gap:6px;width:150px}.czRt input{text-align:right;font-weight:700}.czPr .tot{border-top:1px solid var(--czl);margin-top:6px;padding-top:9px}.czPr .tot b{font-size:18px;color:var(--czw)}\n.czInfo{font-size:12.5px;color:var(--czm);margin:10px 2px 0}\n.czFt{flex:none;padding:10px 18px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--czl);background:#fff}.czBt{display:flex;gap:8px}\n.czBtn{border:1px solid var(--czl);background:#fff;color:var(--czw);border-radius:12px;min-height:46px;padding:8px 14px;font-weight:700;font-size:14px;flex:1 1 auto}.czBtn.pri{background:var(--czw);border-color:var(--czw);color:#fff;flex-grow:2}.czBtn:disabled{opacity:.42;cursor:default}\n.czW{margin:0 0 8px;font-size:13px;color:#7a5512}.czAsk{margin-bottom:10px}.czAsk p{margin:4px 0 0;font-size:13.5px}\n.czRc{margin-bottom:14px}.czRl #czRb,.czRb{margin-bottom:14px}.czRc h4{margin:0 0 6px;font-size:14px}.czRr{display:grid;grid-template-columns:1fr 1fr 44px;gap:8px;margin-bottom:8px;align-items:center}.czRr.hd{font-size:12.5px;color:#7a666c;margin-bottom:4px}.czRr input{border:1px solid #e6d8d2;border-radius:11px;min-height:44px;padding:8px 11px;font:inherit;font-size:16px;min-width:0;width:100%;background:#fff;color:#2a1b20}.czRr button{border:0;background:#f8ebe8;color:#b3261e;border-radius:11px;min-height:44px}\n.czRc .czLink,.czRl .czLink{color:#702438}\n@media(max-width:679px){.czBg{align-items:flex-end;padding:0}.czBox{width:100%;max-height:95vh;max-height:95dvh;border-radius:20px 20px 0 0}.czHd{padding:12px 16px 8px}.czB{padding:0 16px 10px}.czCols{grid-template-columns:minmax(0,1fr);gap:4px}.czFt{padding-left:16px;padding-right:16px}.czBt{flex-wrap:wrap}.czBtn.pri{flex-basis:100%}.czBtn:not(.pri){min-height:44px;padding:6px 8px}.czF{margin-bottom:9px}.czAsk+.czBt .czBtn.pri{flex-basis:auto}.czRes{padding:13px 14px}.czBig b{font-size:38px}.czBig{margin-bottom:8px}}";
  document.head.appendChild(st);
  return { CZ_SG, CZ_TYPES, CZ_NOTE, czNum, czCount, czSg, czCalc, czFmt, czShown, czCard, czRate, czKey, czRecord, czStone, CZU };
}();
