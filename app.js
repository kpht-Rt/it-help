const db = LIVE ? liveDb() : demoDb();
const STATUS = { new: "รอเจ้าหน้าที่รับเรื่อง", in_progress: "อยู่ระหว่างดำเนินการแก้ไข", resolved: "แก้ไขแล้ว รอยืนยันการปิดเรื่อง", closed: "ดำเนินการเสร็จสิ้น" };
const CHANNEL = { web: "หน้าเว็บ", phone: "โทรศัพท์", line: "ไลน์", walkin: "มาแจ้งด้วยตนเอง" };
const CATS = [...Object.keys(CATEGORIES), "อื่น ๆ"];
let user = null, view = "report";

// สร้าง element โดยใส่ข้อความแบบ textContent เสมอ (กันการแทรกสคริปต์)
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else el[k] = v;
  }
  el.append(...kids.flat().filter(x => x !== null && x !== false && x !== undefined));
  return el;
}
const field = (label, input) => h("label", {}, label, input);
const select = (options, value) => {
  const s = h("select", {}, Object.entries(options).map(([v, t]) => h("option", { value: v }, t)));
  if (value) s.value = value;
  return s;
};
const priClass = p => ({ "เร่งด่วน": "pri-urgent", "สูง": "pri-high", "ปกติ": "pri-normal" })[p] || "";
const asOptions = list => Object.fromEntries(list.map(x => [x, x]));
const fmt = d => d ? new Date(d).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : "-";
const $main = document.getElementById("main");
const seenKey = () => "seen-" + user.id;
const getSeen = () => { try { return JSON.parse(localStorage.getItem(seenKey())) || []; } catch { return []; } };
const setSeen = ids => { try { localStorage.setItem(seenKey(), JSON.stringify(ids)); } catch {} };
const isDone = t => !t.self_solved && (t.status === "resolved" || t.status === "closed");
async function shrink(file) {
  if (!file.type.startsWith("image/")) throw new Error("แนบได้เฉพาะไฟล์รูปภาพ");
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error("อ่านรูปนี้ไม่ได้ ลองใช้รูปแบบ JPG หรือ PNG"); }
  const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error("ย่อรูปไม่สำเร็จ")), "image/jpeg", 0.8));
}
const run = fn => async (...a) => { try { await fn(...a); } catch (e) { alert("เกิดข้อผิดพลาด: " + e.message); } };

const VIEWS = {
  report: ["แจ้งปัญหา", ["reporter", "staff", "head"], reportView],
  mine: ["ติดตามเรื่องของฉัน", ["reporter"], () => ticketsView(false)],
  queue: ["เรื่องที่แจ้งเข้ามา", ["staff", "head"], () => ticketsView(true)],
  kb: ["วิธีแก้ปัญหาเบื้องต้น", ["reporter", "staff", "head"], kbView],
  assets: ["รายการอุปกรณ์", ["staff"], assetsView],
  stats: ["สรุปประจำเดือน", ["staff", "head"], statsView],
  password: ["เปลี่ยนรหัสผ่าน", ["reporter", "staff", "head"], passwordView]
};

async function render() {
  user = await db.me();
  const box = document.getElementById("userbox"), nav = document.getElementById("nav");
  box.replaceChildren(); nav.replaceChildren();
  if (!user) return loginView();
  if (!LIVE) {
    const s = select({ reporter: "ผู้แจ้งปัญหา", staff: "เจ้าหน้าที่ไอที", head: "หัวหน้างาน" }, user.role);
    s.onchange = run(async () => { db.setDemoRole(s.value); view = "report"; await render(); });
    box.append("โหมดทดลอง · ดูในฐานะ ", s);
  } else {
    box.append(user.full_name + " ", h("button", { class: "ghost", onclick: run(async () => { view = "password"; await render(); }) }, "เปลี่ยนรหัสผ่าน"), " ", h("button", { class: "ghost", onclick: run(async () => { await db.signOut(); await render(); }) }, "ออกจากระบบ"));
  }
  if (!VIEWS[view][1].includes(user.role)) view = "report";
  let news = 0;
  if (user.role === "reporter") {
    const seen = getSeen();
    news = (await db.list("tickets")).filter(t => (!LIVE || t.reporter_id === user.id) && isDone(t) && !seen.includes(t.id)).length;
  }
  for (const [key, [label, roles]] of Object.entries(VIEWS))
    if (key !== "password" && roles.includes(user.role))
      nav.append(h("button", { class: key === view ? "" : "ghost", onclick: run(async () => { view = key; editingAsset = null; await render(); }) },
        key === "mine" && news ? `${label} (${news} เรื่องมีความคืบหน้า)` : label));
  $main.replaceChildren();
  await VIEWS[view][2]();
}

