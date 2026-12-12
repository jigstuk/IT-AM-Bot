# HTTP API

Базовый путь — `/api`. Вход возвращает `{token, expiresAt, user}`. В остальных пользовательских запросах передавайте заголовок `Authorization: Bearer <token>`. Время в полях `date` и `time` московское, сроки действия и отметки времени — Unix-время в секундах. Ошибки имеют вид `{error, fields?}`.

| Метод и путь | Назначение |
|---|---|
| GET /health | Доступность API и БД |
| POST /auth/demo | Локальный вход по JSON-полю `role`, значения `student`, `opponent`, `organizer`, `mentorPython`, `mentorUX` |
| POST /auth/telegram | Вход с полем `initData`, содержащим исходную строку Telegram WebApp |
| GET /events | Каталог. `q` ищет по названию, `period=today` выбирает сегодня и завтра. Фильтры `filter=all/free/application/mine/organized` передаются по одному |
| GET /events/:id | Сведения о событии с полями `registered`, `checkedIn` и `speakers` |
| PUT, DELETE /events/:id/registration | Запись и отмена. После подтверждённого посещения отмена закрыта |
| POST /events | Создание организатором |
| PATCH /events/:id | Частичное редактирование владельцем |
| GET /events/:id/participants | Участники, число записанных и пришедших, доля пришедших среди записанных (от 0 до 1, null при отсутствии регистраций) |
| POST /events/:id/qr | Для владельца. Возвращает `image` (PNG data URL), `payload`, шестизначный `code` и `expiresAt` |
| POST /events/:id/checkin | Принимает `{"payload":{"eventId":1,"timestamp":123,"secret":"..."}}` или `{"code":"012345"}`. Код передаётся строкой |
| GET /courses, /mentors, /people | Курсы и клубы с признаком записи, список менторов и каталог людей |
| PUT /courses/:id/enrollment | Запись на курс или в клуб |
| GET /profile | Профиль, посещения и поданные достижения |
| PATCH /profile | Изменение поля `group` |
| POST /profile/achievements | Подача достижения с полями `title` и `evidence` (текст или ссылка) |

### Пример создания события

```json
{
  "title": "Проектируем Telegram Mini App",
  "description": "Практикум для студенческих команд.",
  "date": "2027-03-16",
  "time": "18:30",
  "location": "Б-403",
  "type": "Практикум",
  "requiresRegistration": true,
  "speakers": ["Илья Орлов"]
}
```

Запись открыта до начала мероприятия. Чекин открывает организатор выпуском QR на 10 минут. При перевыпуске предыдущая пара QR и кода перестаёт действовать. Для свободного входа запись можно пропустить. Повторная отметка возвращает успешный результат, посещение остаётся единственным.

## Профили, подписки и обучение

| Метод и путь | Назначение |
|---|---|
| GET /people/:id | Публичная карточка по внутреннему числовому ID из списка людей. Поиск по имени и публичному ID выполняется в интерфейсе |
| GET /people/:id/stats | Показатели студента |
| PUT, DELETE /people/:id/follow | Подписка и отписка. Дубликаты и подписка на себя исключены |
| GET /profile/connections/:type | Собственные списки `followers` и `following` |
| GET /profile/stats | Курсы, посещения, дуэли, победы и баланс |
| PUT /profile/soundtrack | Название `title`, исполнитель `artist`, необязательная ссылка `url` |
| GET /mentor/courses | Число записавшихся и завершивших, процент по назначенным курсам |

## Дуэли, комната и портфолио

| Метод и путь | Назначение |
|---|---|
| GET, POST /battle | Состояние дуэли и команды `invite`, `accept`, `answer` в поле `action` |
| GET /room | Стиль, баланс, предметы, время до уборки и проект на полке |
| PUT /room/style | Поле `style` принимает `casual`, `cyber` или `gothic` |
| PUT, PATCH /room/:id | Купить предмет или изменить `equipped` в выбранном стиле |
| POST /room/care | Уборка и ремонт за 25 коинов после 7 суток |
| GET /portfolio/search?login=octocat | Поиск публичного профиля GitHub |
| GET, PUT /portfolio | Сохранённый профиль и запись выбора через `login` и массив `selected` |
| GET /portfolio/example | Вымышленные данные для показа |
| GET, PUT, DELETE /portfolio/shelf | Просмотр, замена по `profileId` и `name`, снятие проекта с полки |

## Уведомления

Бот передаёт отдельный служебный ключ в заголовке `Authorization: Bearer <service-token>`. Пользовательская сессия для этих запросов не подходит.

1. `POST /internal/notifications/claim` резервирует до 20 заданий на 60 секунд. Бот запрашивает по одному. Демоаккаунты исключены.
2. `POST /internal/notifications/:id/ack` принимает поле `lease` после отправки. При потере подтверждения возможна повторная доставка.
3. `POST /internal/notifications/:id/failure` принимает `lease` и `retryAfter`. Число задаёт задержку в секундах, `null` прекращает попытки.

Напоминание ставится за час до начала, если этот момент ещё впереди. При отмене регистрации будущие уведомления снимаются. При переносе события время ожидающих напоминаний пересчитывается.
