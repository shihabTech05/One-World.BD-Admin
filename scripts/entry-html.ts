/** Keep the unbuilt HTML inert; only Vite may activate the application entry. */
export function prepareEntryHtml(html: string): string {
  const marker = '<!-- OWBD_VITE_ENTRY -->';
  const noticeStart = '<!-- OWBD_UNBUILT_NOTICE_START -->';
  const noticeEnd = '<!-- OWBD_UNBUILT_NOTICE_END -->';
  for (const token of [marker, noticeStart, noticeEnd]) {
    if (html.split(token).length !== 2) {
      throw new Error('Missing or duplicate One World.BD entry marker: ' + token);
    }
  }
  const start = html.indexOf(noticeStart);
  const end = html.indexOf(noticeEnd);
  if (end < start) throw new Error('Invalid One World.BD entry notice boundaries');
  return (html.slice(0, start) + html.slice(end + noticeEnd.length))
    .replace(marker, '<script type="module" src="/src/main.tsx"></script>');
}