function loginView() {
  const email = h("input", { type: "email", autocomplete: "username" });
  const pass = h("input", { type: "password", autocomplete: "current-password" });
  $main.replaceChildren(h("form", { class: "card", onsubmit: e => { e.preventDefault(); run(async () => { await db.signIn(email.value, pass.value); await render(); })(); } },
    h("h2", {}, "เข้าสู่ระบบ"), field("อีเมล", email), field("รหัสผ่าน (ของระบบแจ้งปัญหานี้)", pass), h("button", {}, "เข้าสู่ระบบ")));
}

// เลือกวันและเวลาที่เริ่มเป็น (เวลาทุก 30 นาที ครบ 24 ชั่วโมง)
function startedWhen() {
  const days = ["วันนี้", "เมื่อวาน", "2 วันก่อน", "3 วันก่อน", "4-7 วันก่อน", "นานกว่า 1 สัปดาห์"];
  const times = [];
  for (let m = 0; m < 1440; m += 30) times.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")} น.`);
  const day = select({ "": "เลือกวัน", ...asOptions(days) }), time = select({ "": "เลือกเวลา", ...asOptions(times) });
  return {
    box: h("div", { class: "pair" }, day, time),
    get value() { return [day.value, time.value && (day.value ? "" : "เวลา ") + time.value].filter(Boolean).join(" "); },
    set value(v) { day.value = ""; time.value = ""; }
  };
}

