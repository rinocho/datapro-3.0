import React, { useEffect, useRef, useState } from 'react';
import { SystemConfig, UserAccount } from '../types';

interface LoginScreenProps {
  config: SystemConfig;
  users: UserAccount[];
  onLogin: (user: UserAccount) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ users, onLogin }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    pinRef.current?.focus();
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pin.trim();
    const found = users.find((u) => u.active && u.pin === cleanPin);
    if (!found) {
      setError('CLAVE INCORRECTA O USUARIO INACTIVO.');
      setPin('');
      pinRef.current?.focus();
      return;
    }
    onLogin(found);
  };

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0000AA] p-4 text-xs text-white">
      <div className="dos-box w-full max-w-sm p-4">
        <div className="mb-3 border-b border-[#00AAAA] pb-2 text-center">
          <div className="text-base font-bold text-[#FFFF55]">DATAPRO 3.0</div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="mb-1 block font-bold text-[#55FFFF]">CLAVE:</label>
            <input
              ref={pinRef}
              type="password"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ingrese clave..."
              className="w-full px-2 py-1.5 text-sm"
            />
          </div>

          {error && (
            <div className="border border-[#FF5555] bg-[#660000] px-2 py-1 font-bold text-[#FFFF55]">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="w-full border border-[#55FF55] bg-[#00AA00] py-2 font-bold text-black hover:bg-[#55FF55]"
          >
            INGRESAR [ENTER]
          </button>
        </form>
      </div>
    </div>
  );
};
