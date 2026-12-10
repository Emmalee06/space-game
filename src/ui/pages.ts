/**
 * Split text into pages that fit the dialogue box (about three lines), at
 * sentence ends where possible, so the box never grows up over the scene.
 */
export function pages(text: string, max = 170): string[] {
  const out: string[] = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const sentence of text.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) ?? [text]) {
    if ((cur + sentence).length <= max) { cur += sentence; continue; }
    push();
    if (sentence.length <= max) { cur = sentence; continue; }
    for (const w of sentence.split(/(\s+)/)) { if ((cur + w).length > max) push(); cur += w; }
  }
  push();
  return out.length ? out : [text];
}
