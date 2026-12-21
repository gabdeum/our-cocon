import { NOTES_MAX } from '@cocon/schemas/calendar';

/**
 * Spec 073 FR-007: the notes of events and reminders are Markdown, and where everything worth
 * knowing about them goes (Gabriel, 2026-11-27). Spec 111 FR-004: a classic list's body is a note
 * in the same format, so every tool that writes one says the same thing (only the length differs).
 */
export function notesHelp(max: number): string {
  return [
    `Markdown, up to ${max} characters. The notes are where everything worth knowing about it lives: put every detail, piece of context and knowledge the member gives you or that you find here (addresses, door codes, who to call, prices, links, steps, what to bring), not only in your reply.`,
    'Structure it with Markdown: **bold** for what matters most; "- [ ] " checklists for things to bring, buy or do, one per line ("- [x] " once done); "1. " for steps in order; "- " for lists; [text](https://…) for links; "# " headings to split sections; tables ("| Day | Who |", then "|---|---|", then one row a line) for schedules, rotas or comparisons; wide ones scroll sideways. Line breaks are kept. The app shows code and diagrams as typed.',
    'Changing notes replaces them: start from the current notes, keep what’s still true, and send the whole note.',
  ].join(' ');
}

/** The notes of events and reminders. */
export const NOTES_HELP = notesHelp(NOTES_MAX);

/** For each module's instructions: notes come first for knowledge (spec 073). */
export const NOTES_RULE =
  'Notes are Markdown and hold everything worth knowing (details, context, links, steps, checklists, tables): the app shows checklists, lists, links and tables as such. Always put that knowledge in the notes, not only in your reply, and keep it there when you change them.';
