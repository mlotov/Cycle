# Cycle

Твой ритм и забота: личный трекер цикла в стиле iOS с календарём, дневником самочувствия, прогнозом и аналитикой. Работает как PWA и как Telegram Mini App.

Сайт: **https://mlotov.github.io/Cycle/**

- Прогноз считает отдельный движок `prediction.js` (3 модели, проверка ошибок на истории, исключение пропусков и аномалий, растущий диапазон для будущих циклов). Движок не зависит от DOM и React — его можно запускать в Node и тестировать.
- Интерфейс — React 19 + Vite + Tailwind, собирается в один статический `index.html`, поэтому GitHub Pages работает без сервера.
- Данные хранятся в браузере (`localStorage`, ключ `cycle_state_v1`). В Telegram автоматически включается синхронизация через Telegram CloudStorage; сторонних серверов нет.
- Есть экспорт/импорт JSON, установка на экран «Домой», офлайн-режим (service worker).
- Фертильное окно — примерная календарная оценка, не метод контрацепции. Cycle не медицинское изделие и не заменяет врача.

## Структура

```text
index.html              собранное приложение (статика для GitHub Pages)
prediction.js           движок прогноза цикла (window.CyclePrediction / Node)
sw.js                   офлайн-кэш (версия кэша v3)
manifest.webmanifest    параметры установки PWA
icon.svg                иконка
app/                    исходники интерфейса (React + Vite + Tailwind)
  src/lib/prediction.ts загружает движок
  src/lib/helpers.ts    даты, состояние, периоды, дневник, статистика
  src/lib/store.ts      состояние, действия, Telegram-синхронизация
  src/screens, sheets   экраны и шторки
app/public/             статика, которая попадает в сборку (prediction.js, sw.js, …)
tests/cycle/            тесты движка прогноза (node:test)
scripts/build.mjs       сборка app/ и раскладка статики в корень
```

## Разработка

```bash
cd app
npm ci
npm run dev      # локальный сервер Vite
```

## Сборка и тесты

```bash
npm ci --prefix app   # один раз
npm run build         # собирает app/ и обновляет статику в корне
npm test              # node --test tests/cycle/
```

После изменения исходников в `app/` запусти `npm run build` и закоммить обновлённые файлы в корне. Если менялся состав кэшируемых файлов, подними версию кэша в `app/public/sw.js` (`v3` → `v4`).
