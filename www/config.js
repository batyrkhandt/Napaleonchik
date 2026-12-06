/* Подключение к общей базе Supabase.
   Supabase → Project Settings → API: скопируйте Project URL и anon public key.
   Пока поля пустые, приложение работает в демо-режиме (данные только на этом телефоне). */
window.APP_CONFIG = {
  url: '',            // например 'https://abcdxyz.supabase.co'
  anonKey: '',        // длинный ключ anon public
  loginDomain: 'napoleonchik.app'   // логин bektas → bektas@napoleonchik.app
};
