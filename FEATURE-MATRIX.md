# Feature matrix

| Функция | Статус | Реализация / тест | Настраивает владелец |
|---|---|---|---|
| Visual audit и brand tokens | Частично | `VISUAL-AUDIT.md`, `BRAND-TOKENS.md`; нужен набор фото | палитра, фото, имя |
| Hero, gallery, benefits, trust, CTA | Готово в демо | `app/public/index.html`, `styles.css` | тексты, фото, ссылки |
| 320/390/tablet/desktop, reduced motion | Готово | responsive CSS | — |
| AVIF/WebP pipeline | Не подключено | нужен каталог оригиналов | фото |
| Webview handoff | Базовый redirect flow в Telegram | `app.js`, `/api/redirect-*`, `/go` | Telegram bot URL |
| Privacy analytics | Базовый collect без cookies | `server.js`; production DB adapter нужен | retention, timezone |
| Dashboard/admin | Не подключено | требуется отдельный admin UI и PostgreSQL wiring | admin |
| Revenue adapter | Не нужен для Telegram-сценария | платный сервис не подключается | — |
| Daily report/alerts | Не подключено | нужен Telegram/email destination | пороги |
| Auth/CSRF/security headers | Базовые headers; auth в следующем этапе | `server.js` | credentials |
| PostgreSQL migrations | Подготовлено | `migrations/001_init.sql` | DB |
| Nginx/systemd/HTTPS | Шаблоны в следующем этапе | `deploy/` | сервер |
| Telegram Join Guard | Не нужен для перехода в бота | подключается только если потребуется защита канала | Telegram |
