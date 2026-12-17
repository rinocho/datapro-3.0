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

/**
 * Navegacion tipo Excel 2D entre celdas con atributos data-excel-row y data-excel-col.
 * Permite moverse arriba, abajo, izquierda, derecha y bajar fila con Enter.
 */
export function handleExcelGridKeyDown(
  e: React.KeyboardEvent<HTMLElement>,
  onRowActivate?: (rowIdx: number, colIdx: number) => void
): boolean {
  const key = e.key;
  if (
    key !== 'ArrowUp' &&
    key !== 'ArrowDown' &&
    key !== 'ArrowLeft' &&
    key !== 'ArrowRight' &&
    key !== 'Enter'
  ) {
    return false;
  }

  const target = e.target as HTMLElement | null;
  if (!target) return false;

  const rowAttr = target.dataset.excelRow;
  const colAttr = target.dataset.excelCol;
  if (rowAttr === undefined || colAttr === undefined) return false;

  const row = parseInt(rowAttr, 10);
  const col = parseInt(colAttr, 10);
  if (Number.isNaN(row) || Number.isNaN(col)) return false;

  const grid = target.closest('[data-excel-grid]');
  if (!grid) return false;

  const tag = target.tagName.toLowerCase();
  if ((key === 'ArrowUp' || key === 'ArrowDown') && tag === 'select') {
    return false;
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (target instanceof HTMLInputElement && target.type !== 'number' && target.type !== 'date') {
      const start = target.selectionStart ?? 0;
      const end = target.selectionEnd ?? 0;
      const len = target.value.length;
      const allSelected = start === 0 && end === len && len > 0;
      if (!allSelected) {
        if (key === 'ArrowLeft' && !(start === 0 && end === 0)) return false;
        if (key === 'ArrowRight' && !(start === len && end === len)) return false;
      }
    }
  }

  const deltaRow = key === 'ArrowUp' ? -1 : key === 'ArrowDown' || key === 'Enter' ? 1 : 0;
  const deltaCol = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;

  let nextRow = row + deltaRow;
  let nextCol = col + deltaCol;

  const findCell = (r: number, c: number) =>
    grid.querySelector<HTMLElement>(
      `[data-excel-row="${r}"][data-excel-col="${c}"]:not([disabled])`
    );

  let nextEl = findCell(nextRow, nextCol);

  // If horizontal move skips a gap column, scan same row for next valid column
  if (!nextEl && deltaCol !== 0) {
    for (let step = 2; step <= 12; step++) {
      nextEl = findCell(row, col + deltaCol * step);
      if (nextEl) {
        nextCol = col + deltaCol * step;
        break;
      }
    }
  }

  // If Enter reaches bottom row, advance to next column row 0 (optional classic Excel flow)
  if (!nextEl && key === 'Enter') {
    nextEl = findCell(0, col + 1);
    if (nextEl) {
      nextRow = 0;
      nextCol = col + 1;
    }
  }

  e.preventDefault();
  e.stopPropagation();

  if (nextEl) {
    nextEl.focus();
    nextEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (nextEl instanceof HTMLInputElement && nextEl.type !== 'checkbox' && nextEl.type !== 'radio') {
      nextEl.select();
    }
    onRowActivate?.(nextRow, nextCol);
  }
  return true;
}