async function reportView() {
  const kb = await db.list("kb_articles");
  const assets = await db.list("assets");
  const f = {
    device: h("input", { placeholder: "เช่น เครื่องพิมพ์ห้องธุรการ, Wi-Fi, Zoom" }),
    location: select({ "": "เลือกสถานที่", ...asOptions(["ห้องสำนักงาน","ห้องทรัพย์สินทางปัญญา","ห้องประชุมใหญ่","ห้อง inwall 2","ห้องประชุม inwall 3","ห้องประชุม inwall 4","ห้องประชุม inwall 5","ห้อง Food Maker Space"]) }),
    started_when: startedWhen(),
    description: h("textarea", { placeholder: "เช่น สั่งพิมพ์แล้วไม่ออก มีไฟสีแดงกะพริบ ลองปิดเปิดเครื่องแล้ว" })
  };
  const list = h("datalist", { id: "assetlist" }, assets.map(a => h("option", { value: a.name })));
  f.device.setAttribute("list", "assetlist");
  const staff = user.role === "staff";
  const channel = select(CHANNEL, "web"), onBehalf = h("input", { placeholder: "ชื่อผู้แจ้ง" });
  const out = h("div");
  const photo = h("input", { type: "file", accept: "image/*" });

  const check = () => {
    const t = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()]));
    if (!t.device || !t.description) return alert("กรุณาระบุอุปกรณ์หรือระบบที่มีปัญหา และลักษณะของปัญหา");
    const r = triage(t), arts = suggestArticles(t, kb);
    let sent = false;
    const send = selfSolved => run(async () => {
      if (sent) return;
      sent = true;
      const row = { ...t, summary: r.summary, suggested_category: r.category, suggested_priority: r.priority, missing_info: r.missing, self_solved: selfSolved };
      if (staff) Object.assign(row, { channel: channel.value, reporter_name: onBehalf.value.trim() || user.full_name });
      if (staff && selfSolved) row.status = "resolved";
      try {
        if (photo.files[0]) row.image_path = await db.uploadImage(await shrink(photo.files[0]));
        await db.insert("tickets", row);
      } catch (e) { sent = false; throw e; }
      Object.values(f).forEach(el => el.value = ""); onBehalf.value = ""; photo.value = "";
      out.replaceChildren(h("div", { class: "card" }, selfSolved ? "ระบบบันทึกข้อมูลเรียบร้อยแล้ว ขอบคุณที่แจ้งผลการแก้ไขปัญหา" : "ส่งเรื่องเรียบร้อยแล้ว เจ้าหน้าที่จะตรวจสอบและดำเนินการต่อไป"));
    });
    out.replaceChildren(h("div", { class: "card" },
      h("h2", {}, "ตรวจสอบข้อมูลก่อนส่ง"),
      h("div", {}, r.summary),
      h("span", { class: "tag" }, "ประเภทปัญหา: " + r.category),
      h("span", { class: "tag " + priClass(r.priority) }, "ความเร่งด่วน: " + r.priority),
      r.missing && h("div", { class: "warn" }, "หากระบุข้อมูลเพิ่มเติมจะช่วยให้แก้ไขได้รวดเร็วขึ้น: " + r.missing + " (กรอกเพิ่มเติมแล้วกดปุ่ม ดูวิธีแก้ อีกครั้ง)"),
      h("h3", {}, "แนวทางแก้ไขเบื้องต้นที่ท่านสามารถลองทำได้ด้วยตนเอง"),
      arts.length ? arts.map(a => h("div", { class: "card" }, h("h3", {}, a.title), h("div", { class: "pre" }, a.steps)))
                  : h("div", {}, "ยังไม่มีแนวทางแก้ไขสำหรับปัญหานี้ สามารถกดส่งเรื่องให้เจ้าหน้าที่ได้ทันที"),
      h("button", { onclick: send(false) }, "ส่งเรื่องให้เจ้าหน้าที่"),
      arts.length && r.category !== "รหัสผ่าน/สิทธิ์" ? h("button", { class: "ghost", onclick: send(true) }, "แก้ไขได้แล้ว ไม่ต้องให้เจ้าหน้าที่ดำเนินการ") : null));
  };

  $main.append(h("div", { class: "card" },
    h("h2", {}, "แจ้งปัญหาคอมพิวเตอร์และอินเทอร์เน็ต"),
    h("div", {}, "ขั้นตอนการแจ้งปัญหา: 1) กรอกข้อมูล  2) กดปุ่ม ดูวิธีแก้  3) กดส่งเรื่อง (เรื่องจะยังไม่ถูกส่งจนกว่าจะกดปุ่มส่งเรื่อง) ช่องที่มีเครื่องหมาย * จำเป็นต้องกรอก"),
    h("div", { class: "warn" }, "ห้ามระบุรหัสผ่านในแบบฟอร์มนี้ เจ้าหน้าที่จะไม่สอบถามรหัสผ่านของท่าน"),
    staff && h("div", { class: "row" }, field("ช่องทางที่รับแจ้ง", channel), field("ชื่อผู้แจ้ง (กรณีบันทึกแทน)", onBehalf)),
    field("อุปกรณ์หรือระบบที่มีปัญหา *", f.device), list,
    h("div", { class: "row" }, field("สถานที่", f.location), field("เริ่มเกิดปัญหาเมื่อ", f.started_when.box)),
    field("รายละเอียดของปัญหา *", f.description),
    field("แนบรูปภาพ เช่น ภาพหน้าจอที่แสดงข้อความผิดพลาด (ไม่บังคับ)", photo),
    h("div", { class: "muted" }, "ไม่ควรถ่ายภาพให้เห็นรหัสผ่านหรือข้อมูลส่วนบุคคล ระบบจะย่อขนาดรูปภาพให้โดยอัตโนมัติ"),
    h("button", { onclick: check }, "ดูวิธีแก้")), out);
}

