// Управление меню крестовиной: какие кнопки сейчас на экране и какая следующая. 

/** items: [{ x, y }] — центры. Возвращает номер соседа в сторону dir (или прежний). */
export function neighbour(items, from, dir) {
  const here = items[from];
  if (!here) return items.length ? 0 : -1;
  const [ax, sign] = dir === 'left' ? ['x', -1] : dir === 'right' ? ['x', 1] : dir === 'up' ? ['y', -1] : ['y', 1];
  const other = ax === 'x' ? 'y' : 'x';
  let best = from;
  let score = Infinity;
  items.forEach((item, i) => {
    const ahead = (item[ax] - here[ax]) * sign;
    if (i === from || ahead < 4) return;
    const value = ahead + Math.abs(item[other] - here[other]) * 2.5;
    if (value < score) {
      score = value;
      best = i;
    }
  });
  return best;
}

/** Самый верхний открытый слой с кнопками. null — идёт обычная игра. */
export function activeLayer(doc = document) {
  const open = (s) => {
    const el = doc.querySelector(s);
    return el && !el.hidden ? el : null;
  };
  return open('#pad-wait') ?? open('#craft') ?? open('#backpack') ?? open('#menu') ?? open('#radio-menu')
    ?? (open('#downed')?.querySelector('button:not([hidden])') ? open('#downed') : null);
}

export function createFocus(doc = document) {
  let current = null;

  const list = (layer) => [...layer.querySelectorAll('button, input[type=range]')]
    .filter((el) => !el.disabled && el.getClientRects().length > 0);
  const centre = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  function select(el) {
    if (current === el) return;
    current?.classList.remove('pad-focus');
    current = el ?? null;
    current?.classList.add('pad-focus');
    current?.scrollIntoView?.({ block: 'nearest' });
  }

  /** Подписи для меню в очках. */
  const label = (el) => {
    const own = (el.getAttribute('aria-label') || el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const row = el.closest('.row, label');
    const title = row ? [...row.childNodes].find((n) => n.nodeType === 3)?.textContent.trim() : '';
    if (el.type === 'range') return `${title}: ‹ ${el.parentElement.querySelector('output')?.textContent ?? el.value} ›`;
    const mark = el.classList.contains('on') ? '● ' : '';
    return `${title ? `${title}: ` : ''}${mark}${own || '·'}`;
  };

  return {
    /** Держит выделение на живой кнопке открытого слоя. */
    sync(layer) {
      if (!layer) return select(null);
      const items = list(layer);
      if (!items.includes(current)) select(items.find((el) => el.tagName === 'BUTTON' && !el.classList.contains('back')) ?? items[0]);
      return undefined;
    },
    move(layer, dir) {
      const items = list(layer);
      if (current?.type === 'range' && (dir === 'left' || dir === 'right')) {
        current[dir === 'left' ? 'stepDown' : 'stepUp']();
        current.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      const i = neighbour(items.map(centre), items.indexOf(current), dir);
      select(items[i]);
    },
    accept() {
      if (!current?.isConnected) return;
      // Часть кнопок слушает касание, часть — щелчок.
      current.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 99 }));
      current.click?.();
    },
    /** Что показать в очках: { title, items: [{ text, on }] } или null. */
    describe(layer) {
      if (!layer) return null;
      const heading = [...layer.querySelectorAll('h1, h2, strong')].find((el) => el.getClientRects().length);
      return {
        title: heading?.textContent.trim() ?? '',
        items: list(layer).map((el) => ({ text: label(el), on: el === current })),
      };
    },
  };
}
