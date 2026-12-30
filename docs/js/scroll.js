// 卷軸待辦清單，行為和原版相同（只改了用詞、直書的捲動、上限和預設項目）。
// 上限、內容、編號和預設項目的規則由 Rust 的 scroll-types 決定。

import { canAddTodo, firstScroll, maxTodos, newTodoId, tidyTodoText } from '../pkg/ink_web.js';

// 存 {todos, base, unsure}，base 是上次和後端一致時的樣子（見 docs/sync.md）。
// 要一起存：分開存時，兩個分頁互相蓋掉會讓新增的待辦看起來像被刪除。
const STORE_KEY = 'moyin-scroll-v2';
const OLD_STORE_KEY = 'zen-ink-scroll-tasks-v1';   // 原版的格式，只讀不寫
const RELEASE_GAP = 130;   // 一次收服好幾件時，每件隔幾毫秒

/**
 * canRelease() 回答現在能不能再讓一件化成墨煙，onRelease(位置) 在它化煙時呼叫。
 */
export function createScroll({canRelease, onRelease}){
  const MAX_TASKS = maxTodos();
  const listEl  = document.getElementById('list');
  const emptyEl = document.getElementById('empty');
  const countEl = document.getElementById('count');
  const doneEl  = document.getElementById('doneCount');
  const formEl  = document.getElementById('addForm');
  const inputEl = document.getElementById('taskInput');
  const toastEl = document.getElementById('toast');

  const newId = list => newTodoId(Date.now(), Math.random()*2**32, Math.max(0, ...list.map(t => t.id)));

  /** 整理讀到的清單，略過壞掉的項目。編號不是整數的（原版的格式）換成新編號。 */
  function clean(list){
    const result = [];
    for (const x of Array.isArray(list) ? list : []){
      const text = typeof x?.text === 'string' ? tidyTodoText(x.text) : undefined;
      if (text) result.push({id: Number.isSafeInteger(x.id) ? x.id : newId(result), text, done: !!x.done});
    }
    return result;
  }
  function load(){
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY));
      if (Array.isArray(saved?.todos))
        return {todos: clean(saved.todos), base: clean(saved.base), unsure: (saved.unsure ?? []).filter(Number.isSafeInteger)};
    } catch(_){}
    try {
      const old = JSON.parse(localStorage.getItem(OLD_STORE_KEY));
      if (Array.isArray(old)) return {todos: clean(old), base: [], unsure: []};
    } catch(_){}
    return JSON.parse(firstScroll());
  }

  let {todos: tasks, base, unsure} = load();
  const getState = () => ({todos: tasks, base, unsure});
  function store(){ try { localStorage.setItem(STORE_KEY, JSON.stringify(getState())); } catch(_){} }
  let onChange = () => {};
  /** 使用者改了待辦：存檔，並通知同步。 */
  function save(){ store(); onChange(); }

  function makeEl(task, animate){
    const li = document.createElement('li');
    li.className = 'task' + (task.done ? ' done' : '') + (animate ? ' enter' : '');
    li.dataset.id = task.id;
    const cb = document.createElement('button');
    cb.type = 'button'; cb.className = 'check';
    cb.setAttribute('aria-label','標記完成'); cb.setAttribute('aria-pressed', String(task.done));
    const txt = document.createElement('span'); txt.className = 'txt';
    const inner = document.createElement('span'); inner.textContent = task.text;
    txt.appendChild(inner);
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'del'; del.textContent = '刪'; del.title = '刪除';
    del.setAttribute('aria-label','刪除此項');
    cb.addEventListener('click', () => toggle(task.id));
    txt.addEventListener('click', () => toggle(task.id));
    del.addEventListener('click', () => removeTask(task.id));
    li.append(cb, txt, del);
    return li;
  }
  function findEl(id){ return listEl.querySelector(`li[data-id="${id}"]:not(.out)`); }

  function updateMeta(){
    const full = !canAddTodo(tasks.length);
    countEl.textContent = `${tasks.length} / ${MAX_TASKS}`;
    countEl.classList.toggle('full', full);
    doneEl.textContent = tasks.filter(t => t.done).length;
    inputEl.placeholder = full ? '卷已滿，先了舊課' : '今日欲修何事……';
    emptyEl.classList.toggle('show', tasks.length === 0);
  }

  let toastTimer = 0;
  function toast(msg){
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }
  function shake(){
    formEl.classList.remove('shake'); void formEl.offsetWidth; formEl.classList.add('shake');
  }

  function addTask(raw){
    const text = tidyTodoText(raw);
    if (!text){ shake(); inputEl.focus(); return; }
    if (!canAddTodo(tasks.length)){
      toast(`卷軸最多容納 ${MAX_TASKS} 事，請先完成並收服舊念`);
      shake(); return;
    }
    const task = {id:newId(tasks), text, done:false};
    tasks.push(task);
    listEl.appendChild(makeEl(task, true));
    // 直書時新項目在最左邊，橫書時在最下面。
    listEl.scrollTo({top:listEl.scrollHeight, left:-listEl.scrollWidth, behavior:'smooth'});
    inputEl.value = '';
    save(); updateMeta();
  }
  function showDone(li, done){
    li.classList.toggle('done', done);
    li.querySelector('.check').setAttribute('aria-pressed', String(done));
  }
  function toggle(id){
    const t = tasks.find(x => x.id === id); if (!t) return;
    t.done = !t.done;
    const li = findEl(id);
    if (li){
      showDone(li, t.done);
      li.classList.remove('pop'); void li.offsetWidth; if (t.done) li.classList.add('pop');
    }
    save(); updateMeta();
  }
  function removeTask(id){
    const li = findEl(id);
    tasks = tasks.filter(x => x.id !== id);
    if (li){ li.classList.add('out'); setTimeout(() => li.remove(), 900); }
    save(); updateMeta();
  }
  // 長按墨心時：已完成的任務一件件化為墨煙收服。前面的煙還沒散就先等一下，
  // 輪到之前仍留在卷上，所以中途重新整理或改回未完成都不會弄丟。
  let releasing = [];
  function clearDone(){
    if (releasing.length) return;
    releasing = tasks.filter(t => t.done).map(t => t.id);
    if (!releasing.length) return;
    toast(`已將 ${releasing.length} 件圓滿之事化煙收服`);
    releaseNext();
  }
  function releaseNext(){
    if (canRelease()){
      const id = releasing.shift(), task = tasks.find(t => t.id === id);
      if (task?.done) release(task);
    }
    if (releasing.length) setTimeout(releaseNext, RELEASE_GAP);
  }
  function release(task){
    const li = findEl(task.id);
    onRelease(li.getBoundingClientRect());
    li.classList.add('out');
    setTimeout(() => li.remove(), 950);
    tasks = tasks.filter(t => t !== task);
    save(); updateMeta();
  }

  const submitTask = e => { e.preventDefault(); addTask(inputEl.value); };
  formEl.addEventListener('submit', submitTask);
  // 預覽框可能封鎖表單送出，但新增待辦只需更新頁面。
  formEl.querySelector('button[type="submit"]').addEventListener('click', submitTask);
  inputEl.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // 中文輸入法選字用的 Enter 不會新增待辦。
    if (!e.isComposing && e.keyCode !== 229) addTask(inputEl.value);
  });

  // 直書時清單往左延伸，讓滑鼠滾輪也能捲。
  listEl.addEventListener('wheel', e => {
    if (listEl.scrollWidth > listEl.clientWidth && !e.deltaX && !e.shiftKey){ listEl.scrollLeft -= e.deltaY; e.preventDefault(); }
  }, {passive:false});

  tasks.forEach(t => listEl.appendChild(makeEl(t, false)));
  updateMeta();

  /** 換成另一份待辦，只動有差別的項目，沒變的不會閃動。 */
  function show(state){
    ({todos: tasks, base, unsure} = state);
    const kept = new Set(tasks.map(t => String(t.id)));
    for (const li of listEl.querySelectorAll('li:not(.out)'))
      if (!kept.has(li.dataset.id)){ li.classList.add('out'); setTimeout(() => li.remove(), 900); }
    let next = null;   // 從最後一件往前排，新的插在下一件前面
    for (const task of [...tasks].reverse()){
      let li = findEl(task.id);
      if (li) showDone(li, task.done);
      else { li = makeEl(task, true); listEl.insertBefore(li, next); }
      next = li;
    }
    updateMeta();
  }

  // 同一個瀏覽器的另一個分頁改了待辦就跟著換，否則這一頁下次存檔會蓋掉那邊新增的。
  window.addEventListener('storage', e => { if (e.key === STORE_KEY && e.newValue) show(load()); });

  /**
   * 換成同步後的樣子並存檔。內容沒變就不存：別的分頁剛寫入的內容，這一頁要晚一點才讀得到，
   * 這時把舊的內容再存一次，就會蓋掉那邊新增的待辦。
   */
  function setState(state){
    if (JSON.stringify(state) === JSON.stringify(getState())) return;
    show(state); store();
  }
  return {clearDone, getState, setState, toast, onChange: handler => { onChange = handler; }};
}