async function ticketsView(all) {
  let rows = await db.list("tickets");
  if (!all && LIVE) rows = rows.filter(t => t.reporter_id === user.id);
  const seenBefore = !all ? getSeen() : [];
  if (!all) setSeen(rows.filter(isDone).map(t => t.id));
  const filter = select({ open: "อยู่ระหว่างดำเนินการ", closed: "ดำเนินการเสร็จสิ้น", all: "ทั้งหมด" }, all ? "open" : "all");
  const search = h("input", { type: "search", placeholder: "ค้นหาจากชื่อผู้แจ้ง อุปกรณ์ สถานที่ หรืออาการ" });
  const box = h("div");
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = rows.filter(t => (filter.value === "all" || (filter.value === "closed") === (t.status === "closed"))
      && (!q || [t.reporter_name, t.device, t.location, t.description].join(" ").toLowerCase().includes(q)));
    box.replaceChildren(...(shown.length ? shown.map(card) : [h("div", { class: "card" }, "ยังไม่มีเรื่องในรายการนี้")]));
  };
  const card = t => {
    const el = h("div", { class: "card" },
      h("h3", {}, t.summary),
      h("span", { class: "tag" }, STATUS[t.status]),
      h("span", { class: "tag" }, t.category || t.suggested_category + " (ระบบประเมินเบื้องต้น)"),
      h("span", { class: "tag " + priClass(t.priority || t.suggested_priority) }, t.priority || t.suggested_priority + " (ระบบประเมินเบื้องต้น)"),
      t.self_solved && h("span", { class: "tag" }, "ผู้แจ้งแก้ไขได้เอง"),
      h("div", {}, `ผู้แจ้ง: ${t.reporter_name} · ${CHANNEL[t.channel]} · ${fmt(t.created_at)}`),
      h("div", {}, `สถานที่: ${t.location || "-"} · เริ่มเกิดปัญหาเมื่อ: ${t.started_when || "-"}`),
      h("div", { class: "pre" }, t.description),
      t.missing_info && h("div", { class: "warn" }, "ข้อมูลที่ควรสอบถามเพิ่มเติม: " + t.missing_info),
      t.resolution && h("div", { class: "pre" }, "วิธีการแก้ไข: " + t.resolution));
    if (t.image_path) {
      const img = h("img", { class: "attach", hidden: true, alt: "รูปที่แนบ" });
      el.append(h("button", { class: "ghost", onclick: run(async () => { img.src = await db.imageUrl(t.image_path); img.hidden = false; }) }, "ดูรูปที่แนบ"), img);
    }
    if (!all && isDone(t)) {
      el.append(h("div", { class: "ok" }, (seenBefore.includes(t.id) ? "" : "ใหม่: ") + (t.status === "closed" ? "เจ้าหน้าที่ดำเนินการแก้ไขและปิดเรื่องนี้แล้ว" : "เจ้าหน้าที่ดำเนินการแก้ไขแล้ว รอยืนยันการปิดเรื่อง")),
        h("button", { class: "ghost", onclick: run(async () => {
          if (!confirm("ยืนยันการแจ้งว่าปัญหายังไม่ได้รับการแก้ไข เพื่อให้เจ้าหน้าที่ตรวจสอบอีกครั้ง?")) return;
          await db.reopen(t.id); await render();
        }) }, "ปัญหายังไม่หาย ขอให้ตรวจสอบอีกครั้ง"));
    }
    if (user.role === "staff") {
      const cat = select(asOptions(CATS), t.category || t.suggested_category);
      const pri = select(asOptions(PRIORITIES), t.priority || t.suggested_priority);
      const st = select(STATUS, t.status);
      const res = h("textarea", { value: t.resolution });
      el.append(h("div", { class: "row" }, field("ประเภทปัญหา", cat), field("ระดับความเร่งด่วน", pri), field("สถานะการดำเนินการ", st)),
        field("วิธีการแก้ไข", res),
        h("button", { onclick: run(async () => { await db.update("tickets", t.id, { category: cat.value, priority: pri.value, status: st.value, resolution: res.value }); await render(); }) }, "บันทึก"));
    }
    return el;
  };
  filter.onchange = draw;
  search.oninput = draw;
  $main.append(h("div", { class: "card" }, h("div", { class: "row" }, field("แสดงรายการ", filter), field("ค้นหา", search))), box);
  draw();
}

