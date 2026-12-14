// ตัวเลือก (dropdown) และรายการแนะนำ ที่วาดเองด้วย HTML เพื่อให้ใช้ฟอนต์เดียวกับทั้งระบบ
(function () {
  const open = new Set();
  const closeAll = except => open.forEach(c => { if (c !== except) c(); });
  document.addEventListener("click", e => { if (!e.target.closest(".dd")) closeAll(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeAll(); });

  function mk(tag, cls, text) { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; }

  function enhanceSelect(sel) {
    if (sel.dataset.dd) return;
    sel.dataset.dd = "1";
    const wrap = mk("span", "dd"), btn = mk("button", "dd-btn"), pop = mk("div", "dd-pop");
    btn.type = "button"; btn.setAttribute("aria-haspopup", "listbox");
    pop.setAttribute("role", "listbox"); pop.hidden = true;
    sel.style.display = "none";
    sel.parentNode.insertBefore(wrap, sel);
    wrap.append(sel, btn, pop);
    let hi = -1;
    const label = () => {
      const o = sel.options[sel.selectedIndex];
      btn.textContent = o ? o.textContent : "";
      btn.classList.toggle("placeholder", !!o && o.value === "");
      btn.disabled = sel.disabled;
    };
    const build = () => {
      pop.replaceChildren(...[...sel.options].map((o, i) => {
        const it = mk("div", "dd-opt" + (i === sel.selectedIndex ? " on" : ""), o.textContent);
        it.setAttribute("role", "option"); it.dataset.i = i;
        it.onclick = e => { e.stopPropagation(); e.preventDefault(); choose(i); };
        return it;
      }));
    };
    const choose = i => {
      sel.selectedIndex = i; label(); close();
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const mark = i => {
      const items = [...pop.children]; if (!items.length) return;
      hi = (i + items.length) % items.length;
      items.forEach((x, k) => x.classList.toggle("hi", k === hi));
      items[hi].scrollIntoView({ block: "nearest" });
    };
    const close = () => { pop.hidden = true; open.delete(close); btn.setAttribute("aria-expanded", "false"); };
    const show = () => {
      closeAll(close); build(); pop.hidden = false; open.add(close); btn.setAttribute("aria-expanded", "true");
      wrap.classList.toggle("up", wrap.getBoundingClientRect().bottom + 280 > innerHeight && wrap.getBoundingClientRect().top > 280);
      mark(sel.selectedIndex); 
    };
    btn.onclick = e => { e.preventDefault(); e.stopPropagation(); pop.hidden ? show() : close(); };
    btn.onkeydown = e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (pop.hidden) show(); else mark(hi + (e.key === "ArrowDown" ? 1 : -1)); }
      else if ((e.key === "Enter" || e.key === " ") && !pop.hidden) { e.preventDefault(); if (hi >= 0) choose(hi); }
    };
    // อัปเดตข้อความเมื่อโค้ดเปลี่ยนค่า select (เช่น ล้างฟอร์มหลังส่งเรื่อง)
    const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
    Object.defineProperty(sel, "value", { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); label(); }, configurable: true });
    new MutationObserver(label).observe(sel, { childList: true, subtree: true, attributes: true });
    label();
  }

  function enhanceList(inp) {
    if (inp.dataset.dd) return;
    const dl = document.getElementById(inp.getAttribute("list"));
    if (!dl) return;
    inp.dataset.dd = "1";
    inp.removeAttribute("list");           // ปิดรายการของเบราว์เซอร์
    inp.setAttribute("autocomplete", "off");
    const wrap = mk("span", "dd"), pop = mk("div", "dd-pop");
    pop.hidden = true;
    inp.parentNode.insertBefore(wrap, inp);
    wrap.append(inp, pop);
    let hi = -1;
    const close = () => { pop.hidden = true; open.delete(close); };
    const render = () => {
      const q = inp.value.trim().toLowerCase();
      const opts = [...dl.options].map(o => o.value).filter(v => !q || v.toLowerCase().includes(q)).slice(0, 12);
      if (!opts.length) return close();
      pop.replaceChildren(...opts.map(v => {
        const it = mk("div", "dd-opt", v); it.setAttribute("role", "option");
        it.onmousedown = e => { e.preventDefault(); inp.value = v; inp.dispatchEvent(new Event("input", { bubbles: true })); close(); };
        return it;
      }));
      hi = -1; closeAll(close); pop.hidden = false; open.add(close);
    };
    inp.addEventListener("focus", render);
    inp.addEventListener("input", render);
    inp.addEventListener("blur", () => setTimeout(close, 120));
    inp.addEventListener("keydown", e => {
      const items = [...pop.children];
      if (pop.hidden || !items.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); hi = (hi + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items.forEach((x, k) => x.classList.toggle("hi", k === hi)); items[hi].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); items[hi].onmousedown(e); }
    });
  }

  function enhanceFile(inp) {
    if (inp.dataset.dd) return;
    inp.dataset.dd = "1";
    const wrap = mk("span", "ff"), btn = mk("button", "ghost ff-btn", "เลือกไฟล์"), name = mk("span", "ff-name", "ยังไม่ได้เลือกไฟล์");
    btn.type = "button";
    inp.style.display = "none";
    inp.parentNode.insertBefore(wrap, inp);
    wrap.append(inp, btn, name);
    const label = () => { name.textContent = inp.files && inp.files[0] ? inp.files[0].name : "ยังไม่ได้เลือกไฟล์"; };
    btn.onclick = e => { e.preventDefault(); e.stopPropagation(); inp.click(); };
    inp.addEventListener("change", label);
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    Object.defineProperty(inp, "value", { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); label(); }, configurable: true });
  }

  function scan(root) {
    root.querySelectorAll("input[type=file]:not([data-dd])").forEach(enhanceFile);
    root.querySelectorAll("select:not([data-dd])").forEach(enhanceSelect);
    root.querySelectorAll("input[list]:not([data-dd])").forEach(enhanceList);
  }
  new MutationObserver(() => scan(document)).observe(document.documentElement, { childList: true, subtree: true });
  scan(document);
})();
