// Only unique published titles can be resolved without an explicit post ID.
export function articleIndex(posts) {
  const ids = new Map();
  for (const { Published, Title, ID } of posts) {
    if (!Published) continue;
    const title = Title.trim();
    ids.set(title, ids.has(title) ? null : ID);
  }
  return ids;
}

export function messageParts(text, ids) {
  if (!ids) return [{ text }];
  const parts = [];
  let start = 0;
  const references = /\[([^\]\n]+)\]\((\/post\/[1-9]\d*)\)|《([^《》\n]+)》/g;
  for (const match of text.matchAll(references)) {
    const id = match[3] && ids.get(match[3].trim());
    if (!match[2] && !id) continue;
    if (start < match.index) parts.push({ text: text.slice(start, match.index) });
    parts.push({ text: match[1] || match[0], href: match[2] || "/post/" + id });
    start = match.index + match[0].length;
  }
  if (start < text.length) parts.push({ text: text.slice(start) });
  return parts;
}