async function kbView() {
  const rows = await db.list("kb_articles");
  const staff = user.role === "staff";
  const editor = a => {
    const title = h("input", { value: a.title || "" });
    const cat = select(asOptions(CATS), a.category);
    const keys = h("input", { value: a.keywords || "", placeholder: "คำที่ผู้ใช้มักใช้ค้นหา คั่นด้วยเครื่องหมาย , เช่น ปริ้น,printer" });
    const steps = h("textarea", { value: a.steps || "" });
    const save = approved => run(async () => {
      if (!title.value.trim() || !steps.value.trim()) return alert("กรุณากรอกชื่อปัญหาและขั้นตอนการแก้ไข");
      const row = { title: title.value.trim(), category: cat.value, keywords: keys.value, steps: steps.value, approved };
      a.id ? await db.update("kb_articles", a.id, row) : await db.insert("kb_articles", row);
      await render();
    });
    return h("details", { class: "card" },
      h("summary", {}, a.id ? `${a.approved ? "✔ เผยแพร่แล้ว" : "ยังไม่เผยแพร่"} : ${a.title}` : "+ เพิ่มแนวทางแก้ไขใหม่"),
      field("ชื่อปัญหา", title), field("ประเภทปัญหา", cat), field("คำค้นหา", keys), field("ขั้นตอนการแก้ไข", steps),
      h("button", { onclick: save(true) }, "บันทึกและเผยแพร่"),
      h("button", { class: "ghost", onclick: save(false) }, "บันทึกร่าง (ยังไม่เผยแพร่)"),
      a.id && h("button", { class: "ghost", onclick: run(async () => {
        if (!confirm(`ลบแนวทางแก้ไข "${a.title}" ?\n(ลบแล้วไม่สามารถกู้คืนได้)`)) return;
        await db.remove("kb_articles", a.id); await render();
      }) }, "ลบแนวทางแก้ไขนี้"));
  };
  if (staff) $main.append(editor({}), ...rows.map(editor));
  else {
    const ok = rows.filter(a => a.approved);
    $main.append(...(ok.length ? ok.map(a => h("div", { class: "card" }, h("h3", {}, a.title), h("span", { class: "tag" }, a.category), h("div", { class: "pre" }, a.steps)))
                              : [h("div", { class: "card" }, "ยังไม่มีแนวทางแก้ไขปัญหาให้อ่าน")]));
  }
}

let editingAsset = null;
async function assetsView() {
  const rows = await db.list("assets");
  const name = h("input"), kind = select(asOptions(["อุปกรณ์", "โปรแกรม"])), loc = h("input");
  const rowView = a => {
    if (editingAsset !== a.id) {
      return h("tr", {}, h("td", {}, a.name), h("td", {}, a.kind), h("td", {}, a.location || ""),
        h("td", { class: "actions" },
          h("button", { class: "ghost", onclick: () => { editingAsset = a.id; render(); } }, "แก้ไข"),
          h("button", { class: "ghost", onclick: run(async () => {
            if (!confirm(`ลบ "${a.name}" ออกจากรายการ?\n(เรื่องที่แจ้งไปแล้วจะไม่ถูกลบ)`)) return;
            await db.remove("assets", a.id); await render();
          }) }, "ลบ")));
    }
    const n = h("input", { value: a.name }), k = select(asOptions(["อุปกรณ์", "โปรแกรม"]), a.kind), l = h("input", { value: a.location || "" });
    return h("tr", {}, h("td", {}, n), h("td", {}, k), h("td", {}, l),
      h("td", { class: "actions" },
        h("button", { onclick: run(async () => {
          if (!n.value.trim()) return alert("กรุณากรอกชื่อ");
          await db.update("assets", a.id, { name: n.value.trim(), kind: k.value, location: l.value.trim() });
          editingAsset = null; await render();
        }) }, "บันทึก"),
        h("button", { class: "ghost", onclick: () => { editingAsset = null; render(); } }, "ยกเลิก")));
  };
  $main.append(h("div", { class: "card" }, h("div", { class: "row" }, field("ชื่อ", name), field("ประเภท", kind), field("สถานที่", loc)),
    h("button", { onclick: run(async () => { if (!name.value.trim()) return; await db.insert("assets", { name: name.value.trim(), kind: kind.value, location: loc.value.trim() }); await render(); }) }, "เพิ่ม")),
    h("div", { class: "card" }, h("table", {}, h("tr", {}, ["ชื่อ", "ประเภท", "สถานที่", ""].map(x => h("th", {}, x))),
      rows.map(rowView))));
}

