import React from 'react';

/**
 * Comportamiento autentico DataPro: al pulsar Enter en un campo de formulario,
 * avanza automaticamente el foco al siguiente campo habilitado dentro del contenedor.
 */
export function handleFormEnterNavigation(e: React.KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Enter') return;
  const target = e.target as HTMLElement;
  if (!target) return;

  const tag = target.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'button') return;
  if (tag === 'input' && (target as HTMLInputElement).type === 'submit') return;

  const form = target.closest('[data-dos-form], form');
  if (!form) return;

  const focusables = Array.from(
    form.querySelectorAll<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]):not([readonly]), select:not([disabled]), button:not([disabled]):not([data-skip-enter])'
    )
  ).filter((el) => el.offsetParent !== null);

  const index = focusables.indexOf(target);
  if (index >= 0 && index < focusables.length - 1) {
    e.preventDefault();
    const next = focusables[index + 1];
    next.focus();
    if (next instanceof HTMLInputElement && next.type !== 'checkbox' && next.type !== 'radio') {
      next.select();
    }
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
