/* Подключение к общей базе Supabase.
   Supabase → Project Settings → API: скопируйте Project URL и anon public key.
   Пока поля пустые, приложение работает в демо-режиме (данные только на этом телефоне). */
window.APP_CONFIG = {
  url: 'https://swspfxkoyotdgxtrwycj.supabase.co/rest/v1/',            // например 'https://abcdxyz.supabase.co'
  anonKey: 'sb_publishable_lMSxYYOiQhq_IxJ1bkNCzQ_lYBrrzhi',        // длинный ключ anon public
  loginDomain: 'napoleonchik.app'   // логин bektas → bektas@napoleonchik.app
};