async function passwordView() {
  const p1 = h("input", { type: "password", autocomplete: "new-password" }), p2 = h("input", { type: "password", autocomplete: "new-password" });
  $main.append(h("div", { class: "card", style: "max-width:460px;margin:0 auto" },
    h("h3", {}, "เปลี่ยนรหัสผ่าน"),
    h("p", { class: "muted" }, "กรุณาตั้งรหัสผ่านใหม่ที่มีความยาวอย่างน้อย 8 ตัวอักษร และไม่ซ้ำกับรหัสผ่านของระบบอื่น"),
    field("รหัสผ่านใหม่", p1), field("ยืนยันรหัสผ่านใหม่", p2),
    h("button", { onclick: run(async () => {
      if (p1.value.length < 8) return alert("รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร");
      if (p1.value !== p2.value) return alert("รหัสผ่านที่ยืนยันไม่ตรงกับรหัสผ่านใหม่");
      await db.changePassword(p1.value);
      alert("เปลี่ยนรหัสผ่านเรียบร้อยแล้ว การเข้าสู่ระบบครั้งถัดไปให้ใช้รหัสผ่านใหม่");
      view = "report"; await render();
    }) }, "บันทึกรหัสผ่านใหม่"),
    h("button", { class: "ghost", onclick: run(async () => { view = "report"; await render(); }) }, "ยกเลิก")));
}

