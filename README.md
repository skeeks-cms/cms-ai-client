# skeeks/cms-ai-client

Чат SkeekS AI для клиентов на отдельном сайте SkeekS CMS (`skeeks-ai.ru`) и само окно чата — одно для клиентов и сотрудников.

- **Клиент** входит учётной записью SkeekS CRM и работает с чатами, проектами и файлами своей услуги. Данные остаются в CRM, сайт хранит только зашифрованный сеанс.
- **Сотрудник** видит то же окно в административной части CRM: его подключает `skeeks/cms-ai`. Настраивать для этого здесь ничего не нужно.

Со стороны CRM нужен `skeeks/cms-ai-service` с интерфейсом клиента (его `docs/client-api.md`).

## Настройки сайта

Группа `params`, ключ `cmsAiClient`. Без адреса CRM и секрета маршруты пакета не появляются, вход не предлагается.

| Ключ | |
|---|---|
| `crm` | адрес CRM, `https://skeeks.com` |
| `clientId` | номер клиента сервера входа, по умолчанию `skeeks-ai-site` |
| `secretFile` | файл с секретом **вне репозитория**; вместо файла — переменная среды `SKEEKS_AI_CLIENT_SECRET` |
| `consent` | `document` — адрес текста согласия (`https://…`), `version` — его версия: уходят с заявкой |
| `crmInner` | только стенд: адрес CRM из контейнера, если он отличается от адреса для браузера |

Секрет выдаёт CRM: `php yii cms-ai-client/site --redirect=https://<сайт>/ai/return`. После установки — `php yii cms/migrate` (таблица `cms_ai_client_session`).

Вход работает только по HTTPS. Исключение — стенд: `SKEEKS_LOCAL_STAND` и адрес `localhost`.

## Экран

```php
use skeeks\cms\ai\client\window\ClientWindow;

if (ClientWindow::signedIn()) {
    echo ClientWindow::widget([
        'links' => [['/questions', 'Вопросы']],            // страницы сайта в меню профиля
        'ideas' => ['plain' => ['…'], 'site' => ['…']],    // примеры задач: без сайта и с сайтом
    ]);
} else {
    // свой экран гостя: ссылка ClientWindow::loginUrl(), слова после возврата — ClientWindow::notice()
}
```

**Вход в небольшом окне.** `LoginAsset::register($this)` на странице гостя: ссылки на `/ai/login` открывают окно 480×680, страница остаётся на месте и после входа открывает чат. Телефон, заблокированное окно, щелчок с Ctrl — обычный переход по ссылке. Ход входа страница узнаёт событием `sx-ai-login` (`detail.state`: `open`, `in`, `failed`, `closed`; `detail.text` — слова для человека) и показывает его сама. Нужны `skeeks/cms-oauth2-server` и тема CRM, которые понимают `for=app` (вход без шапки сайта и с возвратом к запросу).

- Окно занимает высоту родителя. Цвета — переменные `--sx-color-*` страницы: `surface`, `surface-side`, `surface-raised`, `surface-hover`, `border`, `text`, `text-muted`, `accent`, `accent-soft`, `bubble`, `danger`, `success`, `warning`, `warning-soft`, `warning-on-soft`.
- Текст гостя, положенный в `sessionStorage` под ключом `sx-ai-text`, после входа стоит в поле. Сам он не отправляется.
- События `document`: `sx-ai-list` — показать или убрать список чатов, `sx-ai-list-shown` — ответ (`detail` — открыт ли), `sx-ai-theme` — человек выбрал смену темы.
- Классы и id окна начинаются с `sx-ai-`: на странице с ним сайт этот префикс не использует.

## Что показывается рядом с перепиской

DOCX, XLSX и CSV — текст и таблицы, картинки, страница из файла (рамка, где ничего не выполняется), страница сайта проекта, тексты и код. PDF и остальное скачивается.

## Проверки

`tests/README.md`.
