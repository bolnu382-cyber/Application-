# Диалог — облачный и локальный ИИ-чат

Приложение поддерживает облачные и локальные OpenAI-совместимые модели и Ollama.

## Быстрый запуск

```bash
cp .env.example .env
# Укажите CLOUD_API_KEY для облачного провайдера
npm start
```

Откройте `http://адрес-сервера:3000`.

## Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
docker compose exec ollama ollama pull llama3.2
```

Ключи провайдеров находятся только на сервере и не передаются в браузер.

## Настройка

| Переменная | Назначение | Значение |
|---|---|---|
| `CLOUD_BASE_URL` | Cloud API base URL | OpenAI `/v1` |
| `CLOUD_API_KEY` | Ключ облачного API | пусто |
| `CLOUD_MODELS` | Модели через запятую | `gpt-4o-mini` |
| `LOCAL_BASE_URL` | Локальный API | Ollama `/v1` |
| `LOCAL_MODELS` | Локальные модели | `llama3.2` |
| `MAX_MESSAGE_CHARS` | Лимит сообщения | `12000` |

Размещайте приложение за HTTPS reverse proxy. Не публикуйте Ollama наружу и не коммитьте `.env`.
