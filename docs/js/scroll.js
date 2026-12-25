// 卷軸待辦清單，行為和原版相同（只改了用詞和直書的捲動），也沿用同一個 localStorage 鍵。
// 「最多幾筆」由 Rust 的 scroll-types 決定，從參數傳進來。

const STORE_KEY = 'zen-ink-scroll-tasks-v1';

/**
 * MAX_TASKS 是上限，canAdd(目前筆數) 回答還能不能新增，
 * onRelease(位置) 在一件完成的待辦要化成墨煙時呼叫。
 */
export function createScroll({MAX_TASKS, canAdd, onRelease}){
  const listEl  = document.getElementById('list');
  const emptyEl = document.getElementById('empty');
  const countEl = document.getElementById('count');
  const doneEl  = document.getElementById('doneCount');
  const formEl  = document.getElementById('addForm');
  const inputEl = document.getElementById('taskInput');
  const toastEl = document.getElementById('toast');

  const DEFAULTS = [
    '晨起靜坐，觀息十五分鐘',
    '抄寫《心經》一遍',
    '泡一壺茶，專注品其香',
    '午後散步，看一片落葉',
    '整理書案，物歸其位',
    '睡前寫下三件感恩之事'
  ];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

  function load(){
    try {
      const s = localStorage.getItem(STORE_KEY);
      if (s){
        const a = JSON.parse(s);
        if (Array.isArray(a))
          return a.filter(x => x && typeof x.text === 'string').slice(0,MAX_TASKS)
                  .map(x => ({id:String(x.id||uid()), text:x.text.slice(0,40), done:!!x.done}));
      }
    } catch(_){}
    return DEFAULTS.map((t,i) => ({id:uid(), text:t, done:i===1}));
  }
  function save(){ try { localStorage.setItem(STORE_KEY, JSON.stringify(tasks)); } catch(_){} }

  let tasks = load();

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
  function findEl(id){ return listEl.querySelector(`li[data-id="${CSS.escape(id)}"]`); }

  function updateMeta(){
    const full = !canAdd(tasks.length);
    countEl.textContent = `${tasks.length} / ${MAX_TASKS}`;
    countEl.classList.toggle('full', full);
    doneEl.textContent = tasks.filter(t => t.done).length;
    inputEl.placeholder = full ? '卷已滿，請先圓滿舊課' : '今日欲修何事……';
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
    const text = raw.trim().replace(/\s+/g,' ');
    if (!text){ shake(); inputEl.focus(); return; }
    if (!canAdd(tasks.length)){
      toast(`卷軸最多容納 ${MAX_TASKS} 事，請先完成並收服舊念`);
      shake(); return;
    }
    const task = {id:uid(), text, done:false};
    tasks.push(task);
    listEl.appendChild(makeEl(task, true));
    // 直書時新項目在最左邊，橫書時在最下面。
    listEl.scrollTo({top:listEl.scrollHeight, left:-listEl.scrollWidth, behavior:'smooth'});
    inputEl.value = '';
    save(); updateMeta();
  }
  function toggle(id){
    const t = tasks.find(x => x.id === id); if (!t) return;
    t.done = !t.done;
    const li = findEl(id);
    if (li){
      li.classList.toggle('done', t.done);
      li.querySelector('.check').setAttribute('aria-pressed', String(t.done));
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
  // 長按墨心時：已完成的任務化為墨煙一併收服
  function clearDone(){
    const done = tasks.filter(t => t.done);
    if (!done.length) return 0;
    done.forEach((t, idx) => {
      const li = findEl(t.id); if (!li) return;
      setTimeout(() => {
        onRelease(li.getBoundingClientRect());
        li.classList.add('out');
        setTimeout(() => li.remove(), 950);
      }, idx*130);
    });
    tasks = tasks.filter(t => !t.done);
    save(); updateMeta();
    toast(`已將 ${done.length} 件圓滿之事化煙收服`);
    return done.length;
  }

  formEl.addEventListener('submit', e => { e.preventDefault(); addTask(inputEl.value); });
  // 避免中文輸入法選字時按 Enter 誤送出
  inputEl.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  });

  // 直書時清單往左延伸，讓滑鼠滾輪也能捲。
  listEl.addEventListener('wheel', e => {
    if (listEl.scrollWidth > listEl.clientWidth && !e.deltaX && !e.shiftKey){ listEl.scrollLeft -= e.deltaY; e.preventDefault(); }
  }, {passive:false});

  tasks.forEach(t => listEl.appendChild(makeEl(t, false)));
  updateMeta();

  return {clearDone};
}
