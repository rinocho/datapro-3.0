import React, { useEffect, useRef, useState } from 'react';
import { AppDatabase, RoleType, UserAccount } from '../types';
import { uid } from '../utils/format';
import { handleFormEnterNavigation, scrollSelectedIntoView } from '../utils/keyboard';

interface UsersModuleProps {
  db: AppDatabase;
  currentUser: UserAccount;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onSwitchUser: () => void;
  registerEscHandler: (fn: (() => boolean) | null) => void;
}

const ROLES: RoleType[] = ['Administrador', 'Cajero/Vendedor', 'Almacenista'];

export const UsersModule: React.FC<UsersModuleProps> = ({
  db,
  currentUser,
  onUpdateDb,
  onSwitchUser,
  registerEscHandler,
}) => {
  const [cursor, setCursor] = useState(0);
  const [editing, setEditing] = useState<UserAccount | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editing) {
      containerRef.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor]);

  useEffect(() => {
    registerEscHandler(() => {
      if (editing) {
        setEditing(null);
        return true;
      }
      return false;
    });
    return () => registerEscHandler(null);
  });

  const openNew = () => {
    setEditing({
      id: uid('usr'),
      username: '',
      fullName: '',
      pin: '',
      role: 'Cajero/Vendedor',
      active: true,
    });
  };

  const saveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.username.trim() || !editing.pin.trim()) return;
    onUpdateDb((prev) => {
      const exists = prev.users.some((u) => u.id === editing.id);
      return {
        ...prev,
        users: exists
          ? prev.users.map((u) => (u.id === editing.id ? editing : u))
          : [...prev.users, editing],
      };
    });
    setEditing(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (editing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, Math.max(db.users.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 6, Math.max(db.users.length - 1, 0)));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 6, 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setCursor(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setCursor(Math.max(db.users.length - 1, 0));
    } else if (e.key === 'Enter' && db.users[cursor]) {
      e.preventDefault();
      setEditing({ ...db.users[cursor] });
    } else if (e.key === 'F7' || e.key === 'Insert') {
      e.preventDefault();
      openNew();
    } else if (e.key === 'F8') {
      e.preventDefault();
      onSwitchUser();
    }
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex h-full flex-col gap-2 overflow-hidden p-2 text-xs outline-none"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <span className="font-bold text-[#FFFF55]">
          USUARIOS ([ARRIBA/ABAJO] | [ENTER] EDITAR | [F7] NUEVO | [F8] CAMBIAR)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSwitchUser}
            className="border border-[#FFFF55] bg-[#000080] px-3 py-0.5 font-bold text-[#FFFF55]"
          >
            [F8] CAMBIAR USUARIO ({currentUser.role})
          </button>
          <button
            type="button"
            onClick={openNew}
            className="border border-[#55FF55] bg-[#00AA00] px-3 py-0.5 font-bold text-black"
          >
            [F7] + NUEVO USUARIO
          </button>
        </div>
      </div>

      <div className="dos-box p-2 text-[#55FFFF]">
        <div><strong className="text-[#FFFF55]">Administrador:</strong> Acceso total a todos los modulos, costos, libros, tasas y configuracion.</div>
        <div><strong className="text-[#FFFF55]">Cajero/Vendedor:</strong> Solo Facturacion, consulta de Inventario (sin costos), Clientes y Caja.</div>
        <div><strong className="text-[#FFFF55]">Almacenista:</strong> Solo Inventario, Ingreso de Compras e Impresion de Etiquetas.</div>
      </div>

      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
            <tr className="border-b border-[#00AAAA]">
              <th className="px-2 py-1 text-left">USUARIO</th>
              <th className="px-2 py-1 text-left">NOMBRE COMPLETO</th>
              <th className="px-2 py-1 text-left">ROL</th>
              <th className="px-2 py-1 text-center">PIN</th>
              <th className="px-2 py-1 text-center">ESTADO</th>
              <th className="px-2 py-1 text-center">ACCION</th>
            </tr>
          </thead>
          <tbody>
            {db.users.map((u, idx) => (
              <tr
                key={u.id}
                onClick={() => setCursor(idx)}
                className={`cursor-pointer border-b border-[#003377] ${idx === cursor ? 'dos-selected-row' : 'hover:bg-[#002299]'}`}
              >
                <td className="px-2 py-1 font-bold text-[#FFFF55]">{u.username}</td>
                <td className="px-2 py-1">{u.fullName}</td>
                <td className="px-2 py-1">{u.role}</td>
                <td className="px-2 py-1 text-center">****</td>
                <td className={`px-2 py-1 text-center font-bold ${u.active ? 'text-[#55FF55]' : 'text-[#FF5555]'}`}>
                  {u.active ? 'ACTIVO' : 'INACTIVO'}
                </td>
                <td className="px-2 py-1 text-center">
                  <button
                    type="button"
                    onClick={() => setEditing({ ...u })}
                    className="bg-[#00AAAA] px-2 py-0.5 font-bold text-black"
                  >
                    EDITAR
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            data-dos-form
            onKeyDown={handleFormEnterNavigation}
            onSubmit={saveUser}
            className="dos-box w-full max-w-md p-3"
          >
            <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              CONFIGURAR USUARIO
            </div>
            <div className="space-y-2">
              <div>
                <label className="block text-[#55FFFF]">USUARIO (LOGIN) *</label>
                <input
                  autoFocus
                  required
                  value={editing.username}
                  onChange={(e) => setEditing({ ...editing, username: e.target.value.toLowerCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">NOMBRE COMPLETO *</label>
                <input
                  required
                  value={editing.fullName}
                  onChange={(e) => setEditing({ ...editing, fullName: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#55FFFF]">PIN / CLAVE *</label>
                  <input
                    required
                    value={editing.pin}
                    onChange={(e) => setEditing({ ...editing, pin: e.target.value })}
                    className="w-full px-2 py-1"
                  />
                </div>
                <div>
                  <label className="block text-[#55FFFF]">ROL</label>
                  <select
                    value={editing.role}
                    onChange={(e) => setEditing({ ...editing, role: e.target.value as RoleType })}
                    className="w-full px-2 py-1"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-[#FFFF55]">
                <input
                  type="checkbox"
                  checked={editing.active}
                  onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                />
                USUARIO ACTIVO
              </label>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-white">
                CANCELAR [ESC]
              </button>
              <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black">
                GUARDAR
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
