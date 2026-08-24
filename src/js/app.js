import {
  fromEvent,
  of,
  Observable,
  interval,
} from 'rxjs';
import {
  debounceTime,
  pluck,
  switchMap,
  map,
  catchError,
  filter,
} from 'rxjs/operators';
import { ajax } from 'rxjs/ajax';

// --- ДИНАМИЧЕСКОЕ ИНЖЕКТИРОВАНИЕ СТИЛЕЙ И HTML ---
// Создаем стили прямо в JS, чтобы обойти баг css-loader в Node 24
const styleEl = document.createElement('style');
styleEl.textContent = `
  .input { display: inline-block; padding: .375rem .75rem; font-size: 1rem; line-height: 1.5; color: #495057; border: 1px solid #ced4da; border-radius: .25rem; outline: none; }
  .input.valid { border: 1px solid green; }
  .input.error { border: 1px solid red; }
  .form-control { position: relative; margin-bottom: 5px; }
  .messages-container { max-width: 600px; margin-top: 40px; font-family: Arial, sans-serif; }
  .messages-title { font-size: 1.25rem; color: #333; margin-bottom: 15px; }
  .messages-table { width: 100%; border-collapse: collapse; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1); }
  .messages-table th { background-color: #f8f9fa; border: 1px solid #dee2e6; padding: 10px; font-weight: bold; text-align: left; color: #495057; }
  .messages-table td { border: 1px solid #dee2e6; padding: 10px; color: #333; font-size: 0.95rem; }
  .msg-from { color: #6c757d; }
  .msg-subject { max-width: 250px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;
document.head.appendChild(styleEl);

// Генерируем интерфейс в DOM
document.body.innerHTML = `
  <div class="form-control">
      <input type="text" id="email" class="input validated">
  </div>
  <div class="messages-container">
      <h2 class="messages-title">Incoming Messages</h2>
      <table class="messages-table">
          <thead>
              <tr>
                  <th style="width: 30%">From</th>
                  <th style="width: 45%">Subject</th>
                  <th style="width: 25%">Received</th>
              </tr>
          </thead>
          <tbody id="messages-list"></tbody>
      </table>
  </div>
`;

// --- ЛОГИКА ДЛЯ ВАЛИДАЦИИ EMAIL ---
function getRequest(url) {
  return new Observable((observer) => {
    const controller = new AbortController();

    fetch(url, {
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        observer.next(data);
        observer.complete();
      })
      .catch((err) => observer.error(err));

    return () => controller.abort();
  });
}

const api = 'http://localhost:7070/api';
const input = document.getElementById('email');

if (input) {
  fromEvent(input, 'input')
    .pipe(
      debounceTime(100),
      pluck('target', 'value'),
      filter((value) => !!value),
      switchMap((value) => getRequest(`${api}/check-email?email=${value}`).pipe(
        map((data) => data.available),
        catchError(() => of(false)),
      )),
    )
    .subscribe((value) => {
      input.classList.remove('valid');
      input.classList.remove('error');
      input.classList.add(value ? 'valid' : 'error');
    });
}

const messagesListEl = document.getElementById('messages-list');
const MESSAGES_URL = 'http://localhost:7070/messages/unread';
const POLLING_INTERVAL = 4000;

function formatMessageDate(timestampInSeconds) {
  const date = new Date(timestampInSeconds * 1000);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${hours}:${minutes} ${day}.${month}.${year}`;
}

function truncateSubject(subject) {
  if (!subject) return '';
  return subject.length > 15 ? `${subject.slice(0, 15)}...` : subject;
}

if (messagesListEl) {
  interval(POLLING_INTERVAL)
    .pipe(
      switchMap(() => ajax.getJSON(MESSAGES_URL).pipe(
        catchError(() => of({ messages: [] })),
      )),
    )
    .subscribe((response) => {
      if (!response || !response.messages || response.messages.length === 0) {
        return;
      }

      response.messages.forEach((msg) => {
        const row = document.createElement('tr');

        const fromTd = document.createElement('td');
        fromTd.className = 'msg-from';
        fromTd.textContent = msg.from;

        const subjectTd = document.createElement('td');
        subjectTd.className = 'msg-subject';
        subjectTd.textContent = truncateSubject(msg.subject);

        const receivedTd = document.createElement('td');
        receivedTd.textContent = formatMessageDate(msg.received);

        row.appendChild(fromTd);
        row.appendChild(subjectTd);
        row.appendChild(receivedTd);

        messagesListEl.prepend(row);
      });
    });
}
