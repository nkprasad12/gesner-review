'use strict';

// Mirror the desktop page's decision semantics. Pipeline-only sample metadata
// is deliberately absent from the public packet and restored during ingestion.
function reviewModel({cards, storage_key}, state) {
  function answer(card, part) {
    const entry = state[part.id];
    if (card !== part && !entry?.choice && !entry?.note?.trim() && entry?.corrected_text == null) {
      const prior = state[card.id];
      if (prior?.choice || prior?.note?.trim()) return {choice: prior.choice, note: prior.note};
    }
    return entry || {};
  }
  function complete(card) {
    return card.auto || (card.segments || [card]).every(part => part.allowed.includes(answer(card, part).choice));
  }
  function preview(card) {
    const pieces = [card.gaps?.[0]];
    card.segments.forEach((part, i) => {
      const {choice, corrected_text, note} = answer(card, part);
      let piece = '[?]';
      if (['A', 'B', 'C'].includes(choice)) piece = part.plain_options?.[choice] ?? part.options[choice];
      if (choice === 'neither') piece = corrected_text?.trim() || note?.trim() || '[neither (reading unknown)]';
      if (choice === 'cant_tell') piece = "[can't tell]";
      if (choice === 'line_shift') piece = part.plain_options?.A || part.plain_options?.B || '[line shift]';
      pieces.push(piece, card.gaps?.[i + 1]);
    });
    return pieces.filter(Boolean).join(' ');
  }
  function exportAnswers() {
    const answers = [];
    for (const card of cards) {
      const {kind, group, column, seg_line, tier, segments} = card;
      const usable = segments?.every(part => ['A','B','C','neither'].includes(answer(card, part).choice));
      for (const part of segments || [card]) {
        const entry = answer(card, part);
        const choice = entry.choice || (card.auto ? 'false_alarm' : null);
        const options = part.options || null;
        const out = {
          id: part.id, kind, group, column, seg_line, tier, choice,
          chosen_text: segments ? (options?.[choice] ?? null) : (options?.[choice] || null),
          note: entry.note?.trim() || null, options,
        };
        if (card.auto && !entry.choice) out.auto = true;
        if (part.ligature_hint) out.ligature_hint = part.ligature_hint;
        if (card.line_num != null) out.line_num = card.line_num;
        if (segments || ['dispute', 's3'].includes(kind) || kind.startsWith('sample_')) {
          out.corrected_text = choice === 'neither' ? entry.corrected_text?.trim() || null : null;
        }
        if (segments) Object.assign(out, {
          card_id: card.id, span_index: part.span_index, total_spans: segments.length,
          line_options: card.options || null, assembled_line: usable ? preview(card) : null,
        });
        answers.push(out);
      }
    }
    return {
      answered_count: answers.filter(row => row.choice !== null).length,
      answered_cards: cards.filter(complete).length, total_cards: cards.length,
      total_items: answers.length, answers,
    };
  }
  function save(part, entry) {
    state[part.id] = entry;
    localStorage.setItem(storage_key, JSON.stringify(state));
  }
  return {answer, complete, preview, exportAnswers, save};
}
