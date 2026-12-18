// Builds fake Telegram HTML exports (messages.html pages) for tests, in the two
// flavours: Telegram Desktop and the Mac App Store app. Never use real chats here.

export interface HtmlMsg {
  id: number;
  from: string;
  /** Mac: the user id in the profile picture path. */
  uid?: number;
  /** 'YYYY-MM-DDTHH:MM:SS', local time. */
  at: string;
  text?: string;
  joined?: boolean;
  replyTo?: number;
  forwardedFrom?: string;
  /** Inner HTML of .media_wrap. */
  media?: string;
  /** Desktop: [emoji, names who reacted]. Mac: [emoji, count]. */
  reactions?: [string, string[] | number][];
  extra?: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const deskDate = (at: string, tz = '+08:00') =>
  `${at.slice(8, 10)}.${at.slice(5, 7)}.${at.slice(0, 4)} ${at.slice(11, 19)} UTC${tz}`;
export const macDate = (at: string) =>
  `${Number(at.slice(8, 10))} ${MONTHS[Number(at.slice(5, 7)) - 1]} ${at.slice(0, 4)}, ${at.slice(11, 19)}`;

function reactionsHtml(rs: HtmlMsg['reactions'], mac: boolean) {
  if (!rs) return '';
  const one = ([emoji, who]: [string, string[] | number]) =>
    mac
      ? `<span class="reaction"><span class="emoji">${emoji}</span><span class="count">${who}</span></span>`
      : `<span class="reaction"><span class="emoji">${emoji}</span><span class="userpics">${(who as string[])
          .map((n) => `<div class="userpic userpic1"><div class="initials" title="${esc(n)}">X</div></div>`)
          .join('')}</span></span>`;
  return mac ? `<div class="reactions">${rs.map(one).join('')}</div>` : `<span class="reactions">${rs.map(one).join('')}</span>`;
}

export function messageHtml(m: HtmlMsg, mac: boolean): string {
  const pic = mac
    ? `<img class="userpic" src="photos/author_${m.uid ?? 1}.jpg"/>`
    : `<div class="userpic userpic4"><div class="initials">X</div></div>`;
  const date = `<div class="pull_right date details" title="${mac ? macDate(m.at) : deskDate(m.at)}">${m.at.slice(11, 16)}</div>`;
  const reply = m.replyTo
    ? `<div class="reply_to details">In reply to <a href="#go_to_message${m.replyTo}" onclick="return GoToMessage(${m.replyTo})">this message</a></div>`
    : '';
  const text = m.text !== undefined ? `<div class="text">\n${m.text}\n</div>` : '';
  const media = m.media ? `<div class="media_wrap clearfix">${m.media}</div>` : '';
  let content = `${reply}${media}${text}`;
  if (m.forwardedFrom) {
    content = mac
      ? `<div class="forwarded_from details">Forwarded from ${esc(m.forwardedFrom)}</div>${content}`
      : `<div class="pull_left forwarded userpic_wrap"></div><div class="forwarded body"><div class="from_name">${esc(m.forwardedFrom)}<span class="date details"> 01.01.2026 10:00:00</span></div>${content}</div>`;
  }
  return `<div class="message default clearfix${m.joined ? ' joined' : ''}" id="message${m.id}">
${m.joined ? '' : `<div class="pull_left userpic_wrap">${pic}</div>`}
<div class="body">
${date}
${m.joined ? '' : `<div class="from_name">\n${esc(m.from)}\n</div>`}
${content}
${m.extra ?? ''}
${reactionsHtml(m.reactions, mac)}
</div>
</div>`;
}

export const serviceHtml = (text: string, id?: number) =>
  `<div class="message service"${id !== undefined ? ` id="message${id}"` : ''}><div class="body details">${esc(text)}</div></div>`;

/** One page. `chat` is the name in the header: the other person, or the group. */
export function pageHtml(chat: string, parts: string[], mac: boolean): string {
  const header = mac
    ? `<div class="page_header chat_header"><div class="content bubble"><div class="body"><div class="name bold">${esc(chat)}</div></div></div></div>`
    : `<div class="page_header"><div class="content"><div class="text bold">\n${esc(chat)}\n</div></div></div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Exported Data</title></head><body><div class="page_wrap">${header}<div class="page_body chat_page"><div class="history">\n${parts.join('\n')}\n</div></div></div></body></html>`;
}

/** A picked file, as the drop zone hands it over. */
export const fakeFile = (name: string, content: string, size = content.length) => ({ name, size, text: async () => content });
