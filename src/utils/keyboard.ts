import React from 'react';

/**
 * Comportamiento autentico DataPro: al pulsar Enter, Flecha Abajo o Flecha Arriba
 * en un campo de formulario, mueve el foco entre campos habilitados dentro del contenedor.
 */
export function handleFormEnterNavigation(e: React.KeyboardEvent<HTMLElement>): void {
  const isEnter = e.key === 'Enter';
  const isArrowDown = e.key === 'ArrowDown';
  const isArrowUp = e.key === 'ArrowUp';
  if (!isEnter && !isArrowDown && !isArrowUp) return;

  const target = e.target as HTMLElement;
  if (!target) return;

  const tag = target.tagName.toLowerCase();
  if (isEnter) {
    if (tag === 'textarea' || tag === 'button') return;
    if (tag === 'input' && (target as HTMLInputElement).type === 'submit') return;
  } else {
    if (tag === 'textarea' || tag === 'select') return;
    if (target.dataset.skipArrowNav !== undefined) return;
  }

  const form = target.closest('[data-dos-form], form');
  if (!form) return;

  const focusables = Array.from(
    form.querySelectorAll<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]):not([readonly]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]):not([data-skip-enter])'
    )
  ).filter((el) => el.offsetParent !== null);

  const index = focusables.indexOf(target);
  if (index < 0) return;

  const nextIndex = isArrowUp ? index - 1 : index + 1;
  if (nextIndex >= 0 && nextIndex < focusables.length) {
    e.preventDefault();
    const next = focusables[nextIndex];
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
    if (next instanceof HTMLInputElement && next.type !== 'checkbox' && next.type !== 'radio') {
      next.select();
    }
  } else if (isArrowUp || isArrowDown) {
    // Evita que ArrowUp/ArrowDown incremente o decremente un input numerico en los extremos
    e.preventDefault();
  }
}

/**
 * Mantiene visible la fila o elemento seleccionado dentro de su contenedor con scroll,
 * respetando la altura de encabezados fijos (thead).
 */
export function scrollSelectedIntoView(
  container: HTMLElement | null,
  selector = '.dos-selected-row'
): void {
  if (!container) return;
  const row = container.querySelector<HTMLElement>(selector);
  if (!row) return;
  const cRect = container.getBoundingClientRect();
  const rRect = row.getBoundingClientRect();
  const theadHeight = container.querySelector('thead')?.getBoundingClientRect().height ?? 0;
  const topLimit = cRect.top + theadHeight;
  if (rRect.top < topLimit) {
    container.scrollTop -= topLimit - rRect.top;
  } else if (rRect.bottom > cRect.bottom) {
    container.scrollTop += rRect.bottom - cRect.bottom;
  }
}
