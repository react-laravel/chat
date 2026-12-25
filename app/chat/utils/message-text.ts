export function messageText(value: string): string {
  return value.replace(/<mention\b[^>]*>(.*?)<\/mention>/gis, '$1')
}

export function formatMention(name: string): string {
  return /^[\p{L}\p{N}_.-]+$/u.test(name) ? '@' + name : '@"' + name + '"'
}

export function matchMentions(text: string) {
  return text.matchAll(/@(?:"([^"\r\n<>]+)"|([\p{L}\p{N}_.-]+))/gu)
}