const svgEl = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  kids.forEach(k => el.append(k));
  return el;
};
const PRI_COLOR = { "เร่งด่วน": "#c0392b", "สูง": "#e08a00", "ปกติ": "#2e8b4f" };
const PALETTE = ["#1c5fad", "#e08a00", "#2e8b4f", "#8e5bb5", "#c0392b", "#5a6775"];
function donut(entries, colorOf) {
  const total = entries.reduce((s, [, n]) => s + n, 0);
  const R = 42, C = 2 * Math.PI * R;
  const svg = svgEl("svg", { viewBox: "0 0 120 120", width: "120", height: "120", role: "img", "aria-label": "กราฟวงกลมแสดงสัดส่วน" });
  svg.append(svgEl("circle", { cx: 60, cy: 60, r: R, fill: "none", stroke: "#e7edf5", "stroke-width": 18 }));
  let off = 0;
  entries.forEach(([k, n], i) => {
    const len = total ? n / total * C : 0;
    svg.append(svgEl("circle", { cx: 60, cy: 60, r: R, fill: "none", stroke: colorOf(k, i), "stroke-width": 18,
      "stroke-dasharray": `${len} ${C - len}`, "stroke-dashoffset": -off, transform: "rotate(-90 60 60)" }));
    off += len;
  });
  const mid = svgEl("text", { x: 60, y: 66, "text-anchor": "middle", "font-size": 20, "font-weight": 700, fill: "#1d2733" });
  mid.textContent = String(total);
  svg.append(mid);
  return svg;
}
function trendChart(counts, prevTotal) {
  const W = 640, H = 150, pad = 24, n = counts.length, max = Math.max(1, ...counts);
  const bw = (W - pad * 2) / n;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "trend", role: "img", "aria-label": "กราฟแสดงจำนวนเรื่องที่แจ้งรายวัน" });
  svg.append(svgEl("line", { x1: pad, y1: H - 22, x2: W - pad, y2: H - 22, stroke: "#c9d3df" }));
  counts.forEach((c, i) => {
    const bh = c / max * (H - 50);
    svg.append(svgEl("rect", { x: pad + i * bw + 1.5, y: H - 22 - bh, width: Math.max(2, bw - 3), height: bh, rx: 2, fill: "#1c5fad" }));
    if (c) { const t = svgEl("text", { x: pad + i * bw + bw / 2, y: H - 26 - bh, "text-anchor": "middle", "font-size": 10, fill: "#1d2733" }); t.textContent = String(c); svg.append(t); }
    if ((i + 1) % 5 === 0 || i === 0) { const t = svgEl("text", { x: pad + i * bw + bw / 2, y: H - 8, "text-anchor": "middle", "font-size": 10, fill: "#5a6775" }); t.textContent = String(i + 1); svg.append(t); }
  });
  return svg;
}
async function statsView() {
  const rows = await db.list("tickets");
  const now = new Date();
  const TH_MONTH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
  const mkey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const keys = new Set([mkey(now)]);
  rows.forEach(t => keys.add(mkey(new Date(t.created_at))));
  for (let i = 1; i <= 5; i++) keys.add(mkey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  const monthOpts = Object.fromEntries([...keys].sort().reverse().map(k => [k, `${TH_MONTH[+k.slice(5) - 1]} ${+k.slice(0, 4) + 543}`]));
  const month = select(monthOpts, mkey(now));
  const out = h("div");
  let current = [];
  const draw = () => {
    current = rows.filter(t => {
      const d = new Date(t.created_at);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` === month.value;
    });
    const confirmed = current.filter(t => t.category);
    const timed = confirmed.filter(t => t.confirmed_at);
    const avg = timed.length ? (timed.reduce((s, t) => s + (new Date(t.confirmed_at) - new Date(t.created_at)), 0) / timed.length / 60000).toFixed(1) + " นาที" : "-";
    const pct = (a, b) => b ? Math.round(a * 100 / b) + "%" : "-";
    const stat = (label, value) => h("div", { class: "card" }, label, h("div", { class: "stat" }, String(value)));
    const group = (title, key) => {
      const m = {};
      current.forEach(t => { const k = key(t); m[k] = (m[k] || 0) + 1; });
      return h("div", { class: "card" }, h("h3", {}, title), Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => h("div", { class: "bar" },
        h("span", {}, k), h("span", { class: "track" }, h("span", { class: "fill", style: `width:${n * 100 / Math.max(...Object.values(m))}%` })), h("b", {}, String(n)))),
        current.length ? null : h("div", {}, "ยังไม่มีข้อมูลในเดือนที่เลือก"));
    };
    const days = new Date(+month.value.slice(0, 4), +month.value.slice(5, 7), 0).getDate();
    const perDay = Array(days).fill(0);
    current.forEach(t => { perDay[new Date(t.created_at).getDate() - 1]++; });
    const prevDate = new Date(+month.value.slice(0, 4), +month.value.slice(5, 7) - 2, 1);
    const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;
    const prevTotal = rows.filter(t => { const d = new Date(t.created_at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` === prevKey; }).length;
    const diff = current.length - prevTotal;
    const trendNote = prevTotal ? `เดือนก่อนหน้ามี ${prevTotal} เรื่อง (${diff === 0 ? "เท่าเดิม" : (diff > 0 ? "เพิ่มขึ้น " : "ลดลง ") + Math.abs(diff) + " เรื่อง"})` : "ยังไม่มีข้อมูลเดือนก่อนหน้าเพื่อเปรียบเทียบ";
    const day = 864e5;
    const waiting = rows.filter(t => t.status === "new" && now - new Date(t.created_at) > 2 * day);
    const slow = rows.filter(t => ["in_progress", "resolved"].includes(t.status) && now - new Date(t.created_at) > 7 * day);
    const urgentOpen = rows.filter(t => t.status !== "closed" && (t.priority || t.suggested_priority) === "เร่งด่วน");
    const alertBox = (label, list, cls) => h("div", { class: "card alert " + (list.length ? cls : "calm") }, label,
      h("div", { class: "stat" }, String(list.length)), h("div", { class: "muted" }, list.length ? "เรื่อง " + list.slice(0, 8).map(t => "#" + t.id).join(" ") : "ไม่มีรายการค้าง"));
    const top = (title, key) => {
      const m = {};
      current.forEach(t => { const k = (key(t) || "").trim(); if (k) m[k] = (m[k] || 0) + 1; });
      const e = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 5);
      return h("div", { class: "card" }, h("h3", {}, title), e.length ? e.map(([k, n]) => h("div", { class: "bar" },
        h("span", {}, k), h("span", { class: "track" }, h("span", { class: "fill", style: `width:${n * 100 / e[0][1]}%` })), h("b", {}, String(n)))) : h("div", {}, "ยังไม่มีข้อมูลในเดือนที่เลือก"));
    };
    const pieCard = (title, key, colorOf) => {
      const m = {};
      current.forEach(t => { const k = key(t); m[k] = (m[k] || 0) + 1; });
      const e = Object.entries(m).sort((a, b) => b[1] - a[1]);
      return h("div", { class: "card" }, h("h3", {}, title), e.length ? h("div", { class: "pie" }, donut(e, colorOf),
        h("div", {}, e.map(([k, n], i) => h("div", { class: "legend" }, h("i", { style: `background:${colorOf(k, i)}` }), `${k}: ${n} เรื่อง (${Math.round(n * 100 / current.length)}%)`))))
        : h("div", {}, "ยังไม่มีข้อมูลในเดือนที่เลือก"));
    };
    out.replaceChildren(
      h("h3", {}, "เรื่องที่ต้องติดตาม (ทุกเดือน ณ ปัจจุบัน)"),
      h("div", { class: "row" },
        alertBox("รอรับเรื่องเกิน 2 วัน", waiting, "bad"),
        alertBox("ยังไม่ปิดเกิน 7 วัน", slow, "warn2"),
        alertBox("เร่งด่วนที่ยังไม่ปิด", urgentOpen, "bad")),
      h("h3", {}, "ภาพรวมของเดือนที่เลือก"),
      h("div", { class: "row stats5" },
        stat("เรื่องที่แจ้งทั้งหมด", current.length),
        stat("ดำเนินการเสร็จสิ้น", current.filter(t => t.status === "closed").length),
        stat("ผู้แจ้งแก้ไขได้เอง", pct(current.filter(t => t.self_solved).length, current.length)),
        stat("ระบบคัดประเภทปัญหาได้ถูกต้อง", pct(confirmed.filter(t => t.category === t.suggested_category).length, confirmed.length)),
        stat("เฉลี่ยรอเจ้าหน้าที่รับเรื่อง", avg)),
      h("div", { class: "card" }, h("h3", {}, "จำนวนเรื่องที่แจ้งรายวัน"), trendChart(perDay, prevTotal), h("div", { class: "muted" }, trendNote)),
      group("ประเภทปัญหาที่พบ", t => t.category || t.suggested_category),
      h("div", { class: "row" },
        pieCard("ระดับความเร่งด่วน", t => t.priority || t.suggested_priority, k => PRI_COLOR[k] || "#5a6775"),
        pieCard("ช่องทางที่รับแจ้ง", t => CHANNEL[t.channel], (k, i) => PALETTE[i % PALETTE.length])),
      h("div", { class: "row" },
        top("อุปกรณ์หรือระบบที่มีปัญหาบ่อย (5 อันดับแรก)", t => t.device),
        top("สถานที่ที่แจ้งปัญหาบ่อย (5 อันดับแรก)", t => t.location)));
  };
  const csv = () => {
    const cols = ["id", "created_at", "reporter_name", "channel", "device", "location", "description", "suggested_category", "category", "priority", "status", "self_solved", "resolution", "confirmed_at", "closed_at"];
    // ใส่ ' นำหน้าค่าที่ Excel อาจตีความเป็นสูตร
    const cell = v => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const text = [cols.join(","), ...current.map(t => cols.map(c => cell(t[c])).join(","))].join("\r\n");
    h("a", { href: URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv" })), download: `helpdesk-${month.value}.csv` }).click();
  };
  month.onchange = draw;
  $main.append(h("div", { class: "card" }, h("h2", {}, "สรุปประจำเดือน"), field("เดือน", month),
    h("button", { onclick: () => window.print() }, "พิมพ์ หรือบันทึกเป็น PDF"), h("button", { class: "ghost", onclick: csv }, "ดาวน์โหลดเป็นไฟล์ตาราง (Excel)")), out);
  draw();
}

run(render)();
