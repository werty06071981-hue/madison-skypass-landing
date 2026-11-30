# Personal model landing

Первая рабочая демо-версия персонального лендинга **Madison’s SkyPass**, где все основные действия ведут в Telegram-бота `@MadisonSkyPassBot`: cinematic editorial frontend, фотографии модели, server-side redirect state/token flow, privacy-first collect endpoint, healthcheck, SEO-файлы и PostgreSQL schema.

## Запуск

```bash
cp .env.example .env
node app/src/server.js
```

Открыть `http://localhost:3000`.

## Конфигурация

До публикации заменить `SITE_NAME`, `TELEGRAM_BOT_URL` и `PRIMARY_DESTINATION` на настоящего бота. Секреты хранить только в серверном env-файле с правами `600`; конечная ссылка не вшивается в HTML.

## Проверки

```bash
node --check app/src/server.js
node --test
```

Для production нужны: PostgreSQL 16, admin credentials, домен и доступ к хостингу. Паспортные реквизиты модели в сайт не включаются; публичная страница использует имя Madison и предоставленные фотографии.
