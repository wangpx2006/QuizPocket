// Keep the original selects as form models. The trigger and modal list are the
// only visible controls, including inside a modal dialog.
const triggers = new WeakMap();
let observer, activePicker, nextId = 0;

function element(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  if (tag === "button") el.type = "button";
  return el;
}

export function modal(cls, title) {
  const dialog = element("dialog", cls);
  dialog.setAttribute("aria-label", title);
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  const leave = () => dialog.close();
  window.addEventListener("hashchange", leave);
  dialog.addEventListener("close", () => {
    window.removeEventListener("hashchange", leave);
    dialog.remove();
  }, {once:true});
  document.body.append(dialog);
  return dialog;
}

function nameOf(select) {
  const label = select.closest("label");
  const text = label && Array.from(label.childNodes)
    .filter(n => n.nodeType === Node.TEXT_NODE || n.nodeName === "SPAN")
    .map(n => n.textContent).join("").trim();
  return select.getAttribute("aria-label") || text || "请选择";
}

export function place(dialog, trigger) {
  if (matchMedia("(max-width:760px)").matches) return;
  const r = trigger.getBoundingClientRect();
  const w = document.documentElement.clientWidth;
  const h = document.documentElement.clientHeight;
  const below = h - r.bottom, above = r.top;
  const down = below >= Math.min(360, dialog.offsetHeight+20) || below >= above;
  const width = Math.min(w-24, Math.max(218, r.width));
  dialog.style.width = width+"px";
  dialog.style.left = Math.min(w-width-12, Math.max(12,r.left))+"px";
  dialog.style.maxHeight = Math.max(108, Math.max(down ? below : above,128)-20)+"px";
  if (down) dialog.style.top = r.bottom+6+"px";
  else dialog.style.bottom = h-r.top+6+"px";
}

function openPicker(select, trigger) {
  if (activePicker || select.disabled) return;
  const title = nameOf(select);
  const dialog = modal("nx-picker", title);
  activePicker = {dialog, select};
  dialog.id = "nx-picker-"+(++nextId);
  const head = element("div","nx-picker-head");
  const cancel = element("button",null,"取消");
  cancel.onclick = () => dialog.close();
  head.append(element("strong",null,title), cancel);
  const list = element("div","nx-options");
  list.setAttribute("role","listbox");
  list.setAttribute("aria-label",title);
  dialog.append(head,list);
  const enabled = [];
  for (const option of select.options) {
    if (option.hidden) continue;
    const item = element("button","nx-option",option.label || "未命名");
    item.setAttribute("role","option");
    item.setAttribute("aria-selected", String(option.selected));
    item.disabled = option.matches(":disabled");
    item.tabIndex = -1;
    if (!item.disabled) enabled.push(item);
    item.onclick = () => {
      dialog.close();
      if (!select.isConnected || select.disabled || option.selected || option.index < 0) return;
      select.selectedIndex = option.index;
      sync(select);
      select.dispatchEvent(new Event("input", {bubbles:true}));
      select.dispatchEvent(new Event("change", {bubbles:true}));
    };
    list.append(item);
  }
  function focus(item) {
    if (!item) return;
    for (const b of enabled) b.tabIndex = b === item ? 0 : -1;
    item.focus({preventScroll:true});
    item.scrollIntoView({block:"nearest"});
  }
  list.onkeydown = event => {
    const i = enabled.indexOf(event.target);
    const next = {ArrowUp:i-1, ArrowDown:i+1, Home:0, End:enabled.length-1}[event.key];
    if (typeof next !== "number") return;
    event.preventDefault();
    focus(enabled[Math.min(enabled.length-1, Math.max(0,next))]);
  };
  trigger.setAttribute("aria-expanded","true");
  trigger.setAttribute("aria-controls",dialog.id);
  const dismiss = () => dialog.close();
  window.addEventListener("resize", dismiss);
  dialog.addEventListener("close", () => {
    window.removeEventListener("resize",dismiss);
    trigger.setAttribute("aria-expanded","false");
    trigger.removeAttribute("aria-controls");
    activePicker = null;
  }, {once:true});
  dialog.showModal();
  place(dialog,trigger);
  focus(enabled.find(b=>b.getAttribute("aria-selected")==="true") || enabled[0]);
}

function sync(select) {
  let trigger = triggers.get(select);
  if (!trigger) {
    trigger = element("button","nx-select");
    trigger.append(element("span"));
    trigger.setAttribute("aria-haspopup","dialog");
    trigger.setAttribute("aria-expanded","false");
    trigger.onclick = () => openPicker(select,trigger);
    trigger.onkeydown = event => {
      if (!["ArrowDown","ArrowUp"].includes(event.key)) return;
      event.preventDefault();
      openPicker(select,trigger);
    };
    triggers.set(select,trigger);
    select.addEventListener("change",()=>sync(select));
    select.hidden = true;
  }
  // A select can be reparented on redraw.
  if (select.previousSibling !== trigger) select.before(trigger);
  const value = select.selectedOptions[0]?.label || "请选择";
  const name = nameOf(select);
  if (trigger.firstChild.textContent !== value) trigger.firstChild.textContent = value;
  if (trigger.getAttribute("aria-label") !== name) trigger.setAttribute("aria-label",name);
  if (trigger.getAttribute("aria-description") !== value) trigger.setAttribute("aria-description",value);
  const disabled = select.disabled || !select.options.length;
  if (trigger.disabled !== disabled) trigger.disabled = disabled;
}

export function installControls() {
  if (observer) return;
  function refresh() {
    if (activePicker && (!activePicker.select.isConnected || activePicker.select.disabled)) activePicker.dialog.close();
    // Page renders also change values programmatically.
    for (const select of document.querySelectorAll("select")) sync(select);
  }
  observer = new MutationObserver(refresh);
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributeFilter:["disabled","selected","label","aria-label"]});
  refresh();
}

function messageDialog(message, confirmText) {
  const title = confirmText ? "确认操作" : "提示";
  const dialog = modal("nx-message",title);
  const body = element("p",null,String(message));
  body.id = "nx-message-"+(++nextId);
  dialog.setAttribute("aria-describedby",body.id);
  const actions = element("div","nx-message-actions");
  if (confirmText) {
    const cancel = element("button","wb-action","取消");
    cancel.onclick = () => dialog.close();
    actions.append(cancel);
  }
  const accept = element("button","wb-primary",confirmText || "知道了");
  accept.onclick = () => dialog.close("ok");
  actions.append(accept);
  dialog.append(element("h2",null,title),body,actions);
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener("close",()=>resolve(dialog.returnValue==="ok"),{once:true}));
}

export const ask = (message,confirmText="确认") => messageDialog(message,confirmText);
export const notice = message => messageDialog(message);

let currentToast, timer;
export function toast(message) {
  clearTimeout(timer);
  currentToast?.remove();
  const host = document.querySelector("dialog[open]:last-of-type") || document.body;
  currentToast = element("div","nx-toast",String(message));
  currentToast.setAttribute("role","status");
  host.append(currentToast);
  timer = setTimeout(()=>currentToast.remove(),2600);
}
